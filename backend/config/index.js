// Backend settings, read from the environment once and checked with Zod. Everything comes from
// env variables (the root .env in development, the host's environment settings when deployed);
// .env.example lists every name. Modules written before this one still read process.env
// directly; new code should take its settings from here.
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { z } from 'zod';

const here = path.dirname(fileURLToPath(import.meta.url));

/** Load the repo-root .env, whatever directory the server is started from. A missing file is fine. */
export function loadDotenv() {
  dotenv.config({ path: path.resolve(here, '..', '..', '.env'), quiet: true });
}

const emptyAsUndefined = (v) => (v === '' ? undefined : v);
const optionalString = z.preprocess(emptyAsUndefined, z.string().optional());

const schema = z.object({
  NODE_ENV: z.preprocess(emptyAsUndefined, z.enum(['development', 'test', 'production']).default('development')),
  PORT: z.preprocess(emptyAsUndefined, z.coerce.number().int().min(1).max(65535).default(5000)),
  // Unset keeps today's behaviour (reflect any origin). Several origins are separated by
  // commas; each browser gets back only its own origin, never the whole list.
  CORS_ORIGIN: optionalString,
  // "false" keeps the reminder emails and the deadline lock off in this process. When
  // two backends run at once, only one of them should run the jobs.
  RUN_JOBS: z.preprocess(emptyAsUndefined, z.enum(['true', 'false']).default('true')),
});

/**
 * Parse settings from `env`. Throws one error listing every bad variable (names and
 * messages only, never the values, so a secret never reaches a log).
 */
export function loadConfig(env = process.env) {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  • ${i.path.join('.')}: ${i.message}`);
    throw new Error(`Invalid backend configuration:\n${lines.join('\n')}`);
  }
  const e = parsed.data;
  return Object.freeze({
    env: e.NODE_ENV,
    port: e.PORT,
    corsOrigin: corsOrigins(e.CORS_ORIGIN),
    runJobs: e.RUN_JOBS === 'true',
  });
}

/** The allowed origins as a list, or true (any origin) when none are set. */
function corsOrigins(value) {
  const list = (value ?? '').split(',').map((o) => o.trim().replace(/[/]+$/, '')).filter(Boolean);
  return list.length ? list : true;
}

/** Provider keys that are missing or still the placeholder text, as [envName, label] pairs. */
export function missingProviderKeys(env = process.env) {
  const placeholder = (v) => !v || /your_.*_key_here|YOUR_.*_KEY/i.test(v);
  const needed =
    env.FLAG_AI_PROVIDER === 'openai'
      ? [
          ['PANGRAM_API_KEY', 'Pangram AI detection'],
          ['OPENAI_API_KEY', 'OpenAI writing feedback'],
          ['LANGUAGETOOL_URL', 'LanguageTool grammar'],
        ]
      : [
          ['HF_API_KEY', 'Hugging Face AI detection'],
          ['VWT_API_KEY', 'Virtual Writing Tutor grammar/writing'],
        ];
  return needed.filter(([k]) => placeholder(env[k]));
}
