import test from 'node:test';
import assert from 'node:assert/strict';
import { filterCourses, freeStudents, groupOf, upcomingDeadlines } from './courseList.js';

const courses = [
  { id: 'a', code: 'CTE101', title: 'Programming', lecturerName: 'Karma', classId: 'x', className: '1IT', nextAssignment: { title: 'Late', deadline: '2027-03-01T00:00:00Z' } },
  { id: 'b', code: 'MAT101', title: 'Maths', lecturerName: 'Dawa', classId: 'y', className: '4EE', nextAssignment: { title: 'Soon', deadline: '2027-01-01T00:00:00Z' } },
  { id: 'c', code: 'ENG101', title: 'English', lecturerName: 'Dawa', classId: 'y', className: '4EE', nextAssignment: null },
];
const ids = (list) => list.map((c) => c.id);

test('modules are filtered by class and by every search word', () => {
  assert.deepEqual(ids(filterCourses(courses)), ['a', 'b', 'c']);
  assert.deepEqual(ids(filterCourses(courses, { classId: 'y' })), ['b', 'c']);
  assert.deepEqual(ids(filterCourses(courses, { search: ' dawa  ENG ' })), ['c']);
  assert.deepEqual(ids(filterCourses(courses, { classId: 'x', search: 'maths' })), []);
});

test('deadlines are soonest first, without modules that have none', () => {
  assert.deepEqual(ids(upcomingDeadlines(courses)), ['b', 'a']);
  assert.deepEqual(ids(upcomingDeadlines(courses, 1)), ['b']);
});

test('a student in a group is not offered again for that assignment only', () => {
  const course = {
    members: [{ uid: 'l', role: 'lecturer' }, { uid: 's1', role: 'student' }, { uid: 's2', role: 'student' }],
    groups: [{ id: 'g', assignmentId: 'as1', members: [{ uid: 's1' }] }],
  };
  assert.deepEqual(freeStudents(course, 'as1').map((m) => m.uid), ['s2']);
  assert.deepEqual(freeStudents(course, 'as2').map((m) => m.uid), ['s1', 's2']);
  assert.equal(groupOf(course, 'as1', 's1').id, 'g');
  assert.equal(groupOf(course, 'as1', 's2'), null);
});
