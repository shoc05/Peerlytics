// The class and module store against a real PostgreSQL (npm run test:db), in a throwaway
// database that is dropped afterwards. Rows inserted here are test fixtures, not app data.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, before, describe, test } from 'node:test';
import pg from 'pg';
import { runner } from 'node-pg-migrate';
import { createDeadlineStore } from '../jobs/deadlines/postgres.js';
import { createCourseStore } from './store.js';

const adminUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../db/migrations');
const dbName = `peerlytics_itest_${randomBytes(4).toString('hex')}`;
const person = (uid, role) => ({ uid, role, email: `${uid}@example.com`, name: uid.toUpperCase() });
const [lec1, lec2] = ['lec1', 'lec2'].map((u) => person(u, 'lecturer'));
const [stu1, stu2, stu3] = ['stu1', 'stu2', 'stu3'].map((u) => person(u, 'student'));
const soon = () => new Date(Date.now() + 86_400_000).toISOString();
const code = (c) => (err) => err.code === c;

let pool;
let store;
async function adminQuery(sql) {
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  try { await admin.query(sql); } finally { await admin.end(); }
}
before(async () => {
  assert.ok(adminUrl, 'Set TEST_DATABASE_URL (or DATABASE_URL) to run the database tests.');
  await adminQuery(`CREATE DATABASE ${dbName}`);
  const url = new URL(adminUrl);
  url.pathname = `/${dbName}`;
  await runner({ databaseUrl: url.toString(), dir, direction: 'up', migrationsTable: 'pgmigrations', log: () => {} });
  pool = new pg.Pool({ connectionString: url.toString(), max: 5 });
  store = createCourseStore(pool);
});
after(async () => {
  await pool?.end();
  if (adminUrl) await adminQuery(`DROP DATABASE IF EXISTS ${dbName} WITH (FORCE)`);
});

describe('classes and modules on PostgreSQL', () => {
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
  });

  test('a student is in one class only, even when two joins race', async () => {
    const results = await Promise.allSettled([store.joinClass(stu1, it1.joinCode), store.joinClass(stu1, ee1.joinCode)]);
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
    assert.equal(results.find((r) => r.status === 'rejected').reason.code, 'ALREADY_IN_CLASS');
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
    assignment = await store.createAssignment(lec1, course.id, { title: 'Report', brief: 'Write it', deadline: soon(), rubric: { time: 0.1, edits: 0.2, writing: 0.5, tasks: 0.2 } });
    const page = await store.getCourse('stu1', course.id);
    assert.equal(page.announcements[0].authorName, 'LEC1');
    assert.deepEqual(page.assignments[0].rubric, { time: 0.1, edits: 0.2, writing: 0.5, tasks: 0.2 });
    assert.equal(page.nextAssignment.title, 'Report');
    assert.deepEqual(page.members.map((m) => [m.name, m.role]), [['LEC1', 'lecturer'], ['STU1', 'student'], ['STU2', 'student']]);
    assert.equal(JSON.stringify(page.members).includes('@'), false, 'no email addresses');
  });

  test('a group needs classmates, publishes once and is rolled back when publishing fails', async () => {
    await assert.rejects(store.createGroup(stu1, assignment.id, { id: 'g-x', name: 'A', memberIds: ['stu3'] }, async () => {}), code('NOT_IN_CLASS'));
    await assert.rejects(store.createGroup(stu3, assignment.id, { id: 'g-x', name: 'A', memberIds: ['stu3'] }, async () => {}), code('ASSIGNMENT_NOT_FOUND'));
    await assert.rejects(store.createGroup(stu1, assignment.id, { id: 'g-x', name: 'A', memberIds: ['stu2'] }, async () => { throw new Error('firestore down'); }), /firestore down/);
    let published;
    const group = await store.createGroup(stu1, assignment.id, { id: 'g-1', name: 'A', memberIds: ['stu2'] }, async (g) => { published = g; });
    assert.deepEqual(group.members.map((m) => m.uid), ['stu1', 'stu2'], 'the student who makes it is in it');
    assert.deepEqual(published.lecturerIds, ['lec1']);
    await assert.rejects(store.createGroup(stu2, assignment.id, { id: 'g-2', name: 'B', memberIds: ['stu2'] }, async () => {}), code('ALREADY_IN_GROUP'));
  });

  test('an extension reaches the deadline job; a deleted workspace frees its members', async () => {
    const jobs = createDeadlineStore(pool);
    const past = Date.parse(assignment.deadline) + 1000;
    assert.deepEqual((await jobs.dueWorkspaces(past)).map((w) => w.id), ['g-1']);
    const later = new Date(past + 86_400_000).toISOString();
    assert.equal(await store.recordExtension({ workspaceId: 'g-1', deadline: later, previous: assignment.deadline, reason: 'Illness', user: lec1 }), true);
    assert.equal(await store.recordExtension({ workspaceId: 'not-here', deadline: later, previous: null, reason: 'Illness', user: lec1 }), false);
    assert.deepEqual(await jobs.dueWorkspaces(past), []);
    assert.deepEqual(await store.assignmentGroupIds(assignment.id), ['g-1']);
    await store.forgetGroups(['g-1']);
    await store.createGroup(stu2, assignment.id, { id: 'g-3', name: 'A', memberIds: ['stu2'] }, async () => {});
  });

  test('no new groups after the deadline', async () => {
    await pool.query(`UPDATE assignments SET deadline = now() - interval '1 minute' WHERE id = $1`, [assignment.id]);
    await assert.rejects(store.createGroup(stu1, assignment.id, { id: 'g-4', name: 'Late', memberIds: ['stu1'] }, async () => {}), code('DEADLINE_PASSED'));
  });

  test('who may be removed, and when a class may be deleted', async () => {
    await assert.rejects(store.removeClassMember('lec2', it1.id, 'lec1'), code('CLASS_OWNER_STAYS'));
    await assert.rejects(store.deleteClass('lec1', it1.id), code('CLASS_NOT_EMPTY'));
    await assert.rejects(store.deleteClass('lec2', it1.id), code('FORBIDDEN'));
    await store.removeClassMember('lec1', it1.id, 'stu1');
    assert.deepEqual(await store.listCourses('stu1'), [], 'a removed student loses the modules');
    await store.joinClass(stu1, ee1.joinCode); // and can now join another class
    await store.removeClassMember('lec2', it1.id, 'lec2'); // leaving
    assert.deepEqual((await store.listClasses('lec2')).map((c) => c.name), ['1EE']);
  });
});
