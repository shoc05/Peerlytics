// A lecturer whose verified email is at a college's domain joins that college: the collegeId
// goes into their custom claims and users/{uid}. Colleges are found by domain through
// collegeDomains/{domain}, written with the college (backend/src/billing/store.js).
// Only verified addresses count, so nobody joins a college with an address they don't own.
import { emailDomain, normalizeDomain } from '../../../src/utils/billing.js';

/** { collegeId, collegeName } for the email's domain, or { collegeId: null }. */
export async function findCollegeForEmail(db, email) {
  const domain = normalizeDomain(emailDomain(email));
  if (!domain) return { collegeId: null };
  const snap = await db.collection('collegeDomains').doc(domain).get();
  if (!snap.exists || !snap.get('collegeId')) return { collegeId: null };
  return { collegeId: snap.get('collegeId'), collegeName: snap.get('name') || '' };
}

/** Link a lecturer to the college of their email domain. Returns { collegeId, collegeName? }. */
export async function linkLecturerToCollege({ auth, db, uid, email }) {
  const found = await findCollegeForEmail(db, email);
  if (!found.collegeId) return found;
  const record = await auth.getUser(uid);
  const claims = record.customClaims || {};
  if (claims.role !== 'lecturer') return { collegeId: null };
  if (claims.collegeId !== found.collegeId) {
    await auth.setCustomUserClaims(uid, { ...claims, role: 'lecturer', collegeId: found.collegeId });
    await db.collection('users').doc(uid).set({ collegeId: found.collegeId }, { merge: true });
  }
  return found;
}
