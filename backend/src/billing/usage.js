// Counts analyses per college and lecturer for the college admin's Usage page:
// usage/{collegeId}/months/{yyyy-mm} { total, ai, backup, byLecturer: { uid: n } }.
// Best effort only: it never throws, so a counting problem can't fail a submission
// (CLAUDE.md: a submission must never fail because analysis failed).
import { FieldValue } from 'firebase-admin/firestore';
import { monthKey } from '../../../src/utils/billing.js';

/**
 * @param {{ db: FirebaseFirestore.Firestore, group: { collegeId?: string, lecturerIds?: string[] }, aiUsed: boolean, now?: number }} input
 * @returns {Promise<boolean>} whether a count was written
 */
export async function recordAnalysis({ db, group, aiUsed, now = Date.now() }) {
  if (!group?.collegeId) return false;
  const [lecturerId] = group.lecturerIds || [];
  try {
    await db.collection('usage').doc(group.collegeId).collection('months').doc(monthKey(now)).set(
      {
        total: FieldValue.increment(1),
        [aiUsed ? 'ai' : 'backup']: FieldValue.increment(1),
        ...(lecturerId ? { byLecturer: { [lecturerId]: FieldValue.increment(1) } } : {}),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );
    return true;
  } catch (err) {
    console.warn('[usage] could not count an analysis:', err.message);
    return false;
  }
}
