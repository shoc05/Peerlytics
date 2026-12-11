// Filtering and ordering for the Modules tab and group forms. Pure, for node --test.

/** Modules of one class (or all) whose code, title or lecturer contains every search word. */
export function filterCourses(courses, { classId = '', search = '' } = {}) {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  return courses.filter((c) => {
    if (classId && c.classId !== classId) return false;
    const text = `${c.code} ${c.title} ${c.lecturerName} ${c.className}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}

/** Modules with something due, soonest first. */
export function upcomingDeadlines(courses, limit = 5) {
  return courses
    .filter((c) => c.nextAssignment)
    .sort((a, b) => Date.parse(a.nextAssignment.deadline) - Date.parse(b.nextAssignment.deadline))
    .slice(0, limit);
}

/** Students of the module who are not yet in a group for this assignment. */
export function freeStudents(course, assignmentId) {
  const taken = new Set((course.groups || []).filter((g) => g.assignmentId === assignmentId).flatMap((g) => g.members.map((m) => m.uid)));
  return (course.members || []).filter((m) => m.role === 'student' && !taken.has(m.uid));
}

/** The group `uid` is in for this assignment, or null. */
export function groupOf(course, assignmentId, uid) {
  return (course.groups || []).find((g) => g.assignmentId === assignmentId && g.members.some((m) => m.uid === uid)) ?? null;
}
