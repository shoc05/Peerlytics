// "Register my institution" (components/RegisterInstitution.jsx): the form's checks, and a note in
// this browser that someone started, so the dashboard can lead them back after signing up.
import { normalizeDomain } from './billing.js';

const KEY = 'peerlytics-register-institution';

export function startedRegistration() {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false; // private mode
  }
}

export function markRegistration(started) {
  try {
    if (started) localStorage.setItem(KEY, '1');
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode */
  }
}

export const BLANK_REGISTRATION = { type: 'college', name: '', emailDomain: '', position: '', lecturers: '', students: '', note: '' };

const count = (v, max) => /^\d+$/.test(String(v).trim()) && Number(v) >= 1 && Number(v) <= max;

/** { field: message }; {} when it can be sent. The backend checks the same (billing/schemas.js). */
export function registrationErrors(f) {
  const e = {};
  if (f.name.trim().length < 2) e.name = 'Enter the name of the institution.';
  if (f.position.trim().length < 2) e.position = 'Enter your position there.';
  if (f.emailDomain.trim() && !normalizeDomain(f.emailDomain)) e.emailDomain = 'Use a domain such as college.edu.bt, or leave it empty.';
  if (!count(f.lecturers, 10_000)) e.lecturers = 'Enter a number, 1 or more.';
  if (!count(f.students, 1_000_000)) e.students = 'Enter a number, 1 or more.';
  return e;
}

export const registrationPayload = (f) => ({
  type: f.type,
  name: f.name.trim(),
  emailDomain: normalizeDomain(f.emailDomain),
  position: f.position.trim(),
  lecturers: Number(f.lecturers),
  students: Number(f.students),
  note: f.note.trim(),
});
