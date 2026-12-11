// College admin: a read-only list of the college's courses. Names and counts only; documents
// and grades stay with the lecturer.
import React from 'react';
import { collegeApi } from '../../api';
import { toMillis } from '../../utils/billing.js';
import { Card, Empty, ErrorNote, Loading, Page, Pill, formatDate, useApi } from '../ui';

export default function Courses() {
  const courses = useApi(() => collegeApi.getCollegeCourses(), []);
  if (courses.loading) return <Loading />;
  const rows = courses.data?.courses || [];
  return (
    <Page title="Courses" intro="All courses at your college. Course content and grades stay with the lecturer.">
      <div className="stack" style={{ gap: 18 }}>
        <ErrorNote error={courses.error} />
        <Card>
          {rows.length === 0 ? (
            <Empty title="No courses yet">Courses appear here when your college's lecturers create them.</Empty>
          ) : (
            <div className="tw">
              <table className="table">
                <thead>
                  <tr><th scope="col">Course</th><th scope="col">Lecturer</th><th scope="col" className="r">Students</th><th scope="col">Deadline</th><th scope="col">Plan</th></tr>
                </thead>
                <tbody>
                  {rows.map((c) => (
                    <tr key={c.id}>
                      <td><strong>{c.name}</strong></td>
                      <td>{c.lecturers.join(', ') || '—'}</td>
                      <td className="r num">{c.students}</td>
                      <td>{c.deadline ? formatDate(toMillis(c.deadline) ?? Date.parse(c.deadline)) : '—'}</td>
                      <td>{c.covered ? <Pill tone="ok">College seat</Pill> : <Pill tone="warn">Not covered</Pill>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>
    </Page>
  );
}
