// Which services analyse a text, chosen by the ai_provider flag:
//   openai: Pangram (AI likelihood), OpenAI (writing quality), LanguageTool (grammar)
//   legacy: Hugging Face (AI likelihood), Virtual Writing Tutor (grammar)
// They run at the same time, and one being down never stops the others or the submission. A
// missing result is reported as missing; a chat model never stands in for the AI detector.
import { getFlag } from '../src/flags/index.js';
import { detectAIWithHuggingFace } from './huggingFaceService.js';
import { checkGrammarWithVWT } from './vwtService.js';
import { detectAIWithPangram } from './pangramService.js';
import { reviewWritingWithOpenAI } from './openaiWritingService.js';
import { checkGrammarWithLanguageTool } from './languageToolService.js';
import { limitWords } from './providerSupport.js';

const DEFAULT_MAX_WORDS = 10_000; // Pangram and OpenAI charge by length
export const maxWords = () => Number(process.env.ANALYSIS_MAX_WORDS) || DEFAULT_MAX_WORDS;
const DISABLED = { available: false, reason: 'disabled' };

const status = (r) => (r.available ? 'ok' : r.reason || 'unavailable');

/** Returns the `ai` object buildSubmissionReport expects. */
export async function runAnalysis(text) {
  const [provider, detectionOn] = await Promise.all([getFlag('ai_provider'), getFlag('ai_detection_enabled')]);
  return provider === 'openai' ? runNew(text, detectionOn) : runLegacy(text, detectionOn);
}

async function runNew(fullText, detectionOn) {
  const limit = maxWords();
  const { text, truncated } = limitWords(fullText, limit);
  const [detection, writing, grammar] = await Promise.all([
    detectionOn ? detectAIWithPangram(text) : DISABLED,
    reviewWritingWithOpenAI(text),
    checkGrammarWithLanguageTool(text),
  ]);
  return {
    aiAvailable: detection.available || writing.available || grammar.available,
    aiDetectionAvailable: detection.available,
    writingAnalysisAvailable: writing.available,
    aiGeneratedProbability: detection.available ? detection.aiScore : 0,
    aiScore: detection.available ? 100 - detection.aiScore : 0,
    writingQualityScore: writing.available ? writing.writingScore : 50,
    flaggedSegments: detection.available ? detection.flaggedSegments : [],
    ...(writing.available && { review: { summary: writing.summary, strengths: writing.strengths, improvements: writing.improvements } }),
    metrics: {
      classification: detection.available ? detection.classification : 'Unknown',
      ...(detection.available && { aiAssistedPercent: detection.assistedScore, aiDetectorModel: detection.model }),
      // The axes utils/behaviorGrade.js reads (writingFromReport).
      ...(writing.available && { coherence: writing.clarity, argumentStrength: writing.structure, writingModel: writing.model }),
      ...(grammar.available && { grammar: grammar.grammarScore }),
      grammarErrors: grammar.available ? grammar.grammarErrors : null,
      feedbackSuggestions: grammar.available ? grammar.feedback : [],
      ...(truncated && { analysedWords: limit }),
      providers: { aiDetector: status(detection), writing: status(writing), grammar: status(grammar) },
    },
  };
}

async function runLegacy(text, detectionOn) {
  const [detection, writing] = await Promise.all([
    detectionOn ? detectAIWithHuggingFace(text) : DISABLED,
    checkGrammarWithVWT(text),
  ]);
  return {
    aiAvailable: detection.available || writing.available,
    aiDetectionAvailable: detection.available,
    writingAnalysisAvailable: writing.available,
    aiGeneratedProbability: detection.available ? detection.aiScore : 0,
    aiScore: detection.available ? 100 - detection.aiScore : 0,
    writingQualityScore: writing.available ? writing.writingScore : 50,
    flaggedSegments: detection.available ? detection.flaggedSegments || [] : [],
    metrics: {
      classification: detection.available ? detection.classification : 'Unknown',
      grammarErrors: writing.available ? writing.grammarErrors : 0,
      feedbackSuggestions: writing.available ? writing.feedback : [],
      providers: { aiDetector: status(detection), vwt: status(writing) },
    },
  };
}
