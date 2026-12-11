import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  onAuthStateChanged,
  sendPasswordResetEmail,
  verifyPasswordResetCode,
  confirmPasswordReset,
  applyActionCode,
  sendEmailVerification,
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from 'firebase/auth';
import { getFirebaseAuth } from './config';
import { createUserProfile, getUserProfile } from './firestoreService';
import { chooseRole, linkCollege } from '../services/api';
import { buildSessionUser } from '../utils/authRole';

function auth() {
  const a = getFirebaseAuth();
  if (!a) throw new Error('Firebase is not configured. Add VITE_FIREBASE_* to your .env file.');
  return a;
}

/**
 * The signed-in user as the app sees it. The role comes from the ID token's custom claim
 * (docs/auth-contract.md); role null means the user still has to pick one.
 */
export async function loadSessionUser(fbUser, { forceRefresh = false } = {}) {
  const [{ claims }, profile] = await Promise.all([
    fbUser.getIdTokenResult(forceRefresh),
    getUserProfile(fbUser.uid),
  ]);
  return buildSessionUser({ fbUser, claims, profile });
}

/**
 * Pick student or lecturer, once. The backend sets the custom claim (and links a verified
 * lecturer to their college). Then the token is refreshed so it carries the new claim.
 */
export async function pickRole({ role }) {
  const fbUser = auth().currentUser;
  if (!fbUser) throw new Error('Please sign in first.');
  await chooseRole(role);
  return loadSessionUser(fbUser, { forceRefresh: true });
}

/** Where the verification link returns to: this site's dashboard. */
function verifyContinueUrl() {
  if (typeof window === 'undefined') return null;
  const base = import.meta.env?.BASE_URL || '/';
  return `${window.location.origin}${base}dashboard`;
}

/** When the last verification email went out (VerifyEmail's resend cooldown). */
export const VERIFY_SENT_KEY = 'peerlytics.verifySentAt';

function markVerificationSent() {
  try { sessionStorage.setItem(VERIFY_SENT_KEY, String(Date.now())); } catch { /* no storage */ }
}

/** Send (or resend) the "verify your email" message to the signed-in user. */
export async function resendVerificationEmail() {
  const fbUser = auth().currentUser;
  if (!fbUser) throw new Error('Please sign in first.');
  const url = verifyContinueUrl();
  try {
    await sendEmailVerification(fbUser, url ? { url } : undefined);
  } catch (err) {
    // The site's address is not in Firebase's authorized domains: send without the return link.
    if (url && (err?.code === 'auth/unauthorized-continue-uri' || err?.code === 'auth/invalid-continue-uri')) {
      await sendEmailVerification(fbUser);
      markVerificationSent();
      return;
    }
    throw err;
  }
  markVerificationSent();
}

/**
 * After the user clicked the link: reload the account, refresh the token (it now says
 * email_verified) and, for a lecturer, join the college of their email domain.
 * Returns the session user; emailVerified stays false while the link is not yet clicked.
 */
export async function confirmEmailVerified() {
  const fbUser = auth().currentUser;
  if (!fbUser) throw new Error('Please sign in first.');
  await fbUser.reload();
  const current = auth().currentUser || fbUser;
  if (!current.emailVerified) return loadSessionUser(current);
  let user = await loadSessionUser(current, { forceRefresh: true });
  if (user.role === 'lecturer' && !user.collegeId) {
    try {
      await linkCollege();
      user = await loadSessionUser(current, { forceRefresh: true });
    } catch {
      // No college for this domain or the server is down: the lecturer can still work.
    }
  }
  return user;
}

/**
 * Apply the code from a verification email opened on this site (Firebase sends all its email
 * links to one action URL). Returns the refreshed session user when someone is signed in here.
 */
export async function applyVerificationCode(oobCode) {
  await applyActionCode(auth(), oobCode);
  return auth().currentUser ? confirmEmailVerified() : null;
}

/** Change the password of a signed-in email/password account. */
export async function changePassword(currentPassword, newPassword) {
  const fbUser = auth().currentUser;
  if (!fbUser?.email) throw new Error('Please sign in first.');
  const credential = EmailAuthProvider.credential(fbUser.email, currentPassword);
  await reauthenticateWithCredential(fbUser, credential);
  await updatePassword(fbUser, newPassword);
}

export async function signUp({ email, password, name, role }) {
  const authClient = auth();
  const credential = await createUserWithEmailAndPassword(authClient, email.trim(), password);
  const uid = credential.user.uid;
  const displayName = name.trim() || email.split('@')[0];

  // The profile has no role field: only the backend writes it (firestore.rules).
  await createUserProfile({
    uid,
    email: email.trim().toLowerCase(),
    name: displayName,
  });

  const profile = await getUserProfile(uid);
  if (!profile) {
    throw new Error('Account created but profile could not be loaded. Check Firestore rules.');
  }
  try {
    await resendVerificationEmail();
  } catch {
    // The verification screen has a "Resend email" button.
  }
  try {
    return await pickRole({ role });
  } catch {
    // The account exists; without the backend the role can't be set yet. The role picker
    // appears on the dashboard so the user can try again.
    return loadSessionUser(credential.user);
  }
}

export async function signIn(email, password) {
  const credential = await signInWithEmailAndPassword(auth(), email.trim(), password);
  const profile = await getUserProfile(credential.user.uid);
  if (!profile) {
    throw new Error(
      'Signed in to Firebase but no user profile was found. Please sign up again or contact support.'
    );
  }
  return loadSessionUser(credential.user);
}

/**
 * Google sign-in (Firebase Auth's OpenID Connect provider). A first-time Google user gets a
 * profile without a role and picks one on the role picker.
 */
export async function signInWithGoogle() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  const { user } = await signInWithPopup(auth(), provider);
  if (!(await getUserProfile(user.uid))) {
    await createUserProfile({
      uid: user.uid,
      email: (user.email || '').toLowerCase(),
      name: user.displayName || user.email?.split('@')[0] || 'User',
      classSection: '',
    });
  }
  return loadSessionUser(user);
}

/**
 * Send Firebase's password reset email. Unknown addresses look the same as known ones to the
 * caller (the page shows one neutral message). The link returns to this site's /login.
 */
export async function requestPasswordReset(email, continueUrl) {
  const address = email.trim();
  try {
    await sendPasswordResetEmail(auth(), address, continueUrl ? { url: continueUrl } : undefined);
  } catch (err) {
    if (err?.code === 'auth/user-not-found') return;
    // The site's address is not in Firebase's authorized domains: send without the return link.
    if (continueUrl && (err?.code === 'auth/unauthorized-continue-uri' || err?.code === 'auth/invalid-continue-uri')) {
      await sendPasswordResetEmail(auth(), address);
      return;
    }
    throw err;
  }
}

/** The email address a reset link is for; throws when the link is expired or used. */
export async function checkPasswordResetCode(oobCode) {
  return verifyPasswordResetCode(auth(), oobCode);
}

/** Set the new password from a reset link. */
export async function completePasswordReset(oobCode, newPassword) {
  await confirmPasswordReset(auth(), oobCode, newPassword);
}

export async function logOut() {
  await signOut(auth());
}

export function subscribeAuth(callback) {
  return onAuthStateChanged(auth(), callback);
}
