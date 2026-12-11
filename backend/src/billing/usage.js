// Counts analyses per college and lecturer for the college admin's Usage page:
// usage/{collegeId}/months/{yyyy-mm} { total, ai, backup, byLecturer: { uid: n } }.
// Best effort only: it never throws, so a counting problem can't fail a submission
// (CLAUDE.md: a submission must never fail because analysis failed).
import { FieldValue } from 'firebase-admin/firestore';
import { monthKey } from '../../../src/utils/billing.js';

/**
 * @param {{ db: FirebaseFirestore.Firestore | null, groupId?: string, aiUsed: boolean, now?: number }} input
 * @returns {Promise<boolean>} whether a count was written
 */
export async function recordAnalysis({ db, groupId, aiUsed, now = Date.now() }) {
  if (!db || !groupId) return false;
  try {
    const group = await db.collection('groups').doc(groupId).get();
    const lecturerIds = group.exists ? group.get('lecturerIds') || [] : [];
    for (const uid of lecturerIds) {
      const lecturer = await db.collection('users').doc(uid).get();
      const collegeId = lecturer.exists ? lecturer.get('collegeId') : null;
      if (!collegeId) continue;
      await db
        .collection('usage')
        .doc(collegeId)
        .collection('months')
        .doc(monthKey(now))
        .set(
          {
            total: FieldValue.increment(1),
            [aiUsed ? 'ai' : 'backup']: FieldValue.increment(1),
            byLecturer: { [uid]: FieldValue.increment(1) },
            updatedAt: FieldValue.serverTimestamp(),
          },
          { merge: true }
        );
      return true;
    }
    return false;
  } catch (err) {
    console.warn('[usage] could not count an analysis:', err.message);
    return false;
  }
}
