// The only two ways the jobs look for groups. Both use the (locked, deadlineAt) index and read
// just the groups they return, never the whole collection.
import { Timestamp } from 'firebase-admin/firestore';

const openGroups = (db) => db.collection('groups').where('locked', '==', false);

/** Open groups whose deadline has passed, however long ago, oldest first. */
export async function dueGroups(db, nowMs) {
  return (await openGroups(db).where('deadlineAt', '<=', Timestamp.fromMillis(nowMs)).orderBy('deadlineAt').get()).docs;
}

/** Open groups whose deadline comes within the next `windowMs`. */
export async function groupsDueSoon(db, nowMs, windowMs) {
  return (
    await openGroups(db)
      .where('deadlineAt', '>', Timestamp.fromMillis(nowMs))
      .where('deadlineAt', '<=', Timestamp.fromMillis(nowMs + windowMs))
      .orderBy('deadlineAt')
      .get()
  ).docs;
}
