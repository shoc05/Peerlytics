// Filtering, ordering and counting for the Modules tab. Pure, for node --test.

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

/** Places taken and offered (null for individual work, which has no limit), and how many submitted. */
export function placesOf(assignment, groups) {
  return {
    taken: groups.reduce((n, g) => n + g.members.length, 0),
    places: assignment.individual ? null : groups.length * assignment.groupSize,
    submitted: groups.filter((g) => g.status === 'submitted').length,
  };
}

/** The group `uid` is in for this assignment, or null. */
export function groupOf(course, assignmentId, uid) {
  return (course.groups || []).find((g) => g.assignmentId === assignmentId && g.members.some((m) => m.uid === uid)) ?? null;
}
