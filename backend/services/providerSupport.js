// Small helpers shared by the analysis providers (pangramService, openaiWritingService,
// languageToolService).
import Ajv from 'ajv';

const ajv = new Ajv({ allErrors: false });

/** JSON Schema check for an outside service's answer: returns (data) => boolean. */
export const compileSchema = (schema) => ajv.compile(schema);

export const isMissingKey = (v) => !v || !v.trim() || /your_.*_key_here|YOUR_.*_KEY/i.test(v);

export const clampPct = (v) => Math.max(0, Math.min(100, Math.round(Number(v) || 0)));

/** Why a request failed, as a short code for the report. Never holds the text or the key. */
export function failureReason(err) {
  const status = err?.response?.status;
  const code = err?.response?.data?.error?.code || err?.response?.data?.error?.type || '';
  if (status === 402 || /insufficient_quota|credit_balance|spend_limit/.test(code)) return 'no-credit';
  if (status === 401 || status === 403) return 'bad-key';
  if (status === 429) return 'rate-limited';
  if (err?.code === 'ECONNABORTED' || err?.code === 'ETIMEDOUT') return 'timeout';
  return 'error';
}

/** Run `fn`; one more try after a busy or broken answer, not after a refusal that will repeat. */
export async function withOneRetry(fn, { delayMs = 1500 } = {}) {
  try {
    return await fn();
  } catch (err) {
    const status = err?.response?.status;
    const again = failureReason(err) !== 'no-credit' && (status === 429 || status >= 500);
    if (!again) throw err;
    await new Promise((r) => setTimeout(r, delayMs));
    return fn();
  }
}

// Longer than a usual word with its space. Writing without spaces (Dzongkha) is cut by this.
export const CHARS_PER_WORD = 8;

/** The first `maxWords` words of a text, keeping its line breaks. */
export function limitWords(fullText, maxWords) {
  const text = fullText.slice(0, maxWords * CHARS_PER_WORD);
  const words = /\S+/g;
  let count = 0;
  let m;
  while ((m = words.exec(text))) {
    count += 1;
    if (count > maxWords) return { text: text.slice(0, m.index).trimEnd(), truncated: true };
  }
  return { text, truncated: text.length < fullText.length };
}
