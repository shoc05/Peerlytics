// Classes, modules (the courses table), announcements, assignments and group rows in PostgreSQL.
// Access is checked here, inside the queries, so no route can forget it:
//   - a student reaches the modules of their one class;
//   - a lecturer reaches the classes they joined, and only the modules they teach.
import { newCode } from './schemas.js';

export class CourseError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

const UNIQUE_VIOLATION = '23505';
const LECTURERS_OF_CLASS = `ARRAY(SELECT u.display_name FROM class_members m JOIN users u ON u.id = m.user_id
  WHERE m.class_id = c.id AND m.class_role = 'lecturer' ORDER BY m.joined_at, u.display_name)`;
const LECTURERS_OF_COURSE = `(SELECT string_agg(u.display_name, ', ' ORDER BY e.joined_at, u.display_name)
  FROM enrolments e JOIN users u ON u.id = e.user_id WHERE e.course_id = co.id AND e.course_role = 'lecturer')`;
// $1 is the user. Students come through their class, lecturers through the module.
const CAN_SEE_COURSE = `(EXISTS (SELECT 1 FROM class_members m WHERE m.class_id = co.class_id AND m.user_id = $1 AND m.class_role = 'student')
  OR EXISTS (SELECT 1 FROM enrolments e WHERE e.course_id = co.id AND e.user_id = $1 AND e.course_role = 'lecturer'))`;

const assignmentRow = (a) => ({
  id: a.id,
  title: a.title,
  brief: a.brief,
  deadline: a.deadline.toISOString(),
  rubric: { time: Number(a.weight_time), edits: Number(a.weight_edits), writing: Number(a.weight_writing), tasks: Number(a.weight_tasks) },
});

export function createCourseStore(pool) {
  async function inTransaction(work) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await work(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  /** The user's row, made on first use. Firebase is the source; this is a copy for joins. */
  async function saveUser(client, { uid, email, name, role }) {
    const display = String(name || email?.split('@')[0] || 'User').trim().slice(0, 100) || 'User';
    // An address belongs to one live account; an older row with it is a deleted account.
    if (email) await client.query('UPDATE users SET email = NULL WHERE lower(email) = lower($1) AND id <> $2', [email, uid]);
    await client.query(
      `INSERT INTO users (id, email, display_name, role) VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET email = EXCLUDED.email, display_name = EXCLUDED.display_name, role = EXCLUDED.role, updated_at = now()`,
      [uid, email ?? null, display, role]
    );
  }

  /** The class, when `uid` is a lecturer in it (404 otherwise, so ids can't be probed). */
  async function teachingClass(client, classId, uid, lock = '') {
    const { rows } = await client.query(
      `SELECT c.* FROM classes c WHERE c.id = $1
         AND EXISTS (SELECT 1 FROM class_members m WHERE m.class_id = c.id AND m.user_id = $2 AND m.class_role = 'lecturer') ${lock}`,
      [classId, uid]
    );
    if (!rows[0]) throw new CourseError(404, 'CLASS_NOT_FOUND');
    return rows[0];
  }

  async function teachingCourse(client, courseId, uid) {
    const { rows } = await client.query(
      `SELECT co.id FROM courses co JOIN enrolments e ON e.course_id = co.id
        WHERE co.id = $1 AND e.user_id = $2 AND e.course_role = 'lecturer'`,
      [courseId, uid]
    );
    if (!rows[0]) throw new CourseError(404, 'COURSE_NOT_FOUND');
  }

  async function listClasses(client, uid, classId = null) {
    const { rows } = await client.query(
      `SELECT c.*, me.class_role, ${LECTURERS_OF_CLASS} AS lecturers,
              (SELECT count(*)::int FROM class_members s WHERE s.class_id = c.id AND s.class_role = 'student') AS students
         FROM classes c JOIN class_members me ON me.class_id = c.id AND me.user_id = $1
        WHERE $2::uuid IS NULL OR c.id = $2
        ORDER BY c.name, c.created_at`,
      [uid, classId]
    );
    return rows.map((c) => ({
      id: c.id,
      name: c.name,
      lecturerNames: c.lecturers,
      studentCount: c.students,
      // Only lecturers of the class get its codes.
      ...(c.class_role === 'lecturer'
        ? { joinCode: c.join_code, lecturerCode: c.lecturer_code, joinEnabled: c.join_enabled, isOwner: c.owner_id === uid }
        : {}),
    }));
  }

  async function listCourses(client, uid, courseId = null) {
    const { rows } = await client.query(
      `SELECT co.id, co.code, co.title, co.description, co.class_id, c.name AS class_name, ${LECTURERS_OF_COURSE} AS lecturer_name,
              next.title AS next_title, next.deadline AS next_deadline
         FROM courses co JOIN classes c ON c.id = co.class_id
         LEFT JOIN LATERAL (SELECT a.title, a.deadline FROM assignments a WHERE a.course_id = co.id AND a.deadline > now()
                             ORDER BY a.deadline LIMIT 1) next ON true
        WHERE co.archived_at IS NULL AND ${CAN_SEE_COURSE} AND ($2::uuid IS NULL OR co.id = $2)
        ORDER BY c.name, co.code, co.title`,
      [uid, courseId]
    );
    return rows.map((r) => ({
      id: r.id,
      code: r.code,
      title: r.title,
      description: r.description ?? '',
      classId: r.class_id,
      className: r.class_name,
      lecturerName: r.lecturer_name ?? '',
      nextAssignment: r.next_deadline ? { title: r.next_title, deadline: r.next_deadline.toISOString() } : null,
    }));
  }

  return {
    listClasses: (uid) => listClasses(pool, uid),

    async createClass(user, { name, collegeRef }) {
      try {
        return await inTransaction(async (client) => {
          await saveUser(client, user);
          const { rows } = await client.query(
            `INSERT INTO classes (name, college_ref, owner_id, join_code, lecturer_code) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
            [name, collegeRef ?? null, user.uid, newCode(), newCode()]
          );
          await client.query(`INSERT INTO class_members (class_id, user_id, class_role) VALUES ($1, $2, 'lecturer')`, [rows[0].id, user.uid]);
          return (await listClasses(client, user.uid, rows[0].id))[0];
        });
      } catch (err) {
        if (err.code === UNIQUE_VIOLATION && err.constraint === 'classes_scope_name_key') throw new CourseError(409, 'CLASS_NAME_TAKEN');
        throw err;
      }
    },

    /** Students use the student code, lecturers the lecturer code. Joining twice is harmless. */
    async joinClass(user, code) {
      try {
        return await inTransaction(async (client) => {
          const column = user.role === 'lecturer' ? 'lecturer_code' : 'join_code';
          const { rows } = await client.query(`SELECT id, join_enabled FROM classes WHERE ${column} = $1 FOR SHARE`, [code]);
          if (!rows[0]) throw new CourseError(404, 'JOIN_CODE_INVALID');
          const classId = rows[0].id;
          const already = await client.query('SELECT 1 FROM class_members WHERE class_id = $1 AND user_id = $2', [classId, user.uid]);
          if (!already.rowCount) {
            if (!rows[0].join_enabled) throw new CourseError(409, 'JOINING_CLOSED');
            await saveUser(client, user);
            await client.query('INSERT INTO class_members (class_id, user_id, class_role) VALUES ($1, $2, $3)', [classId, user.uid, user.role]);
          }
          return (await listClasses(client, user.uid, classId))[0];
        });
      } catch (err) {
        if (err.code === UNIQUE_VIOLATION && err.constraint === 'class_members_one_class_per_student') throw new CourseError(409, 'ALREADY_IN_CLASS');
        throw err;
      }
    },

    async updateClass(uid, classId, { joinEnabled, newCodes }) {
      return inTransaction(async (client) => {
        await teachingClass(client, classId, uid, 'FOR UPDATE');
        if (joinEnabled !== undefined) await client.query('UPDATE classes SET join_enabled = $2, updated_at = now() WHERE id = $1', [classId, joinEnabled]);
        if (newCodes) await client.query('UPDATE classes SET join_code = $2, lecturer_code = $3, updated_at = now() WHERE id = $1', [classId, newCode(), newCode()]);
        return (await listClasses(client, uid, classId))[0];
      });
    },

    /** Only the lecturer who made it, and only while it is empty (for a mistyped name). */
    async deleteClass(uid, classId) {
      return inTransaction(async (client) => {
        const found = await teachingClass(client, classId, uid, 'FOR UPDATE');
        if (found.owner_id !== uid) throw new CourseError(403, 'FORBIDDEN');
        const { rows } = await client.query(
          `SELECT EXISTS (SELECT 1 FROM courses WHERE class_id = $1) OR EXISTS (SELECT 1 FROM class_members WHERE class_id = $1 AND user_id <> $2) AS used`,
          [classId, uid]
        );
        if (rows[0].used) throw new CourseError(409, 'CLASS_NOT_EMPTY');
        await client.query('DELETE FROM classes WHERE id = $1', [classId]);
      });
    },

    async listClassMembers(uid, classId) {
      await teachingClass(pool, classId, uid);
      const { rows } = await pool.query(
        `SELECT u.id AS uid, u.display_name AS name, u.email, m.class_role AS role
           FROM class_members m JOIN users u ON u.id = m.user_id WHERE m.class_id = $1 ORDER BY m.class_role, u.display_name`,
        [classId]
      );
      return rows;
    },

    /** Any lecturer of the class may remove a student; a lecturer leaves by removing themselves. */
    async removeClassMember(uid, classId, memberId) {
      return inTransaction(async (client) => {
        const found = await teachingClass(client, classId, uid, 'FOR UPDATE');
        const { rows } = await client.query('SELECT class_role FROM class_members WHERE class_id = $1 AND user_id = $2', [classId, memberId]);
        if (!rows[0]) throw new CourseError(404, 'MEMBER_NOT_FOUND');
        const role = rows[0].class_role;
        if (role === 'lecturer') {
          if (memberId === found.owner_id) throw new CourseError(409, 'CLASS_OWNER_STAYS');
          if (uid !== memberId && uid !== found.owner_id) throw new CourseError(403, 'FORBIDDEN');
          const teaches = await client.query(
            `SELECT 1 FROM enrolments e JOIN courses co ON co.id = e.course_id WHERE co.class_id = $1 AND e.user_id = $2 LIMIT 1`,
            [classId, memberId]
          );
          if (teaches.rowCount) throw new CourseError(409, 'TEACHES_MODULES');
        }
        await client.query('DELETE FROM class_members WHERE class_id = $1 AND user_id = $2', [classId, memberId]);
        return { role };
      });
    },

    listCourses: (uid) => listCourses(pool, uid),

    async createCourse(user, { classId, code, title, description }) {
      return inTransaction(async (client) => {
        await teachingClass(client, classId, user.uid, 'FOR SHARE');
        await saveUser(client, user);
        const { rows } = await client.query(
          `INSERT INTO courses (class_id, code, title, description, join_code, join_code_enabled, owner_id)
           VALUES ($1, $2, $3, $4, $5, false, $6) RETURNING id`, // joining is by class, so the module's own code stays off
          [classId, code.toUpperCase(), title, description || null, newCode(), user.uid]
        );
        await client.query(`INSERT INTO enrolments (course_id, user_id, course_role, joined_via) VALUES ($1, $2, 'lecturer', 'owner')`, [rows[0].id, user.uid]);
        return (await listCourses(client, user.uid, rows[0].id))[0];
      });
    },

    /** Everything on a module page except live group data and grades, which are in Firestore. */
    async getCourse(uid, courseId) {
      const [course] = await listCourses(pool, uid, courseId);
      if (!course) throw new CourseError(404, 'COURSE_NOT_FOUND');
      const [announcements, assignments, members, groups] = await Promise.all([
        pool.query(
          `SELECT a.id, a.body, a.created_at, u.display_name FROM announcements a JOIN users u ON u.id = a.author_id
            WHERE a.course_id = $1 ORDER BY a.pinned DESC, a.created_at DESC`,
          [courseId]
        ),
        pool.query('SELECT * FROM assignments WHERE course_id = $1 ORDER BY deadline, title', [courseId]),
        pool.query(
          `SELECT u.id AS uid, u.display_name AS name, e.course_role AS role FROM enrolments e JOIN users u ON u.id = e.user_id
            WHERE e.course_id = $1 AND e.course_role = 'lecturer'
           UNION ALL
           (SELECT u.id, u.display_name, m.class_role FROM class_members m JOIN users u ON u.id = m.user_id
            WHERE m.class_id = $2 AND m.class_role = 'student' ORDER BY u.display_name)`,
          [courseId, course.classId]
        ),
        pool.query(
          `SELECT w.id, w.name, w.assignment_id, w.status, a.title AS assignment_title,
                  json_agg(json_build_object('uid', u.id, 'name', u.display_name) ORDER BY u.display_name) AS members
             FROM workspaces w JOIN assignments a ON a.id = w.assignment_id
             JOIN workspace_members wm ON wm.workspace_id = w.id JOIN users u ON u.id = wm.user_id
            WHERE a.course_id = $1 GROUP BY w.id, a.title, a.deadline ORDER BY a.deadline, w.name`,
          [courseId]
        ),
      ]);
      return {
        ...course,
        announcements: announcements.rows.map((a) => ({ id: a.id, body: a.body, authorName: a.display_name, createdAt: a.created_at.toISOString() })),
        assignments: assignments.rows.map(assignmentRow),
        members: members.rows,
        groups: groups.rows.map((g) => ({ id: g.id, name: g.name, assignmentId: g.assignment_id, assignmentTitle: g.assignment_title, status: g.status, members: g.members })),
      };
    },

    async postAnnouncement(user, courseId, { body }) {
      return inTransaction(async (client) => {
        await teachingCourse(client, courseId, user.uid);
        await saveUser(client, user);
        const { rows } = await client.query(
          `INSERT INTO announcements (course_id, author_id, title, body) VALUES ($1, $2, $3, $4) RETURNING id, created_at,
             (SELECT display_name FROM users WHERE id = $2) AS name`,
          [courseId, user.uid, body.split('\n')[0].trim().slice(0, 200), body]
        );
        return { id: rows[0].id, body, authorName: rows[0].name, createdAt: rows[0].created_at.toISOString() };
      });
    },

    async createAssignment(user, courseId, { title, brief, deadline, rubric }) {
      return inTransaction(async (client) => {
        await teachingCourse(client, courseId, user.uid);
        const w = ['time', 'edits', 'writing', 'tasks'].map((k) => (Math.round(rubric[k] * 100) / 100).toFixed(2));
        const { rows } = await client.query(
          `INSERT INTO assignments (course_id, title, brief, deadline, weight_time, weight_edits, weight_writing, weight_tasks, created_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING *`,
          [courseId, title, brief, new Date(deadline), ...w, user.uid]
        );
        return assignmentRow(rows[0]);
      });
    },

    /** Which groups of one assignment exist here, to drop rows whose workspace was deleted. */
    async assignmentGroupIds(assignmentId) {
      const { rows } = await pool.query(
        `SELECT w.id FROM workspaces w WHERE w.assignment_id = $1 AND NOT EXISTS (SELECT 1 FROM submissions s WHERE s.workspace_id = w.id)`,
        [assignmentId]
      );
      return rows.map((r) => r.id);
    },

    async forgetGroups(ids) {
      if (ids.length) await pool.query('DELETE FROM workspaces WHERE id = ANY($1::text[])', [ids]);
    },

    /**
     * Add a group. `publish` writes the Firestore workspace inside this transaction: if it
     * fails, nothing is kept here either.
     */
    async createGroup(user, assignmentId, { id, name, memberIds }, publish) {
      try {
        return await inTransaction(async (client) => {
          const { rows } = await client.query(
            `SELECT a.id, a.title, a.deadline, a.deadline <= now() AS closed, co.id AS course_id, co.code, co.class_id, c.name AS class_name
               FROM assignments a JOIN courses co ON co.id = a.course_id JOIN classes c ON c.id = co.class_id
              WHERE a.id = $2 AND ${CAN_SEE_COURSE}`,
            [user.uid, assignmentId]
          );
          const a = rows[0];
          if (!a) throw new CourseError(404, 'ASSIGNMENT_NOT_FOUND');
          if (a.closed) throw new CourseError(409, 'DEADLINE_PASSED');
          const uids = [...new Set(user.role === 'student' ? [user.uid, ...memberIds] : memberIds)];
          if (uids.length < 1 || uids.length > 20) throw new CourseError(400, 'INVALID_BODY');
          const members = await client.query(
            `SELECT u.id AS uid, u.display_name AS name FROM class_members m JOIN users u ON u.id = m.user_id
              WHERE m.class_id = $1 AND m.class_role = 'student' AND u.id = ANY($2::text[]) ORDER BY u.display_name FOR SHARE OF m`,
            [a.class_id, uids]
          );
          if (members.rowCount !== uids.length) throw new CourseError(400, 'NOT_IN_CLASS');
          const lecturers = await client.query(`SELECT user_id FROM enrolments WHERE course_id = $1 AND course_role = 'lecturer'`, [a.course_id]);
          await client.query(`INSERT INTO workspaces (id, assignment_id, name, created_via, created_by) VALUES ($1, $2, $3, 'manual', $4)`, [id, a.id, name, user.uid]);
          await client.query(`INSERT INTO workspace_members (workspace_id, user_id, assignment_id) SELECT $1, unnest($2::text[]), $3`, [id, uids, a.id]);
          await publish({
            id,
            name,
            members: members.rows,
            lecturerIds: lecturers.rows.map((r) => r.user_id),
            deadline: a.deadline.toISOString(),
            assignmentId: a.id,
            assignmentTitle: a.title,
            courseId: a.course_id,
            courseCode: a.code,
            className: a.class_name,
          });
          return { id, name, assignmentId: a.id, assignmentTitle: a.title, status: 'open', members: members.rows };
        });
      } catch (err) {
        if (err.code === UNIQUE_VIOLATION && err.constraint === 'workspaces_assignment_name_key') throw new CourseError(409, 'GROUP_NAME_TAKEN');
        if (err.code === UNIQUE_VIOLATION && err.constraint === 'workspace_members_one_group_per_assignment') throw new CourseError(409, 'ALREADY_IN_GROUP');
        throw err;
      }
    },

    /** Copy a lecturer's extension here: the deadline job reads this one for module groups. */
    async recordExtension({ workspaceId, deadline, previous, reason, user }) {
      const { rowCount } = await pool.query('SELECT 1 FROM workspaces WHERE id = $1', [workspaceId]);
      if (!rowCount) return false; // a workspace outside any module: Firestore has its deadline
      await inTransaction(async (client) => {
        await saveUser(client, user);
        await client.query(
          `INSERT INTO group_extensions (workspace_id, deadline, previous_deadline, reason, granted_by) VALUES ($1, $2, $3, $4, $5)`,
          [workspaceId, deadline, previous, reason, user.uid]
        );
      });
      return true;
    },
  };
}
