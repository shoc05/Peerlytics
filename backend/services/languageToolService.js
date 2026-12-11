// Grammar with LanguageTool (https://dev.languagetool.org/public-http-api), running on our own
// server (the languagetool service in docker-compose.yml), so the text stays with us. Returns
//   { available, grammarErrors, grammarScore (0-100), feedback[] }
// or { available: false, reason }; it never throws.
import axios from 'axios';
import { clampPct, compileSchema, failureReason } from './providerSupport.js';

const TIMEOUT_MS = 30_000;
const CHUNK_CHARS = 15_000;
const MAX_FEEDBACK = 12;

const isAnswer = compileSchema({
  type: 'object',
  required: ['matches'],
  properties: {
    matches: {
      type: 'array',
      items: {
        type: 'object',
        required: ['message', 'offset', 'length'],
        properties: {
          message: { type: 'string' },
          offset: { type: 'integer', minimum: 0 },
          length: { type: 'integer', minimum: 0 },
          replacements: { type: 'array', items: { type: 'object' } },
          rule: { type: 'object' },
        },
      },
    },
  },
});

/** Pieces of at most CHUNK_CHARS, cut at a line or sentence end where there is one. */
export function splitText(text, size = CHUNK_CHARS) {
  const parts = [];
  let rest = text;
  while (rest.length > size) {
    const head = rest.slice(0, size);
    const at = Math.max(head.lastIndexOf('\n'), head.lastIndexOf('. ') + 1);
    const cut = at > size / 2 ? at : size;
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest.trim()) parts.push(rest);
  return parts;
}

// Bhutanese words that are normal in an English report.
const LOCAL_WORDS = new Set(['ngultrum', 'ngultrums', 'chhertum', 'dzongkhag', 'dzongkhags', 'gewog', 'gewogs', 'chiwog', 'chiwogs', 'dzong', 'dzongs', 'thromde', 'lhakhang', 'chorten', 'tshechu', 'tsechu', 'gho', 'kira', 'kabney', 'rachu', 'datshi', 'doma', 'driglam', 'namzha']);

// "Tshering" or "Thimphu" is not a spelling mistake: unknown words with a capital are names.
const isKnownWord = (match, word) =>
  match.rule?.issueType === 'misspelling' && (/^[A-Z]/.test(word) || LOCAL_WORDS.has(word.toLowerCase()));

export async function checkGrammarWithLanguageTool(text) {
  const base = (process.env.LANGUAGETOOL_URL || '').trim().replace(/\/+$/, '');
  if (!base) return { available: false, reason: 'no-url' };
  if (String(text || '').trim().length < 10) return { available: false, reason: 'too-short' };

  try {
    let errors = 0;
    const feedback = new Set();
    for (const part of splitText(text)) {
      const form = new URLSearchParams({ language: process.env.LANGUAGETOOL_LANGUAGE || 'en-GB', text: part });
      const { data } = await axios.post(`${base}/v2/check`, form, { timeout: TIMEOUT_MS });
      if (!isAnswer(data)) return { available: false, reason: 'bad-response' };
      for (const match of data.matches) {
        const found = part.slice(match.offset, match.offset + match.length);
        if (isKnownWord(match, found)) continue;
        errors += 1;
        const fix = match.replacements?.[0]?.value;
        if (feedback.size < MAX_FEEDBACK) feedback.add(`“${found.slice(0, 60)}”${fix ? ` → “${String(fix).slice(0, 60)}”` : ''}: ${match.message.slice(0, 200)}`);
      }
    }
    const words = text.split(/\s+/).filter(Boolean).length || 1;
    // 6 points off for each mistake per 100 words, as with Virtual Writing Tutor before.
    return { available: true, grammarErrors: errors, grammarScore: clampPct(100 - (errors / words) * 100 * 6), feedback: [...feedback] };
  } catch (err) {
    const reason = failureReason(err);
    console.error('[LanguageTool] request failed:', err.response?.status || err.code || '', reason);
    return { available: false, reason };
  }
}
