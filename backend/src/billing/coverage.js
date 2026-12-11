// Is this lecturer covered by a running plan? They need a seat at their own college, and the
// college's subscription must be active or in its grace period.
import { isCovered, subscriptionState, toMillis } from '../../../src/utils/billing.js';

export async function graceDays(db) {
  const snap = await db.collection('paymentSettings').doc('current').get();
  return snap.exists ? Number(snap.get('graceDays')) || 0 : 0;
}

/** True when the college's plan is running. */
export async function collegeCovered(db, collegeId, now = Date.now()) {
  const [sub, grace] = await Promise.all([db.collection('subscriptions').doc(collegeId).get(), graceDays(db)]);
  if (!sub.exists) return false;
  const data = sub.data();
  return isCovered(subscriptionState({ ...data, startsAt: toMillis(data.startsAt), endsAt: toMillis(data.endsAt) }, { graceDays: grace, now }));
}

export async function lecturerCovered(db, { uid, role, collegeId }, now = Date.now()) {
  if (role !== 'lecturer' || !collegeId) return false;
  const [seat, covered] = await Promise.all([
    db.collection('colleges').doc(collegeId).collection('seats').doc(uid).get(),
    collegeCovered(db, collegeId, now),
  ]);
  return seat.exists && covered;
}
