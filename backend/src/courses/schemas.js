// Request bodies and codes for classes and modules.
import { randomInt } from 'node:crypto';
import { z } from 'zod';

// No 0/O, 1/I/L: codes are read aloud and copied from a board.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newCode = () => Array.from({ length: 8 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

const clean = (v) => (typeof v === 'string' ? v.toUpperCase().replace(/\s+/g, '') : v);
const text = (min, max) => z.string().trim().min(min).max(max);

/** "1 it" and "1IT" are the same class. */
export const className = z.preprocess(clean, z.string().regex(/^[A-Z0-9][A-Z0-9-]{0,19}$/, 'Use letters and digits, for example 1IT.'));
export const classBody = z.object({ name: className }).strict();
export const joinBody = z
  .object({ code: z.preprocess((v) => (typeof v === 'string' ? clean(v).replace(/-/g, '') : v), z.string().min(1).max(64)) })
  .strict();
export const classPatch = z
  .object({ joinEnabled: z.boolean().optional(), newCodes: z.literal(true).optional() })
  .strict()
  .refine((b) => b.joinEnabled !== undefined || b.newCodes, 'Nothing to change.');

export const courseBody = z
  .object({ classId: z.string().uuid(), code: text(2, 20), title: text(2, 200), description: z.string().trim().max(5000).default('') })
  .strict();
export const announcementBody = z.object({ body: text(1, 10_000) }).strict();

const weight = z.number().min(0).max(1);
const hundredths = (r) => ['time', 'edits', 'writing', 'tasks'].map((k) => Math.round(r[k] * 100));
export const assignmentBody = z
  .object({
    title: text(2, 200),
    brief: text(1, 20_000),
    deadline: z.string().datetime({ offset: true }),
    rubric: z
      .object({ time: weight, edits: weight, writing: weight, tasks: weight })
      .strict()
      .refine((r) => hundredths(r).reduce((a, b) => a + b, 0) === 100, 'The weights must add up to 100%.'),
  })
  .strict();

export const groupBody = z
  .object({ name: text(1, 100), memberIds: z.array(z.string().min(1).max(128)).max(20) })
  .strict();

export const uuidParam = z.string().uuid();
export const uidParam = z.string().min(1).max(128);
