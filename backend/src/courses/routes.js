// Classes (1IT, 4EE) and modules: /api/classes, /api/courses, /api/assignments. Students and
// lecturers only. The data is in PostgreSQL (store.js); group workspaces and grades stay in
// Firestore (workspaces.js). Join codes are guessable in theory, so joining is rate limited.
import { randomUUID } from 'node:crypto';
import express from 'express';
import { sendError, zodDetails } from '../auth/errors.js';
import { getAdmin } from '../auth/firebaseAdmin.js';
import { createRequireAuth, requireRole } from '../auth/middleware.js';
import {
  announcementBody, assignmentBody, classBody, classPatch, courseBody, groupBody, joinBody, uidParam, uuidParam,
} from './schemas.js';
import { CourseError, createCourseStore } from './store.js';
import { mirrorClass, missingWorkspaces, publishWorkspace, readGrades } from './workspaces.js';

export const JOIN_LIMIT = { max: 10, windowMs: 60_000 };

const wrap = (fn) => (req, res, next) =>
  fn(req, res, next).catch((err) => (err instanceof CourseError ? sendError(res, err.status, err.code, err.details) : next(err)));

function parse(schema, value) {
  const out = schema.safeParse(value);
  if (!out.success) throw Object.assign(new CourseError(400, 'INVALID_BODY'), { details: zodDetails(out.error) });
  return out.data;
}

const idOf = (req, name = 'id') => {
  const out = uuidParam.safeParse(req.params[name]);
  if (!out.success) throw new CourseError(404, 'NOT_FOUND');
  return out.data;
};

/** @param {{ db?: { pool: import('pg').Pool | null }, getClients?: typeof getAdmin, store?: ReturnType<typeof createCourseStore>, now?: () => number }} deps */
export function createCourseRouter({ db, getClients = getAdmin, store, now = Date.now } = {}) {
  const router = express.Router();
  const requireAuth = createRequireAuth(() => getClients()?.auth ?? null);
  const courses = store ?? (db?.pool ? createCourseStore(db.pool) : null);
  const firestore = () => getClients().db;

  const ready = (_req, res, next) => (courses ? next() : sendError(res, 503, 'DATABASE_UNAVAILABLE'));
  const anyone = [requireAuth, requireRole('student', 'lecturer'), ready];
  const lecturer = [requireAuth, requireRole('lecturer'), ready];

  // The name people see comes from the profile, not from the request.
  async function person(req) {
    const profile = await firestore().collection('users').doc(req.user.uid).get();
    const { uid, email, role, collegeId } = req.user;
    return { uid, email, role, collegeId, name: (profile.exists && profile.get('name')) || email?.split('@')[0] || 'User' };
  }

  const tries = new Map();
  function limitJoins(req, res, next) {
    const at = now();
    for (const [uid, t] of tries) if (at - t.start >= JOIN_LIMIT.windowMs) tries.delete(uid);
    const t = tries.get(req.user.uid) ?? { start: at, count: 0 };
    tries.set(req.user.uid, t);
    t.count += 1;
    if (t.count <= JOIN_LIMIT.max) return next();
    res.set('Retry-After', String(Math.ceil((t.start + JOIN_LIMIT.windowMs - at) / 1000)));
    return sendError(res, 429, 'TOO_MANY_TRIES');
  }

  async function mirror(uid, name) {
    try {
      await mirrorClass(firestore(), uid, name);
    } catch (err) {
      console.warn('[classes] profile class not updated:', err.message);
    }
  }

  // ── Classes ──
  router.get('/classes', anyone, wrap(async (req, res) => {
    res.json({ classes: await courses.listClasses(req.user.uid) });
  }));

  router.post('/classes', lecturer, wrap(async (req, res) => {
    const { name } = parse(classBody, req.body);
    const user = await person(req);
    res.status(201).json(await courses.createClass(user, { name, collegeRef: user.collegeId }));
  }));

  router.post('/classes/join', anyone, limitJoins, wrap(async (req, res) => {
    const { code } = parse(joinBody, req.body);
    const joined = await courses.joinClass(await person(req), code);
    if (req.user.role === 'student') await mirror(req.user.uid, joined.name);
    res.json(joined);
  }));

  router.patch('/classes/:id', lecturer, wrap(async (req, res) => {
    res.json(await courses.updateClass(req.user.uid, idOf(req), parse(classPatch, req.body)));
  }));

  router.delete('/classes/:id', lecturer, wrap(async (req, res) => {
    await courses.deleteClass(req.user.uid, idOf(req));
    res.json({ ok: true });
  }));

  router.get('/classes/:id/members', lecturer, wrap(async (req, res) => {
    res.json({ members: await courses.listClassMembers(req.user.uid, idOf(req)) });
  }));

  router.delete('/classes/:id/members/:uid', lecturer, wrap(async (req, res) => {
    const memberId = parse(uidParam, req.params.uid);
    const { role } = await courses.removeClassMember(req.user.uid, idOf(req), memberId);
    if (role === 'student') await mirror(memberId, '');
    res.json({ ok: true });
  }));

  // ── Modules ──
  router.get('/courses', anyone, wrap(async (req, res) => {
    res.json({ courses: await courses.listCourses(req.user.uid) });
  }));

  router.post('/courses', lecturer, wrap(async (req, res) => {
    const body = parse(courseBody, req.body);
    res.status(201).json(await courses.createCourse(await person(req), body));
  }));

  router.get('/courses/:id', anyone, wrap(async (req, res) => {
    const course = await courses.getCourse(req.user.uid, idOf(req));
    const gone = new Set(await missingWorkspaces(firestore(), course.groups.map((g) => g.id)));
    const groups = course.groups.filter((g) => !gone.has(g.id));
    res.json({ ...course, groups, grades: await readGrades(firestore(), groups, req.user) });
  }));

  router.post('/courses/:id/announcements', lecturer, wrap(async (req, res) => {
    const body = parse(announcementBody, req.body);
    res.status(201).json(await courses.postAnnouncement(await person(req), idOf(req), body));
  }));

  router.post('/courses/:id/assignments', lecturer, wrap(async (req, res) => {
    const body = parse(assignmentBody, req.body);
    if (Date.parse(body.deadline) <= now()) throw new CourseError(400, 'DEADLINE_IN_PAST');
    res.status(201).json(await courses.createAssignment(await person(req), idOf(req), body));
  }));

  // ── Groups: one live workspace per group, for one assignment ──
  router.post('/assignments/:id/groups', anyone, wrap(async (req, res) => {
    const assignmentId = idOf(req);
    const body = parse(groupBody, req.body);
    const user = await person(req);
    // A deleted workspace must not keep its members from starting a new group.
    await courses.forgetGroups(await missingWorkspaces(firestore(), await courses.assignmentGroupIds(assignmentId)));
    const group = await courses.createGroup(user, assignmentId, { ...body, id: `group-${randomUUID()}` }, (g) => publishWorkspace(firestore(), g, user));
    res.status(201).json(group);
  }));

  return router;
}
