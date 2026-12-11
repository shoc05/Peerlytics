import { Router } from 'express';
import { runAnalysis } from '../services/analysisProviders.js';

const router = Router();

/**
 * POST /api/analyze
 * Body: { text }
 * Runs the analysis services chosen by the ai_provider flag and returns a short combined
 * format. Never throws when a service fails.
 */
router.post('/', async (req, res, next) => {
  try {
    const text = String(req.body?.text || '').trim();
    if (text.length < 10) {
      return res.status(400).json({ error: 'Content too short for analysis (min 10 characters).' });
    }

    const ai = await runAnalysis(text);
    const { providers } = ai.metrics;
    res.json({
      aiScore: ai.aiGeneratedProbability,
      aiClassification: ai.metrics.classification,
      grammarErrors: ai.metrics.grammarErrors ?? 0,
      feedback: ai.metrics.feedbackSuggestions,
      writingScore: ai.writingAnalysisAvailable ? ai.writingQualityScore : 0,
      providers,
      ...(Object.values(providers).some((p) => p !== 'ok') && {
        notice:
          'One or more analysis providers were unavailable. Results shown are partial; the submission is unaffected.',
      }),
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
