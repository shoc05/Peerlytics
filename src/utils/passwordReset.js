// Forgot / reset password: the pure parts, for node --test.
// The flow: /forgot-password sends Firebase's reset email; its link opens /reset-password
// (when the email template's action URL points there, see docs/firebase-setup.md) or
// Firebase's own page, which then returns to /login.

export const MIN_PASSWORD_LENGTH = 6; // the same rule as sign-up (Signup.jsx, Firebase's minimum)

/** The same answer whether or not the address has an account, so nobody can probe for accounts. */
export const resetSentMessage = (email) =>
  `If an account exists for ${email}, we've sent a link to reset its password. Check your inbox and spam folder. The link expires in 1 hour.`;

/** Firebase errors that must still show the neutral "sent" message. */
export const SILENT_RESET_CODES = new Set(['auth/user-not-found']);

/** { mode, oobCode, continueUrl } from a Firebase email action link's query string. */
export function readActionLink(search = '') {
  const p = new URLSearchParams(search);
  return {
    mode: p.get('mode') || '',
    oobCode: p.get('oobCode') || '',
    continueUrl: p.get('continueUrl') || '',
  };
}

/** An error message for the new-password form, or '' when it can be saved. */
export function newPasswordError(password, confirm) {
  if (!password || password.length < MIN_PASSWORD_LENGTH) return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  if (password.trim() !== password) return 'The password cannot start or end with a space.';
  if (password !== confirm) return 'The two passwords do not match.';
  return '';
}

/** Messages for the reset link and the new password. */
export function mapResetError(error) {
  const code = error?.code || '';
  const messages = {
    'auth/expired-action-code': 'This reset link has expired. Ask for a new one.',
    'auth/invalid-action-code': 'This reset link is not valid or has already been used. Ask for a new one.',
    'auth/user-disabled': 'This account has been disabled. Contact your administrator.',
    'auth/user-not-found': 'This account no longer exists.',
    'auth/weak-password': `Password is too weak. Use at least ${MIN_PASSWORD_LENGTH} characters.`,
    'auth/invalid-email': 'Enter a valid email address.',
    'auth/missing-email': 'Enter your email address.',
    'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
    'auth/network-request-failed': 'Network error. Check your connection and try again.',
  };
  return messages[code] || 'Something went wrong. Please try again.';
}

/** Where Firebase's own reset page sends the user afterwards: this site's /login. */
export function loginContinueUrl(origin, baseUrl = '/') {
  const base = `/${String(baseUrl).replace(/^\/+|\/+$/g, '')}/`.replace(/^\/\/$/, '/');
  return `${origin}${base}login?reset=done`;
}
