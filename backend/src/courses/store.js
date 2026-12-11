// Classes, modules (courses), announcements, assignments and the "taken" records in Firestore
// (docs/firestore-model.md). Clients can't read any of these, so access is checked here:
//   - a student reaches the modules of their one class;
//   - a lecturer reaches the classes they joined, and only the modules they teach.
// Anything that must be unique is a document whose id is the thing being taken, read and written
// in the same transaction, so two requests can't both get it.
import { randomUUID } from 'node:crypto';
import { FieldValue, Timestamp } from 'firebase-admin/firestore';
import { toMillis } from '../../../src/utils/billing.js';
import { newCode } from './schemas.js';

export class CourseError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

const fail = (status, code) => {
  throw new CourseError(status, code);
};
const iso = (value) => new Date(toMillis(value)).toISOString();
const byName = (a, b) => a.name.localeCompare(b.name);
const CODE = /^[A-HJKMNP-Z2-9]{8}$/;
// One 1IT per college; without a college, one per lecturer.
const classNameKey = (collegeId, ownerId, name) => `${collegeId ? `c:${collegeId}` : `u:${ownerId}`}|${name}`;
// A group name may hold any character, a document id may not.
const groupNameKey = (name) => `n:${encodeURIComponent(name)}`;
const displayName = ({ name, email }) => String(name || email?.split('@')[0] || 'User').trim().slice(0, 100) || 'User';

const assignmentView = (snap) => {
  const a = snap.data();
  return { id: snap.id, title: a.title, brief: a.brief, deadline: iso(a.deadline), rubric: a.rubric };
};

/** @param {FirebaseFirestore.Firestore} db */
export function createCourseStore(db, { now = Date.now } = {}) {
  const col = (name) => db.collection(name);
  const classRef = (id) => col('classes').doc(id);
  const courseRef = (id) => col('courses').doc(id);
  const assignmentRef = (id) => col('assignments').doc(id);
  const classOfStudent = (uid) => col('studentClasses').doc(uid);

  const classView = (id, c, uid) => ({
    id,
    name: c.name,
    lecturerNames: c.lecturers.map((l) => l.name),
    studentCount: c.studentCount,
    // Only lecturers of the class get its codes.
    ...(c.lecturerIds.includes(uid)
      ? { joinCode: c.joinCode, lecturerCode: c.lecturerCode, joinEnabled: c.joinEnabled, isOwner: c.ownerId === uid }
      : {}),
  });

  const memberDoc = (user, role) => ({ name: displayName(user), email: user.email ?? null, role, joinedAt: FieldValue.serverTimestamp() });

  /** The class, when `uid` is a lecturer in it (404 otherwise, so ids can't be probed). */
  async function teachingClass(reader, classId, uid) {
    const snap = await reader.get(classRef(classId));
    if (!snap.exists || !snap.get('lecturerIds').includes(uid)) fail(404, 'CLASS_NOT_FOUND');
    return snap.data();
  }

  async function teachingCourse(reader, courseId, uid) {
    const snap = await reader.get(courseRef(courseId));
    if (!snap.exists || !snap.get('lecturerIds').includes(uid)) fail(404, 'COURSE_NOT_FOUND');
    return snap.data();
  }

  async function canSeeCourse(reader, course, uid) {
    if (course.lecturerIds.includes(uid)) return true;
    const mine = await reader.get(classOfStudent(uid));
    return mine.exists && mine.get('classId') === course.classId;
  }

  const direct = { get: (ref) => ref.get() };

  async function courseView(id, c) {
    const next = await col('assignments')
      .where('courseId', '==', id)
      .where('deadline', '>', Timestamp.fromMillis(now()))
      .orderBy('deadline')
      .limit(1)
      .get();
    return {
      id,
      code: c.code,
      title: c.title,
      description: c.description,
      classId: c.classId,
      className: c.className,
      lecturerName: c.lecturerName,
      nextAssignment: next.empty ? null : { title: next.docs[0].get('title'), deadline: iso(next.docs[0].get('deadline')) },
    };
  }

  return {
    async listClasses(uid) {
      const [teaching, mine] = await Promise.all([
        col('classes').where('lecturerIds', 'array-contains', uid).get(),
        classOfStudent(uid).get(),
      ]);
      const snaps = [...teaching.docs];
      if (mine.exists) snaps.push(await classRef(mine.get('classId')).get());
      return snaps.filter((s) => s.exists).map((s) => classView(s.id, s.data(), uid)).sort(byName);
    },

    async createClass(user, { name, collegeRef }) {
      const id = randomUUID();
      const nameRef = col('classNames').doc(classNameKey(collegeRef, user.uid, name));
      const data = {
        name,
        collegeId: collegeRef ?? null,
        ownerId: user.uid,
        joinCode: newCode(),
        lecturerCode: newCode(),
        joinEnabled: true,
        lecturerIds: [user.uid],
        lecturers: [{ uid: user.uid, name: displayName(user) }],
        studentCount: 0,
      };
      await db.runTransaction(async (tx) => {
        if ((await tx.get(nameRef)).exists) fail(409, 'CLASS_NAME_TAKEN');
        tx.create(nameRef, { classId: id });
        // `create` fails if a code is already used, however unlikely.
        tx.create(col('joinCodes').doc(data.joinCode), { classId: id, role: 'student' });
        tx.create(col('joinCodes').doc(data.lecturerCode), { classId: id, role: 'lecturer' });
        tx.create(classRef(id), { ...data, createdAt: FieldValue.serverTimestamp() });
        tx.set(classRef(id).collection('members').doc(user.uid), memberDoc(user, 'lecturer'));
      });
      return classView(id, data, user.uid);
    },

    /** Students use the student code, lecturers the lecturer code. Joining twice is harmless. */
    async joinClass(user, code) {
      if (!CODE.test(code)) fail(404, 'JOIN_CODE_INVALID');
      return db.runTransaction(async (tx) => {
        const found = await tx.get(col('joinCodes').doc(code));
        if (!found.exists || found.get('role') !== user.role) fail(404, 'JOIN_CODE_INVALID');
        const ref = classRef(found.get('classId'));
        const memberRef = ref.collection('members').doc(user.uid);
        const [snap, member, mine] = await Promise.all([tx.get(ref), tx.get(memberRef), tx.get(classOfStudent(user.uid))]);
        const c = snap.data();
        if (!member.exists) {
          if (!c.joinEnabled) fail(409, 'JOINING_CLOSED');
          if (user.role === 'student') {
            if (mine.exists) fail(409, 'ALREADY_IN_CLASS');
            tx.create(classOfStudent(user.uid), { classId: ref.id });
            c.studentCount += 1;
            tx.update(ref, { studentCount: c.studentCount });
          } else {
            c.lecturerIds = [...c.lecturerIds, user.uid];
            c.lecturers = [...c.lecturers, { uid: user.uid, name: displayName(user) }];
            tx.update(ref, { lecturerIds: c.lecturerIds, lecturers: c.lecturers });
          }
          tx.create(memberRef, memberDoc(user, user.role));
        }
        return classView(ref.id, c, user.uid);
      });
    },

    async updateClass(uid, classId, { joinEnabled, newCodes }) {
      return db.runTransaction(async (tx) => {
        const c = await teachingClass(tx, classId, uid);
        const change = {};
        if (joinEnabled !== undefined) change.joinEnabled = joinEnabled;
        if (newCodes) {
          Object.assign(change, { joinCode: newCode(), lecturerCode: newCode() });
          tx.delete(col('joinCodes').doc(c.joinCode));
          tx.delete(col('joinCodes').doc(c.lecturerCode));
          tx.create(col('joinCodes').doc(change.joinCode), { classId, role: 'student' });
          tx.create(col('joinCodes').doc(change.lecturerCode), { classId, role: 'lecturer' });
        }
        tx.update(classRef(classId), change);
        return classView(classId, { ...c, ...change }, uid);
      });
    },

    /** Only the lecturer who made it, and only while it is empty (for a mistyped name). */
    async deleteClass(uid, classId) {
      await db.runTransaction(async (tx) => {
        const c = await teachingClass(tx, classId, uid);
        if (c.ownerId !== uid) fail(403, 'FORBIDDEN');
        const modules = await tx.get(col('courses').where('classId', '==', classId).limit(1));
        if (!modules.empty || c.studentCount > 0 || c.lecturerIds.length > 1) fail(409, 'CLASS_NOT_EMPTY');
        tx.delete(classRef(classId).collection('members').doc(uid));
        tx.delete(col('classNames').doc(classNameKey(c.collegeId, c.ownerId, c.name)));
        tx.delete(col('joinCodes').doc(c.joinCode));
        tx.delete(col('joinCodes').doc(c.lecturerCode));
        tx.delete(classRef(classId));
      });
    },

    async listClassMembers(uid, classId) {
      await teachingClass(direct, classId, uid);
      const snap = await classRef(classId).collection('members').get();
      return snap.docs
        .map((d) => ({ uid: d.id, name: d.get('name'), email: d.get('email'), role: d.get('role') }))
        .sort((a, b) => a.role.localeCompare(b.role) || byName(a, b));
    },

    /** Any lecturer of the class may remove a student; a lecturer leaves by removing themselves. */
    async removeClassMember(uid, classId, memberId) {
      return db.runTransaction(async (tx) => {
        const c = await teachingClass(tx, classId, uid);
        const memberRef = classRef(classId).collection('members').doc(memberId);
        const member = await tx.get(memberRef);
        if (!member.exists) fail(404, 'MEMBER_NOT_FOUND');
        const role = member.get('role');
        if (role === 'lecturer') {
          if (memberId === c.ownerId) fail(409, 'CLASS_OWNER_STAYS');
          if (uid !== memberId && uid !== c.ownerId) fail(403, 'FORBIDDEN');
          const modules = await tx.get(col('courses').where('classId', '==', classId));
          if (modules.docs.some((m) => m.get('lecturerIds').includes(memberId))) fail(409, 'TEACHES_MODULES');
          tx.update(classRef(classId), {
            lecturerIds: c.lecturerIds.filter((id) => id !== memberId),
            lecturers: c.lecturers.filter((l) => l.uid !== memberId),
          });
        } else {
          tx.update(classRef(classId), { studentCount: c.studentCount - 1 });
          tx.delete(classOfStudent(memberId));
        }
        tx.delete(memberRef);
        return { role };
      });
    },

    async listCourses(uid) {
      const [teaching, mine] = await Promise.all([
        col('courses').where('lecturerIds', 'array-contains', uid).get(),
        classOfStudent(uid).get(),
      ]);
      const studying = mine.exists ? (await col('courses').where('classId', '==', mine.get('classId')).get()).docs : [];
      const unique = new Map([...teaching.docs, ...studying].map((s) => [s.id, s]));
      const views = await Promise.all([...unique.values()].map((s) => courseView(s.id, s.data())));
      return views.sort((a, b) => a.className.localeCompare(b.className) || a.code.localeCompare(b.code) || a.title.localeCompare(b.title));
    },

    async createCourse(user, { classId, code, title, description }) {
      const id = randomUUID();
      const data = await db.runTransaction(async (tx) => {
        const c = await teachingClass(tx, classId, user.uid);
        const course = {
          classId,
          className: c.name,
          code: code.toUpperCase(),
          title,
          description: description || '',
          ownerId: user.uid,
          lecturerIds: [user.uid],
          lecturerName: displayName(user),
        };
        tx.create(courseRef(id), { ...course, createdAt: FieldValue.serverTimestamp() });
        // Also marks the class as changed, so deleting it at the same moment can't win.
        tx.update(classRef(classId), { updatedAt: FieldValue.serverTimestamp() });
        return course;
      });
      return courseView(id, data);
    },

    /** Everything on a module page except grades, which the route reads for the viewer. */
    async getCourse(uid, courseId) {
      const snap = await courseRef(courseId).get();
      if (!snap.exists || !(await canSeeCourse(direct, snap.data(), uid))) fail(404, 'COURSE_NOT_FOUND');
      const course = snap.data();
      const [view, announcements, assignments, students, workspaces] = await Promise.all([
        courseView(courseId, course),
        courseRef(courseId).collection('announcements').orderBy('createdAt', 'desc').get(),
        col('assignments').where('courseId', '==', courseId).orderBy('deadline').get(),
        classRef(course.classId).collection('members').where('role', '==', 'student').get(),
        col('groups').where('courseId', '==', courseId).get(),
      ]);
      const names = new Map(students.docs.map((d) => [d.id, d.get('name')]));
      const order = new Map(assignments.docs.map((d, i) => [d.id, i]));
      const groups = workspaces.docs.map((d) => ({ id: d.id, ...d.data() }));
      // A member who has since left the class: their name comes from the profile.
      const missing = [...new Set(groups.flatMap((g) => g.memberIds))].filter((id) => !names.has(id));
      if (missing.length) {
        const profiles = await db.getAll(...missing.map((id) => col('users').doc(id)));
        for (const p of profiles) names.set(p.id, displayName(p.data() ?? {}));
      }
      return {
        ...view,
        announcements: announcements.docs.map((d) => ({ id: d.id, body: d.get('body'), authorName: d.get('authorName'), createdAt: iso(d.get('createdAt')) })),
        assignments: assignments.docs.map(assignmentView),
        members: [
          ...course.lecturerIds.map((id) => ({ uid: id, name: course.lecturerName, role: 'lecturer' })),
          ...students.docs.map((d) => ({ uid: d.id, name: d.get('name'), role: 'student' })).sort(byName),
        ],
        groups: groups
          .sort((a, b) => order.get(a.assignmentId) - order.get(b.assignmentId) || byName(a, b))
          .map((g) => ({
            id: g.id,
            name: g.name,
            assignmentId: g.assignmentId,
            assignmentTitle: g.assignmentTitle,
            status: g.locked === true ? 'locked' : 'open',
            members: g.memberIds.map((id) => ({ uid: id, name: names.get(id) })).sort(byName),
          })),
      };
    },

    async postAnnouncement(user, courseId, { body }) {
      await teachingCourse(direct, courseId, user.uid);
      const createdAt = Timestamp.fromMillis(now());
      const authorName = displayName(user);
      const ref = courseRef(courseId).collection('announcements').doc(randomUUID());
      await ref.set({ body, authorId: user.uid, authorName, createdAt });
      return { id: ref.id, body, authorName, createdAt: iso(createdAt) };
    },

    async createAssignment(user, courseId, { title, brief, deadline, rubric }) {
      const course = await teachingCourse(direct, courseId, user.uid);
      const weights = Object.fromEntries(['time', 'edits', 'writing', 'tasks'].map((k) => [k, Math.round(rubric[k] * 100) / 100]));
      const ref = assignmentRef(randomUUID());
      await ref.create({
        courseId,
        courseCode: course.code,
        classId: course.classId,
        title,
        brief,
        deadline: Timestamp.fromDate(new Date(deadline)),
        rubric: weights,
        createdBy: user.uid,
        createdAt: FieldValue.serverTimestamp(),
      });
      return { id: ref.id, title, brief, deadline: new Date(deadline).toISOString(), rubric: weights };
    },

    /**
     * Add a group. `publish(tx, group)` writes the workspace in the same transaction, so a group
     * is either complete or not there at all. It must do its reads before its writes.
     */
    async createGroup(user, assignmentId, { id, name, memberIds }, publish) {
      return db.runTransaction(async (tx) => {
        const snap = await tx.get(assignmentRef(assignmentId));
        if (!snap.exists) fail(404, 'ASSIGNMENT_NOT_FOUND');
        const a = snap.data();
        const course = (await tx.get(courseRef(a.courseId))).data();
        if (!course || !(await canSeeCourse(tx, course, user.uid))) fail(404, 'ASSIGNMENT_NOT_FOUND');
        if (toMillis(a.deadline) <= now()) fail(409, 'DEADLINE_PASSED');

        const uids = [...new Set(user.role === 'student' ? [user.uid, ...memberIds] : memberIds)];
        if (uids.length < 1 || uids.length > 20) fail(400, 'INVALID_BODY');
        if (uids.some((uid) => uid.includes('/'))) fail(400, 'NOT_IN_CLASS');
        const found = await tx.getAll(...uids.map((uid) => classRef(a.classId).collection('members').doc(uid)));
        if (found.some((m) => !m.exists || m.get('role') !== 'student')) fail(400, 'NOT_IN_CLASS');
        const members = found.map((m) => ({ uid: m.id, name: m.get('name') })).sort(byName);

        // A place or name is taken only while its workspace exists, and a place only while the
        // student is still in it, so deleting a workspace frees both.
        const nameRef = snap.ref.collection('groupNames').doc(groupNameKey(name));
        const placeRefs = uids.map((uid) => snap.ref.collection('members').doc(uid));
        const [nameSnap, ...places] = await tx.getAll(nameRef, ...placeRefs);
        const groupOf = async (record) => (record.exists ? tx.get(col('groups').doc(record.get('groupId'))) : null);
        if ((await groupOf(nameSnap))?.exists) fail(409, 'GROUP_NAME_TAKEN');
        for (const place of places) {
          const group = await groupOf(place);
          if (group?.exists && group.get('memberIds').includes(place.id)) fail(409, 'ALREADY_IN_GROUP');
        }

        await publish(tx, {
          id,
          name,
          members,
          lecturerIds: course.lecturerIds,
          deadline: iso(a.deadline),
          assignmentId,
          assignmentTitle: a.title,
          courseId: a.courseId,
          courseCode: course.code,
          className: course.className,
        });
        tx.set(nameRef, { groupId: id });
        for (const ref of placeRefs) tx.set(ref, { groupId: id });
        return { id, name, assignmentId, assignmentTitle: a.title, status: 'open', members };
      });
    },
  };
}
