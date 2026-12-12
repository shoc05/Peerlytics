// Class join codes: 8 letters and digits made by the server (backend/src/courses/schemas.js).
// The client only tidies what was typed; the server decides if a code is valid.
export const normalizeJoinCode = (value) => String(value ?? '').toUpperCase().replace(/[\s-]+/g, '').slice(0, 64);

/** null when there is a code to send, otherwise a string key in ./strings.js. */
export function validateJoinCode(value) {
  return normalizeJoinCode(value) ? null : 'joinCodeRequired';
}

/** The link a lecturer shares: it opens /join/<code>. `baseUrl` is Vite's base, e.g. '/'. */
export const joinLink = (origin, baseUrl, code) => `${origin}${baseUrl || '/'}join/${encodeURIComponent(code)}`;

// A code from a join link or the sign-up form waits here until the person is signed in and
// their email is verified (which may happen in another tab, so localStorage).
const PENDING_KEY = 'peerlytics.pendingJoinCode';

export function savePendingJoinCode(value, storage = globalThis.localStorage) {
  const code = normalizeJoinCode(value);
  try {
    if (code) storage.setItem(PENDING_KEY, code);
    else storage.removeItem(PENDING_KEY);
  } catch { /* storage is off: the code can still be typed */ }
}

export function readPendingJoinCode(storage = globalThis.localStorage) {
  try {
    return normalizeJoinCode(storage.getItem(PENDING_KEY));
  } catch {
    return '';
  }
}
