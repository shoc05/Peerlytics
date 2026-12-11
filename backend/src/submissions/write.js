// Hand in one file or folder of a workspace: read what is saved, analyse it and write the report,
// the submissions and the lecturers' notifications. Used when a student submits (store.js) and by
// the deadline job. The browser can't write any of these (firestore.rules), so a report or a
// submission can't be forged.
// Document ids are fixed per workspace and item, so a retry after a crash overwrites instead of
// duplicating.
import { detectContentDifficulty } from '../../../src/utils/difficultyDetection.js';
import { claimPaidCheck, settlePaidCheck } from '../billing/singleChecks.js';
import { reserveChecks, settleChecks } from '../billing/usage.js';
import { analyzeSubmission, MIN_LENGTH } from './analyze.js';

export const AUTO_SUBMITTER = { uid: 'deadline', name: 'Deadline auto-submit', auto: true };
export const reportIdOf = (by, groupId, itemId) => `${by.auto ? 'auto' : 'sub'}_${groupId}_${itemId}`;
const MAX_LIST_BYTES = 250_000; // versions and pastes each, so a document stays under Firestore's 1 MB

const stripHtml = (html) => String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const docsOf = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));
const newestFirst = (a, b) => (b.timestamp || 0) - (a.timestamp || 0);

/** The first items that fit in `max` bytes. */
function fit(list, max = MAX_LIST_BYTES) {
  const out = [];
  let size = 0;
  for (const item of list) {
    size += JSON.stringify(item).length;
    if (size > max) break;
    out.push(item);
  }
  return out;
}

async function readFile(db, groupRef, file) {
  const [body, versions, pastes] = await Promise.all([
    db.collection('documents').doc(file.id).get(),
    groupRef.collection('versions').where('fileId', '==', file.id).get(),
    groupRef.collection('pasteEvents').where('fileId', '==', file.id).get(),
  ]);
  const stored = body.exists ? body.data() : {};
  const html = stored.html || file.contentHtml || '';
  return { name: file.name, html, text: stored.text || file.content || stripHtml(html), versions: docsOf(versions), pasteEvents: docsOf(pastes) };
}

/** A file as it is, or a folder's files one after the other. */
export async function readItem(db, groupRef, item) {
  const parts = await Promise.all(item.files.map((f) => readFile(db, groupRef, f)));
  const written = parts.some((p) => p.text.trim().length >= MIN_LENGTH);
  return {
    written,
    text: item.type === 'file' ? parts[0].text : parts.map((p) => `# ${p.name}\n${p.text}`).join('\n\n').trim(),
    html: item.type === 'file' ? parts[0].html : parts.map((p) => `<h3>${escapeHtml(p.name)}</h3>${p.html}`).join('<hr/>'),
    versions: parts.flatMap((p) => p.versions).sort(newestFirst).slice(0, 25),
    // Paste events keep each author's userId, so per-student penalties still apply.
    pasteEvents: parts.flatMap((p) => p.pasteEvents),
  };
}

const escapeHtml = (s) => String(s || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export const aiReportOf = (report) => ({
  aiScore: report.scores?.aiUsageScore ?? report.scores?.aiAuthenticityScore ?? 0,
  plagiarismScore: report.scores?.plagiarismScore ?? 0,
  feedback: report.feedback || {},
});

export const aiUsed = (report) => Boolean(report?.aiDetectionAvailable || report?.writingAnalysisAvailable);

/**
 * Take the plan's checks, or else the workspace's own paid one, analyse and count it. Without checks, or when the analysis breaks, the
 * report has no AI part: the work always goes through.
 * @returns {Promise<{ report: object, checks: number, reason?: string }>}
 */
export async function analyseCounted({ db, group, input, analyze, budget, nowMs, log }) {
  const { checks, period, reason } = await reserveChecks({ db, group, text: input.text, budget, now: nowMs });
  const paid = !checks && reason !== 'AI_OFF' && (await claimPaidCheck({ db, groupId: input.groupId, group, now: nowMs }));
  let report = null;
  if (checks || paid) {
    try {
      ({ report } = await analyze(input, { useAi: true }));
    } catch (err) {
      log(`[submissions] analysis failed for ${input.groupId}/${input.fileId}, submitting without it: ${err.message}`);
    }
  }
  report ??= (await analyzeSubmission(input, { useAi: false, reason })).report;
  if (paid) await settlePaidCheck({ db, groupId: input.groupId, used: aiUsed(report), now: nowMs });
  await settleChecks({ db, group, checks, period, aiUsed: aiUsed(report), now: nowMs });
  return { report, checks, reason: paid ? undefined : reason };
}

/** The report as it is stored: no undefined values, and the history only once (versionHistory). */
export function storedReport(report) {
  return JSON.parse(JSON.stringify({ ...report, meta: { ...report.meta, versions: undefined, pasteEvents: undefined } }));
}

/**
 * @param {object} input
 * @param {{ id, name, type: 'file'|'folder', files: object[] }} input.item files as stored, with ids
 * @param {{ uid, name, classSection?, auto? }} input.by
 * @param {number} [input.budget] AI checks this submission may still use
 * @returns {Promise<{ submitted: true, reportId, report, checks } | { skipped: 'too-short' }>}
 */
export async function submitItem({ db, groupId, group, item, by, budget, analyze = analyzeSubmission, nowMs, tabs, log = () => {} }) {
  const groupRef = db.collection('groups').doc(groupId);
  const [content, analyticsSnap] = await Promise.all([
    readItem(db, groupRef, item),
    db.collection('analytics').doc(groupId).collection('members').get(),
  ]);
  if (!content.written) return { skipped: 'too-short' };
  const { text, html, versions, pasteEvents } = content;
  const analytics = docsOf(analyticsSnap);

  const submittedAt = new Date(nowMs).toISOString();
  const createdAt = new Date(nowMs);
  const reportId = reportIdOf(by, groupId, item.id);
  const input = {
    text,
    html,
    userId: by.uid,
    fileId: item.id,
    groupId,
    fileName: item.name,
    studentName: by.name,
    difficulty: detectContentDifficulty({ text, html, type: item.type === 'file' ? item.files[0].type : 'document' }),
    versions,
    pasteEvents,
    tabs,
  };
  const { report: result, checks } = await analyseCounted({ db, group, input, analyze, budget, nowMs, log });

  const aiReport = aiReportOf(result);
  const snapshot = {
    documentContent: { html, text },
    versionHistory: fit(versions),
    pasteEvents: fit(pasteEvents.slice(0, 30)),
    analytics,
    aiReport,
  };
  const report = {
    ...storedReport(result),
    ...snapshot,
    id: reportId,
    fileId: item.id,
    documentId: item.id,
    groupId,
    workspaceId: groupId,
    projectId: groupId,
    userId: by.uid,
    studentName: by.name,
    submittedAt,
    updatedAt: submittedAt,
    autoSubmitted: by.auto === true,
    aiScore: aiReport.aiScore,
    plagiarismScore: aiReport.plagiarismScore,
    createdAt,
  };
  await db.collection('reports').doc(reportId).set(report);

  // One submission per lecturer, each with the same frozen copy.
  const lecturerIds = group.lecturerIds || [];
  const targets = lecturerIds.length ? lecturerIds : [null];
  const isFolder = item.type === 'folder';
  for (const lecturerId of targets) {
    const id = targets.length === 1 ? reportId : `${reportId}_${lecturerId}`;
    await db.collection('submissions').doc(id).set({
      id,
      workspaceId: groupId,
      submittedBy: by.uid,
      submittedByName: by.name,
      autoSubmitted: by.auto === true,
      classSection: by.classSection || '',
      lecturerId,
      lecturerEmail: null,
      type: item.type,
      fileId: item.id,
      fileName: isFolder ? null : item.name || null,
      folderId: isFolder ? item.id : null,
      folderName: isFolder ? item.name || null : null,
      reportId,
      parentSubmissionId: targets.length > 1 ? reportId : null,
      status: 'submitted',
      submittedAt,
      createdAt,
      ...snapshot,
    });
  }

  for (const file of item.files) {
    await groupRef.collection('files').doc(file.id).set(
      { submitted: true, autoSubmitted: by.auto === true, submittedAt, updatedAt: createdAt },
      { merge: true }
    );
  }

  const message = by.auto
    ? `${by.name} submitted "${item.name}" for review at the deadline. Report: ${reportId}`
    : `${by.name} submitted "${item.name}" for review. Report: ${reportId}`;
  await groupRef.collection('activity').doc(`${by.auto ? 'auto' : 'sub'}_${item.id}`).set({ user: 'System', action: message, timestamp: nowMs, createdAt });
  for (const lecturerId of lecturerIds) {
    await groupRef.collection('notifications').doc(`${by.auto ? 'auto' : 'sub'}_${item.id}_${lecturerId}`).set({ lecturerId, message, reportId, read: false, createdAt });
  }
  return { submitted: true, reportId, report, checks };
}
