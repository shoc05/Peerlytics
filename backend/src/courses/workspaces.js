// The Firestore side of a module group: the live workspace (groups/{id}) students write in, the
// class shown on a student's profile, and the grades lecturers save.
import { FieldValue } from 'firebase-admin/firestore';

/** Create the live workspace, the same shape the app's own createProjectGroup makes. */
export async function publishWorkspace(db, group, creator) {
  const profiles = await Promise.all(group.members.map((m) => db.collection('users').doc(m.uid).get()));
  const batch = db.batch();
  batch.set(db.collection('groups').doc(group.id), {
    id: group.id,
    name: group.name,
    createdDate: new Date().toISOString(),
    deadline: group.deadline,
    deadlineAt: new Date(group.deadline), // what firestore.rules and the deadline job compare with
    locked: false,
    memberIds: group.members.map((m) => m.uid),
    lecturerIds: group.lecturerIds,
    submittedToLecturers: [],
    createdAt: FieldValue.serverTimestamp(),
    assignmentId: group.assignmentId,
    assignmentTitle: group.assignmentTitle,
    courseId: group.courseId,
    courseCode: group.courseCode,
    className: group.className,
  });
  group.members.forEach((m, i) => {
    batch.set(db.collection('analytics').doc(group.id).collection('members').doc(m.uid), {
      uid: m.uid,
      name: m.name,
      role: 'student',
      edits: 0,
      timeSpent: 0,
      taskCompletion: 0,
      difficulty: 1,
      contributions: [0, 0, 0, 0, 0, 0],
      heatmap: [0, 0, 0, 0, 0, 0, 0],
    });
    const user = db.collection('users').doc(m.uid);
    if (profiles[i].exists && !profiles[i].get('groupId')) batch.set(user, { groupId: group.id }, { merge: true });
    if (m.uid !== creator.uid) {
      batch.set(user.collection('notifications').doc(), {
        type: 'invite',
        message: `${creator.name} added you to "${group.name}" for ${group.courseCode}: ${group.assignmentTitle}`,
        groupId: group.id,
        workspaceName: group.name,
        invitedByName: creator.name,
        invitedByUid: creator.uid,
        role: 'student',
        read: false,
        createdAt: FieldValue.serverTimestamp(),
      });
    }
  });
  await batch.commit();
}

/** The ids whose live workspace no longer exists (a member deleted it). */
export async function missingWorkspaces(db, ids) {
  const snaps = await Promise.all(ids.map((id) => db.collection('groups').doc(id).get()));
  return ids.filter((_, i) => !snaps[i].exists);
}

/** One row per member and group: the grade a lecturer saved, or null. Students get only their own. */
export async function readGrades(db, groups, viewer) {
  const perGroup = await Promise.all(
    groups.map(async (g) => {
      const saved = new Map();
      if (viewer.role === 'lecturer') {
        const snap = await db.collection('groups').doc(g.id).collection('grades').get();
        snap.docs.forEach((d) => saved.set(d.id, d.data().grade));
      } else if (g.members.some((m) => m.uid === viewer.uid)) {
        const own = await db.collection('groups').doc(g.id).collection('grades').doc(viewer.uid).get();
        if (own.exists) saved.set(viewer.uid, own.data().grade);
      }
      return g.members
        .filter((m) => viewer.role === 'lecturer' || m.uid === viewer.uid)
        .map((m) => {
          const grade = saved.get(m.uid);
          return { id: `${g.id}:${m.uid}`, studentName: m.name, assignmentTitle: g.assignmentTitle, grade: typeof grade === 'number' ? grade : null };
        });
    })
  );
  return perGroup.flat();
}

/** Lecturer reports group students by users/{uid}.classSection, so keep it equal to the class. */
export async function mirrorClass(db, uid, name) {
  await db.collection('users').doc(uid).set({ classSection: name }, { merge: true });
}
