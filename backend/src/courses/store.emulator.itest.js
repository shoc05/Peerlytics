// The class and module store against the Firestore emulator: npm run test:stores, from the repo
// root. Documents written here are test fixtures, not app data.
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { getAdmin } from '../auth/firebaseAdmin.js';
import { createCourseStore } from './store.js';
import { publishWorkspace } from './workspaces.js';

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Run this through `npm run test:stores` so the emulator is up.');

const person = (uid, role) => ({ uid, role, email: `${uid}@example.com`, name: uid.toUpperCase() });
const [lec1, lec2] = ['lec1', 'lec2'].map((u) => person(u, 'lecturer'));
const [stu1, stu2, stu3] = ['stu1', 'stu2', 'stu3'].map((u) => person(u, 'student'));
const code = (c) => (err) => err.code === c;
const DAY = 86_400_000;
const RUBRIC = { time: 0.1, edits: 0.2, writing: 0.5, tasks: 0.2 };

let db;
let store;
let clock = Date.now();

before(async () => {
  ({ db } = getAdmin());
  const project = process.env.GCLOUD_PROJECT || 'demo-peerlytics';
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  store = createCourseStore(db, { now: () => clock });
});

const publishAs = (user) => (tx, g) => publishWorkspace(tx, db, g, user);
const oneOf = (results, errorCode) => {
  assert.deepEqual(results.map((r) => r.status).sort(), ['fulfilled', 'rejected']);
  assert.equal(results.find((r) => r.status === 'rejected').reason.code, errorCode);
};

describe('classes and modules on Firestore', () => {
  let it1;
  let ee1;
  let course;
  let assignment;

  test('a lecturer makes classes; a name is used once per college', async () => {
    it1 = await store.createClass(lec1, { name: '1IT', collegeRef: 'cst' });
    ee1 = await store.createClass(lec2, { name: '1EE', collegeRef: 'cst' });
    assert.match(it1.joinCode, /^[A-HJKMNP-Z2-9]{8}$/);
    assert.equal(it1.isOwner, true);
    await assert.rejects(store.createClass(lec2, { name: '1IT', collegeRef: 'cst' }), code('CLASS_NAME_TAKEN'));
    const other = await store.createClass(lec2, { name: '1IT', collegeRef: 'other' });
    await store.deleteClass('lec2', other.id);
    const again = await store.createClass(lec2, { name: '1IT', collegeRef: 'other' }); // the name is free again
    await store.deleteClass('lec2', again.id);
  });

  test('two lecturers adding the same class at once make one', async () => {
    const results = await Promise.allSettled([lec1, lec2].map((l) => store.createClass(l, { name: '9ZZ', collegeRef: 'cst' })));
    oneOf(results, 'CLASS_NAME_TAKEN');
    const made = results.find((r) => r.status === 'fulfilled').value;
    await store.deleteClass(results[0].status === 'fulfilled' ? 'lec1' : 'lec2', made.id);
  });

  test('a student is in one class only, even when two joins race', async () => {
    oneOf(await Promise.allSettled([store.joinClass(stu1, it1.joinCode), store.joinClass(stu1, ee1.joinCode)]), 'ALREADY_IN_CLASS');
    const [mine] = await store.listClasses('stu1');
    if (mine.name !== '1IT') {
      await store.removeClassMember('lec2', ee1.id, 'stu1');
      await store.joinClass(stu1, it1.joinCode);
    }
    const again = await store.joinClass(stu1, it1.joinCode); // harmless
    assert.equal(again.name, '1IT');
    assert.equal(again.studentCount, 1);
    assert.equal('joinCode' in again || 'lecturerCode' in again, false, 'students never see the codes');
  });

  test('lecturers join many classes, with the lecturer code only', async () => {
    await assert.rejects(store.joinClass(lec2, it1.joinCode), code('JOIN_CODE_INVALID'));
    await assert.rejects(store.joinClass(stu2, it1.lecturerCode), code('JOIN_CODE_INVALID'));
    await assert.rejects(store.joinClass(stu2, '../../X'), code('JOIN_CODE_INVALID'));
    await store.joinClass(lec2, it1.lecturerCode);
    assert.deepEqual((await store.listClasses('lec2')).map((c) => c.name), ['1EE', '1IT']);
  });

  test('joining can be turned off and the codes replaced', async () => {
    await store.updateClass('lec1', it1.id, { joinEnabled: false });
    await assert.rejects(store.joinClass(stu2, it1.joinCode), code('JOINING_CLOSED'));
    const changed = await store.updateClass('lec1', it1.id, { joinEnabled: true, newCodes: true });
    assert.notEqual(changed.joinCode, it1.joinCode);
    await assert.rejects(store.joinClass(stu2, it1.joinCode), code('JOIN_CODE_INVALID'));
    await store.joinClass(stu2, changed.joinCode);
    await assert.rejects(store.updateClass('lec-none', it1.id, { joinEnabled: false }), code('CLASS_NOT_FOUND'));
  });

  test('a module is seen by its class and its lecturer, and nobody else', async () => {
    await store.joinClass(stu3, ee1.joinCode);
    course = await store.createCourse(lec1, { classId: it1.id, code: 'cte101', title: 'Programming', description: '' });
    assert.equal(course.code, 'CTE101');
    assert.equal(course.className, '1IT');
    assert.deepEqual((await store.listCourses('stu1')).map((c) => c.id), [course.id]);
    assert.deepEqual(await store.listCourses('stu3'), []);
    assert.deepEqual(await store.listCourses('lec2'), [], 'in the class, but not teaching this module');
    await assert.rejects(store.getCourse('stu3', course.id), code('COURSE_NOT_FOUND'));
    await assert.rejects(store.createCourse(lec1, { classId: ee1.id, code: 'XX', title: 'Nope' }), code('CLASS_NOT_FOUND'));
  });

  test('announcements and assignments come from the module lecturer', async () => {
    await store.postAnnouncement(lec1, course.id, { body: 'Welcome\nBring a laptop' });
    await assert.rejects(store.postAnnouncement(lec2, course.id, { body: 'x' }), code('COURSE_NOT_FOUND'));
    await assert.rejects(store.createAssignment(lec2, course.id, { title: 'x', brief: 'x', deadline: new Date(clock + DAY).toISOString(), rubric: RUBRIC }), code('COURSE_NOT_FOUND'));
    assignment = await store.createAssignment(lec1, course.id, { title: 'Report', brief: 'Write it', deadline: new Date(clock + DAY).toISOString(), rubric: RUBRIC });
    const page = await store.getCourse('stu1', course.id);
    assert.equal(page.announcements[0].authorName, 'LEC1');
    assert.deepEqual(page.assignments, [assignment]);
    assert.equal(page.nextAssignment.title, 'Report');
    assert.deepEqual(page.members.map((m) => [m.name, m.role]), [['LEC1', 'lecturer'], ['STU1', 'student'], ['STU2', 'student']]);
    assert.equal(JSON.stringify(page.members).includes('@'), false, 'no email addresses');
  });

  test('a group needs classmates, and nothing is kept when the workspace cannot be written', async () => {
    const body = (id, name, ...memberIds) => ({ id, name, memberIds });
    await assert.rejects(store.createGroup(stu1, assignment.id, body('g-x', 'A', 'stu3'), publishAs(stu1)), code('NOT_IN_CLASS'));
    await assert.rejects(store.createGroup(stu3, assignment.id, body('g-x', 'A', 'stu3'), publishAs(stu3)), code('ASSIGNMENT_NOT_FOUND'));
    const broken = async () => { throw new Error('could not write'); };
    await assert.rejects(store.createGroup(stu1, assignment.id, body('g-x', 'A', 'stu2'), broken), /could not write/);

    const group = await store.createGroup(stu1, assignment.id, body('g-1', 'A/1', 'stu2'), publishAs(stu1));
    assert.deepEqual(group.members.map((m) => m.uid), ['stu1', 'stu2'], 'the student who makes it is in it');
    const live = (await db.doc('groups/g-1').get()).data();
    assert.deepEqual(live.lecturerIds, ['lec1']);
    assert.equal(live.locked, false);
    assert.equal(live.deadlineAt.toDate().toISOString(), assignment.deadline);
    await assert.rejects(store.createGroup(stu2, assignment.id, body('g-2', 'B', 'stu2'), publishAs(stu2)), code('ALREADY_IN_GROUP'));
    const page = await store.getCourse('lec1', course.id);
    assert.deepEqual(page.groups.map((g) => [g.id, g.assignmentTitle, g.status, g.members.map((m) => m.name)]), [['g-1', 'Report', 'open', ['STU1', 'STU2']]]);
  });

  test('a deleted workspace frees its name and members; two groups racing for a student make one', async () => {
    await db.doc('groups/g-1').delete();
    const make = (user, id, name, memberIds) => store.createGroup(user, assignment.id, { id, name, memberIds }, publishAs(user));
    oneOf(await Promise.allSettled([make(stu1, 'g-3', 'A/1', ['stu2']), make(stu2, 'g-4', 'C', ['stu2'])]), 'ALREADY_IN_GROUP');
    for (const id of ['g-3', 'g-4']) await db.doc(`groups/${id}`).delete();
    await make(stu1, 'g-5', 'Same', ['stu1']);
    await assert.rejects(make(stu2, 'g-6', 'Same', ['stu2']), code('GROUP_NAME_TAKEN'));
  });

  test('no new groups after the deadline', async () => {
    clock += 2 * DAY;
    await assert.rejects(store.createGroup(stu2, assignment.id, { id: 'g-7', name: 'Late', memberIds: ['stu2'] }, publishAs(stu2)), code('DEADLINE_PASSED'));
    assert.equal((await store.listCourses('stu1'))[0].nextAssignment, null);
  });

  test('who may be removed, and when a class may be deleted', async () => {
    await assert.rejects(store.removeClassMember('lec2', it1.id, 'lec1'), code('CLASS_OWNER_STAYS'));
    await assert.rejects(store.deleteClass('lec1', it1.id), code('CLASS_NOT_EMPTY'));
    await assert.rejects(store.deleteClass('lec2', it1.id), code('FORBIDDEN'));
    await assert.rejects(store.removeClassMember('lec1', it1.id, 'stu3'), code('MEMBER_NOT_FOUND'));
    await store.removeClassMember('lec1', it1.id, 'stu1');
    assert.deepEqual(await store.listCourses('stu1'), [], 'a removed student loses the modules');
    assert.deepEqual((await store.getCourse('lec1', course.id)).groups[0].members, [{ uid: 'stu1', name: 'User' }], 'their group is still listed');
    await store.joinClass(stu1, ee1.joinCode); // and can now join another class
    const extra = await store.createCourse(lec2, { classId: it1.id, code: 'x1', title: 'Other' });
    await assert.rejects(store.removeClassMember('lec2', it1.id, 'lec2'), code('TEACHES_MODULES'));
    await db.doc(`courses/${extra.id}`).delete();
    await store.removeClassMember('lec2', it1.id, 'lec2'); // leaving
    assert.deepEqual((await store.listClasses('lec2')).map((c) => c.name), ['1EE']);
    assert.deepEqual((await store.listClassMembers('lec1', it1.id)).map((m) => [m.uid, m.role]), [['lec1', 'lecturer'], ['stu2', 'student']]);
  });
});
