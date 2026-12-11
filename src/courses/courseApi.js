// What the Modules tab needs from the backend (backend/src/courses/routes.js). src/api/index.js
// passes these methods as `courseApi`; each returns a promise and throws ApiError on failure.
//
//   listClasses()  createClass({ name })  joinClass(code)  updateClass(id, { joinEnabled | newCodes })
//   deleteClass(id)  listClassMembers(id)  removeClassMember(id, uid)
//   listMyCourses()  createCourse({ classId, code, title, description })  getCourse(id)
//   postAnnouncement(courseId, { body })
//   createAssignment(courseId, { title, brief, deadline, rubric })
//       deadline: ISO string; rubric: { time, edits, writing, tasks } fractions summing to 1
//   createGroup(assignmentId, { name, memberIds })
//
// Shapes:
//   Class         { id, name, lecturerNames[], studentCount } + for its lecturers { joinCode, lecturerCode, joinEnabled, isOwner }
//   Course        { id, code, title, description, classId, className, lecturerName, nextAssignment: { title, deadline } | null }
//   CourseDetail  Course + { announcements[], assignments[], groups[], members[], grades[] }
//   Announcement  { id, body, authorName, createdAt }
//   Assignment    { id, title, brief, deadline, rubric }
//   Group         { id, name, assignmentId, assignmentTitle, status, members: { uid, name }[] }   id = the workspace id
//   Member        { uid, name, role }
//   Grade         { id, studentName, assignmentTitle, grade }   grade 0-10, or null if not graded

export const COURSE_API_METHODS = Object.freeze([
  'listClasses',
  'createClass',
  'joinClass',
  'updateClass',
  'deleteClass',
  'listClassMembers',
  'removeClassMember',
  'listMyCourses',
  'createCourse',
  'getCourse',
  'postAnnouncement',
  'createAssignment',
  'createGroup',
]);

/** True only when `api` provides every method the Modules tab calls. */
export function isCourseApiReady(api) {
  return api != null && COURSE_API_METHODS.every((name) => typeof api[name] === 'function');
}
