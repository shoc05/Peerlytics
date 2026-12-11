// Handing work in, decided here and not in the browser:
//   - only a student member, before the deadline, in a workspace made under a plan (`collegeId`);
//   - a workspace hands in once: one file, or one folder with several;
//   - the paid analysis runs only while the college's plan does. Without it the work still goes
//     through and the lecturer grades by hand.
// A lecturer can have a submission checked again once, for example after the AI was unavailable.
import { toMillis } from '../../../src/utils/billing.js';
import { collegeCovered } from '../billing/coverage.js';
import { recordAnalysis } from '../billing/usage.js';
import { analyzeSubmission } from './analyze.js';
import { aiReportOf, storedReport, submitItem } from './write.js';

// Longer than any analysis takes: after this a run is treated as crashed and can start again.
export const LEASE_MS = 5 * 60_000;

export class SubmissionError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}
const fail = (status, code) => {
  throw new SubmissionError(status, code);
};

export const isRunning = (job, nowMs) => job?.status === 'running' && nowMs - job.startedAtMs < LEASE_MS;
export const isDone = (job) => job?.status === 'done';
export const aiUsed = (report) => Boolean(report?.aiDetectionAvailable || report?.writingAnalysisAvailable);

/** May this workspace use the paid services now? If that can't be found out, no. */
export async function mayUseAi(db, group, nowMs) {
  if (!group.collegeId) return false;
  try {
    return await collegeCovered(db, group.collegeId, nowMs);
  } catch (err) {
    console.warn('[submissions] plan not checked:', err.message);
    return false;
  }
}

/** The stored file, or the folder with its files. */
async function findItem(groupRef, { type, id }) {
  if (type === 'file') {
    const snap = await groupRef.collection('files').doc(id).get();
    if (!snap.exists) fail(404, 'ITEM_NOT_FOUND');
    return { id, type, name: snap.get('name') || 'Document', files: [{ ...snap.data(), id }] };
  }
  const [folder, files] = await Promise.all([
    groupRef.collection('folders').doc(id).get(),
    groupRef.collection('files').where('folderId', '==', id).get(),
  ]);
  if (!folder.exists) fail(404, 'ITEM_NOT_FOUND');
  if (!files.docs.length) fail(400, 'NOTHING_TO_SUBMIT');
  return { id, type, name: folder.get('name') || 'Folder', files: files.docs.map((d) => ({ ...d.data(), id: d.id })) };
}

/** @param {FirebaseFirestore.Firestore} db */
export function createSubmissionStore(db, { now = Date.now, analyze = analyzeSubmission, log = console.warn } = {}) {
  const groupOf = (id) => db.collection('groups').doc(id);

  return {
    /** @returns {Promise<{ report: object }>} */
    async submit(user, groupId, { type, id, tabs }) {
      const groupRef = groupOf(groupId);
      const startedAtMs = now();
      const claim = { status: 'running', startedAtMs, by: user.uid, byName: user.name, itemId: id };
      // Claimed in a transaction, so two members pressing Submit together hand in once.
      const group = await db.runTransaction(async (tx) => {
        const snap = await tx.get(groupRef);
        if (!snap.exists || !(snap.get('memberIds') || []).includes(user.uid)) fail(404, 'GROUP_NOT_FOUND');
        const g = snap.data();
        if (!g.collegeId) fail(403, 'FREE_WORKSPACE');
        if (isDone(g.submission)) fail(409, 'ALREADY_SUBMITTED');
        if (g.locked === true || (g.deadlineAt && toMillis(g.deadlineAt) <= startedAtMs)) fail(409, 'SUBMIT_TOO_LATE');
        if (isRunning(g.submission, startedAtMs)) fail(409, 'SUBMIT_RUNNING');
        tx.update(groupRef, { submission: claim });
        return g;
      });

      try {
        const item = await findItem(groupRef, { type, id });
        const result = await submitItem({
          db, groupId, group, item, by: user, tabs, analyze, log, nowMs: startedAtMs,
          useAi: await mayUseAi(db, group, startedAtMs),
        });
        if (result.skipped) fail(400, 'NOTHING_TO_SUBMIT');
        await db.runTransaction(async (tx) => {
          const g = (await tx.get(groupRef)).data();
          tx.update(groupRef, {
            submission: {
              status: 'done', auto: false, at: new Date(startedAtMs).toISOString(), by: user.uid, byName: user.name,
              type, itemId: id, name: item.name, reportId: result.reportId,
            },
            // Lecturers can read the workspace from now on.
            submittedToLecturers: [...new Set([...(g.submittedToLecturers || []), ...(g.lecturerIds || [])])],
          });
        });
        await recordAnalysis({ db, group, aiUsed: aiUsed(result.report), now: startedAtMs });
        return { report: result.report };
      } catch (err) {
        await groupRef.update({ submission: null }).catch(() => {});
        throw err;
      }
    },

    /** Analyse a handed-in report again, from its frozen copy. Once per workspace. */
    async recheck(user, groupId, reportId) {
      const groupRef = groupOf(groupId);
      const startedAtMs = now();
      const group = await db.runTransaction(async (tx) => {
        const snap = await tx.get(groupRef);
        if (!snap.exists || !(snap.get('lecturerIds') || []).includes(user.uid)) fail(404, 'GROUP_NOT_FOUND');
        const g = snap.data();
        if (!(g.submittedToLecturers || []).includes(user.uid)) fail(409, 'NOT_SUBMITTED');
        if (isDone(g.recheck)) fail(409, 'ALREADY_RECHECKED');
        if (isRunning(g.recheck, startedAtMs)) fail(409, 'SUBMIT_RUNNING');
        tx.update(groupRef, { recheck: { status: 'running', startedAtMs, by: user.uid } });
        return g;
      });

      try {
        if (!(await mayUseAi(db, group, startedAtMs))) fail(403, 'PLAN_ENDED');
        const snap = await db.collection('reports').doc(reportId).get();
        if (!snap.exists || snap.get('groupId') !== groupId) fail(404, 'REPORT_NOT_FOUND');
        const old = snap.data();
        const { report } = await analyze(
          {
            ...old.documentContent,
            userId: old.userId,
            studentName: old.studentName,
            fileId: old.fileId,
            fileName: old.meta?.fileName,
            groupId,
            difficulty: old.meta?.difficulty,
            versions: old.versionHistory || [],
            pasteEvents: old.pasteEvents || [],
            tabs: old.tabs,
          },
          { useAi: true }
        );
        // Nothing came back, so the one re-check isn't used up.
        if (!aiUsed(report)) fail(503, 'ANALYSIS_UNAVAILABLE');

        const aiReport = aiReportOf(report);
        const at = new Date(startedAtMs).toISOString();
        const newId = `${reportId}_recheck`;
        // Reports are never changed: the re-check is a new one, and the submissions point to it.
        const fresh = {
          ...old,
          ...storedReport(report),
          id: newId,
          aiReport,
          aiScore: aiReport.aiScore,
          plagiarismScore: aiReport.plagiarismScore,
          aiUnavailableMessage: null,
          recheckOf: reportId,
          recheckedBy: user.uid,
          updatedAt: at,
          createdAt: new Date(startedAtMs),
        };
        await db.collection('reports').doc(newId).set(fresh);
        const subs = await db.collection('submissions').where('reportId', '==', reportId).get();
        await Promise.all(subs.docs.map((d) => db.collection('submissions').doc(d.id).update({ reportId: newId, aiReport })));
        await groupRef.update({ recheck: { status: 'done', at, by: user.uid, reportId: newId } });
        await recordAnalysis({ db, group, aiUsed: true, now: startedAtMs });
        return { report: fresh };
      } catch (err) {
        await groupRef.update({ recheck: null }).catch(() => {});
        throw err;
      }
    },
  };
}
