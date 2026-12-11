import { Router } from 'express';
import { runAnalysis } from '../services/analysisProviders.js';
import { buildSubmissionReport } from '../services/reportGenerator.js';
import { reportTabs } from '../src/tabs/reportTabs.js';
import { getAdmin } from '../src/auth/firebaseAdmin.js';
import { recordAnalysis } from '../src/billing/usage.js';

const router = Router();
const CONTENT_TOO_SHORT_MESSAGE = 'Content too short for analysis (min 10 characters).';

/**
 * POST /api/check — submission analysis used by the Peerlytics submission flow.
 * The ai_provider flag chooses the services (services/analysisProviders.js). "Plagiarism" is the
 * copy-paste percentage derived from the submission's paste events. The report shape
 * is unchanged so the existing lecturer UI (AI Report / Analysis / Grading) keeps working.
 */
router.post('/', async (req, res) => {
  try {
    const result = await analyzeSubmission(req.body || {});
    res.json(result);
    // Usage count for the college admin (backend/src/billing/usage.js), after the response and
    // never awaited by it: counting can't slow down or fail a submission.
    const report = result.report || {};
    void recordAnalysis({
      db: getAdmin()?.db ?? null,
      groupId: req.body?.groupId,
      aiUsed: Boolean(report.aiDetectionAvailable || report.writingAnalysisAvailable),
    });
  } catch (err) {
    if (err.status === 400) return res.status(400).json({ error: err.message });
    console.error('[check]', err);
    res.status(500).json({ error: 'Submission check failed', message: err.message });
  }
});

/**
 * The analysis behind POST /api/check, also used by the server-side deadline job
 * (backend/src/jobs/deadlines). Throws an error with status 400 for content under 10 characters.
 */
export async function analyzeSubmission(body) {
    const {
      text,
      html,
      userId,
      fileId,
      groupId,
      fileName,
      versions = [],
      pasteEvents = [],
      difficulty = 1,
      studentName,
      tabs,
    } = body;
    const plainText = (text || '').trim() || stripHtml(html || '');

    if (plainText.length < 10) {
      throw Object.assign(new Error(CONTENT_TOO_SHORT_MESSAGE), { status: 400 });
    }

    // One service failing never blocks the submission (services/analysisProviders.js).
    const ai = await runAnalysis(plainText);

    // "Plagiarism" = copy-paste percentage from paste events vs total content length.
    const pastedChars = pasteEvents.reduce(
      (sum, p) => sum + String(p.contentSnippet || '').length,
      0
    );
    const pastePct = plainText.length
      ? Math.min(100, Math.round((pastedChars / plainText.length) * 100))
      : 0;
    const plagiarism = { plagiarismScore: pastePct, flaggedSegments: [], source: 'paste' };

    const report = buildSubmissionReport({
      text: plainText,
      ai,
      plagiarism,
      meta: {
        userId,
        fileId,
        groupId,
        fileName,
        studentName,
        htmlLength: (html || '').length,
        difficulty,
        versionCount: versions.length,
        pasteEventCount: pasteEvents.length,
        largePasteCount: pasteEvents.filter((p) => p.changeType === 'paste-large').length,
        versions: versions.slice(0, 15),
        pasteEvents: pasteEvents.slice(0, 20),
      },
    });

    // Document tab titles (step 2.3) stay on the report.
    const keptTabs = reportTabs(tabs);
    if (keptTabs) report.tabs = keptTabs;

    return {
      success: true,
      report,
      extraction: {
        text: plainText,
        html: html || '',
        wordCount: plainText.split(/\s+/).filter(Boolean).length,
      },
    };
}

router.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'peerlytics-check' });
});

function stripHtml(html) {
  return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

export default router;
