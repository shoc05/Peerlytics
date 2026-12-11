// Class and module routes: who may call them, what they accept, and the Firestore side.
// The store is stubbed here; store.pg.itest.js runs it on a real PostgreSQL.
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import express from 'express';
import { fakeAuth } from '../auth/testFakes.js';
import { fakeFirestore } from '../jobs/deadlines/fakeFirestore.js';
import { JOIN_LIMIT, createCourseRouter } from './routes.js';
import { assignmentBody, classBody, joinBody, newCode } from './schemas.js';
import { CourseError } from './store.js';

const ID = '11111111-1111-4111-8111-111111111111';
const TOKENS = Object.fromEntries(
  [['lec', 'lecturer'], ['stu', 'student'], ['boss', 'superAdmin'], ['new', undefined]].map(([uid, role]) => [uid, { uid, email: `${uid}@x.bt`, ...(role ? { role } : {}) }])
);
let calls;
let store;
let fs;
let server;
let base;
let clock;
const record = (name, result) => async (...args) => {
  calls.push([name, ...args]);
  return typeof result === 'function' ? result(...args) : result;
};

before(async () => {
  const app = express();
  app.use(express.json());
  const getClients = () => ({ auth: fakeAuth({ tokens: TOKENS }), db: fs });
  const proxy = new Proxy({}, { get: (_t, name) => store[name] });
  app.use('/api', createCourseRouter({ getClients, store: proxy, now: () => clock }));
  app.use('/none', createCourseRouter({ getClients, db: { pool: null } }));
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => new Promise((r) => server.close(r)));
beforeEach(() => {
  calls = [];
  clock = (clock ?? 0) + JOIN_LIMIT.windowMs;
  fs = fakeFirestore({ 'users/stu': { name: 'Pema' }, 'users/lec': { name: 'Karma' } });
  store = {};
});

async function call(method, path, token, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.json(), retryAfter: res.headers.get('Retry-After') };
}

test('every route needs a sign-in and a student or lecturer role', async () => {
  for (const [method, path] of [['GET', '/classes'], ['POST', '/classes/join'], ['GET', '/courses'], ['GET', `/courses/${ID}`], ['POST', `/assignments/${ID}/groups`]]) {
    assert.equal((await call(method, `/api${path}`)).status, 401, path);
    assert.equal((await call(method, `/api${path}`, 'boss')).status, 403, path);
    assert.equal((await call(method, `/api${path}`, 'new')).body.code, 'NO_ROLE', path);
  }
});

test('students cannot use the lecturer routes', async () => {
  for (const [method, path] of [
    ['POST', '/classes'], ['PATCH', `/classes/${ID}`], ['DELETE', `/classes/${ID}`], ['GET', `/classes/${ID}/members`],
    ['DELETE', `/classes/${ID}/members/x`], ['POST', '/courses'], ['POST', `/courses/${ID}/announcements`], ['POST', `/courses/${ID}/assignments`],
  ]) assert.equal((await call(method, `/api${path}`, 'stu', method === 'GET' ? undefined : {})).status, 403, path);
});

test('without a database the routes say so', async () => {
  assert.equal((await call('GET', '/none/classes', 'stu')).body.code, 'DATABASE_UNAVAILABLE');
});

test('joining cleans the code, uses the profile name and puts the class on the profile', async () => {
  store.joinClass = record('joinClass', { id: ID, name: '1IT' });
  const r = await call('POST', '/api/classes/join', 'stu', { code: ' abcd-2345 ' });
  assert.equal(r.status, 200);
  assert.equal(calls[0][1].name, 'Pema');
  assert.equal(calls[0][1].role, 'student');
  assert.equal(calls[0][2], 'ABCD2345');
  assert.equal(fs.store.get('users/stu').classSection, '1IT');
  await call('POST', '/api/classes/join', 'lec', { code: 'ABCD2345' });
  assert.equal(fs.store.get('users/lec').classSection, undefined, 'a lecturer has no single class');
});

test('a second class is refused with a clear message', async () => {
  store.joinClass = async () => { throw new CourseError(409, 'ALREADY_IN_CLASS'); };
  const r = await call('POST', '/api/classes/join', 'stu', { code: 'ABCD2345' });
  assert.equal(r.status, 409);
  assert.match(r.body.error, /one class only/);
});

test('guessing codes is rate limited per person', async () => {
  store.joinClass = async () => { throw new CourseError(404, 'JOIN_CODE_INVALID'); };
  for (let i = 0; i < JOIN_LIMIT.max; i += 1) assert.equal((await call('POST', '/api/classes/join', 'stu', { code: 'X' })).status, 404);
  const r = await call('POST', '/api/classes/join', 'stu', { code: 'X' });
  assert.equal(r.status, 429);
  assert.equal(r.retryAfter, '60');
  assert.equal((await call('POST', '/api/classes/join', 'lec', { code: 'X' })).status, 404);
});

test('removing a student clears the class on their profile', async () => {
  await fs.doc('users/stu').set({ classSection: '1IT' }, { merge: true });
  store.removeClassMember = record('removeClassMember', { role: 'student' });
  assert.equal((await call('DELETE', `/api/classes/${ID}/members/stu`, 'lec')).status, 200);
  assert.equal(fs.store.get('users/stu').classSection, '');
});

test('bodies are checked; bad ids are 404', async () => {
  assert.equal((await call('POST', '/api/classes', 'lec', { name: '1IT!' })).body.details[0].path, 'name');
  assert.equal((await call('GET', '/api/courses/nope', 'stu')).status, 404);
  const good = { title: 'Report', brief: 'Do it', deadline: new Date(clock + 1000).toISOString(), rubric: { time: 0.3333, edits: 0.3333, writing: 0.3334, tasks: 0 } };
  assert.equal(assignmentBody.safeParse(good).success, false, 'rounds to 99%');
  good.rubric = { time: 0.1, edits: 0.2, writing: 0.5, tasks: 0.2 };
  assert.equal(assignmentBody.safeParse(good).success, true);
  assert.equal((await call('POST', `/api/courses/${ID}/assignments`, 'lec', { ...good, deadline: new Date(clock).toISOString() })).body.code, 'DEADLINE_IN_PAST');
});

test('class names and codes are normalised', () => {
  assert.equal(classBody.parse({ name: ' 1 it ' }).name, '1IT');
  assert.equal(classBody.parse({ name: '4a' }).name, '4A');
  assert.equal(joinBody.parse({ code: 'ab cd-23 45' }).code, 'ABCD2345');
  for (let i = 0; i < 50; i += 1) assert.match(newCode(), /^[A-HJKMNP-Z2-9]{8}$/);
});

const published = {
  name: 'Team A', members: [{ uid: 'stu', name: 'Pema' }, { uid: 'stu2', name: 'Dorji' }], lecturerIds: ['lec'], deadline: '2027-01-01T00:00:00.000Z',
  assignmentId: ID, assignmentTitle: 'Report', courseId: ID, courseCode: 'CTE101', className: '1IT',
};

test('a group becomes a live workspace, and members are told', async () => {
  fs.store.set('users/stu2', { name: 'Dorji', groupId: 'old-group' });
  store.assignmentGroupIds = record('assignmentGroupIds', ['gone']);
  store.forgetGroups = record('forgetGroups');
  store.createGroup = async (user, _id, body, publish) => {
    await publish({ ...published, id: body.id });
    return { id: body.id, name: body.name };
  };
  const r = await call('POST', `/api/assignments/${ID}/groups`, 'stu', { name: 'Team A', memberIds: ['stu2'] });
  assert.equal(r.status, 201);
  const group = fs.store.get(`groups/${r.body.id}`);
  assert.deepEqual(group.memberIds, ['stu', 'stu2']);
  assert.deepEqual(group.lecturerIds, ['lec']);
  assert.deepEqual(group.submittedToLecturers, [], 'lecturers see nothing before submission');
  assert.equal(group.deadline, published.deadline);
  assert.equal(fs.store.get('users/stu').groupId, r.body.id);
  assert.equal(fs.store.get('users/stu2').groupId, 'old-group');
  const notes = [...fs.store.keys()].filter((k) => k.includes('/notifications/'));
  assert.equal(notes.length, 1);
  assert.ok(notes[0].startsWith('users/stu2/'));
  assert.deepEqual(calls.find((c) => c[0] === 'forgetGroups')[1], ['gone']);
});

test('a student sees only their own grade; the lecturer sees the group', async () => {
  fs.store.set('groups/g1', {});
  fs.store.set('groups/g1/grades/stu', { grade: 8 });
  fs.store.set('groups/g1/grades/stu2', { grade: 5 });
  store.getCourse = async () => ({ id: ID, groups: [{ id: 'g1', members: published.members, assignmentTitle: 'Report' }, { id: 'deleted', members: published.members, assignmentTitle: 'Report' }] });
  const own = (await call('GET', `/api/courses/${ID}`, 'stu')).body;
  assert.deepEqual(own.grades.map((g) => [g.studentName, g.grade]), [['Pema', 8]]);
  assert.deepEqual(own.groups.map((g) => g.id), ['g1'], 'a deleted workspace is not listed');
  const all = (await call('GET', `/api/courses/${ID}`, 'lec')).body;
  assert.deepEqual(all.grades.map((g) => g.grade), [8, 5]);
});
