// Super admin: every account. Change a role (with a reason) and suspend or reactivate. A super
// admin can't be demoted here, and nobody can be made a super admin here (backend/src/auth/set-role.js).
import React, { useState } from 'react';
import { billingApi } from '../../api';
import { subscribeAllUsers, subscribeColleges } from '../../firebase/firestoreService';
import { reasonError, userRows } from '../adminLogic';
import { Banner, Button, Card, Empty, ErrorNote, Field, Loading, Modal, Page, Pill, useAction, useLive } from '../ui';

const ROLE_LABEL = { student: 'Student', lecturer: 'Lecturer', collegeAdmin: 'Institution admin', superAdmin: 'Super admin' };
const ASSIGNABLE = ['student', 'lecturer', 'collegeAdmin'];

export default function Users({ user }) {
  const users = useLive((cb) => subscribeAllUsers(cb), []);
  const colleges = useLive((cb) => subscribeColleges(cb), []);
  const { busy, run } = useAction();
  const [search, setSearch] = useState('');
  const [changing, setChanging] = useState(null); // { row, role, collegeId, reason }
  const [suspending, setSuspending] = useState(null); // { row, reason }
  const [errors, setErrors] = useState({});

  if (users.loading) return <Loading />;
  const rows = userRows(users.data || [], colleges.data || [], search);

  const saveRole = async () => {
    const e = {};
    if (changing.role === changing.row.role && (changing.role !== 'collegeAdmin' || changing.collegeId === changing.row.collegeId)) e.role = 'Choose a different role.';
    if (changing.role === 'collegeAdmin' && !changing.collegeId) e.collegeId = 'Choose the college.';
    const rErr = reasonError(changing.reason);
    if (rErr) e.reason = rErr;
    setErrors(e);
    if (Object.keys(e).length) return;
    const r = await run(
      () =>
        billingApi.setUserRole(changing.row.uid, changing.role, {
          collegeId: changing.role === 'collegeAdmin' ? changing.collegeId : null,
          reason: changing.reason.trim(),
        }),
      `${changing.row.name} is now a ${ROLE_LABEL[changing.role].toLowerCase()}. They must sign in again.`
    );
    if (r.ok) setChanging(null);
  };

  const saveSuspension = async () => {
    const rErr = reasonError(suspending.reason);
    setErrors({ reason: rErr });
    if (rErr) return;
    const suspended = !suspending.row.suspended;
    const r = await run(
      () => billingApi.setUserSuspended(suspending.row.uid, { suspended, reason: suspending.reason.trim() }),
      suspended ? `${suspending.row.name} is suspended.` : `${suspending.row.name} is active again.`
    );
    if (r.ok) setSuspending(null);
  };

  return (
    <Page title="Users" intro="Every Peerlytics account. Role changes and suspensions are written to the audit log with your reason.">
      <div className="stack" style={{ gap: 18 }}>
        <ErrorNote error={users.error} />
        <Card>
          <div style={{ maxWidth: 340, marginBottom: 8 }}>
            <label className="sr-only" htmlFor="user-search">Search by name or email</label>
            <input id="user-search" className="in" placeholder="Search by name or email" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          {rows.length === 0 ? (
            <Empty title={search ? 'No matching users' : 'No users yet'} />
          ) : (
            <div className="tw">
              <table className="table">
                <thead>
                  <tr><th scope="col">Name</th><th scope="col">Role</th><th scope="col">Institution</th><th scope="col">Status</th><th scope="col"><span className="sr-only">Actions</span></th></tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const locked = r.role === 'superAdmin' || r.uid === user?.uid;
                    return (
                      <tr key={r.uid}>
                        <td><strong>{r.name}</strong><span className="s">{r.email}</span></td>
                        <td>{r.role ? ROLE_LABEL[r.role] || r.role : <span className="s">Not chosen</span>}</td>
                        <td>{r.college}</td>
                        <td>{r.suspended ? <Pill tone="bad">Suspended</Pill> : <Pill tone="ok">Active</Pill>}</td>
                        <td>
                          <div className="acts">
                            <Button
                              size="sm"
                              variant="secondary"
                              disabled={locked || busy}
                              title={locked ? 'Super admins can’t be changed here' : undefined}
                              onClick={() => { setChanging({ row: r, role: ASSIGNABLE.includes(r.role) ? r.role : 'student', collegeId: r.collegeId || '', reason: '' }); setErrors({}); }}
                            >
                              Change role
                            </Button>
                            <Button
                              size="sm"
                              variant={r.suspended ? 'secondary' : 'ghostDanger'}
                              disabled={locked || busy}
                              onClick={() => { setSuspending({ row: r, reason: '' }); setErrors({}); }}
                            >
                              {r.suspended ? 'Reactivate' : 'Suspend'}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {changing && (
        <Modal
          title={`Change ${changing.row.name}'s role`}
          onClose={() => setChanging(null)}
          footer={<><Button variant="secondary" onClick={() => setChanging(null)}>Cancel</Button><Button onClick={saveRole} disabled={busy}>Change role</Button></>}
        >
          <Field label="New role" error={errors.role}>
            <select value={changing.role} onChange={(e) => setChanging((c) => ({ ...c, role: e.target.value }))}>
              {ASSIGNABLE.map((role) => <option key={role} value={role}>{ROLE_LABEL[role]}</option>)}
              <option value="superAdmin" disabled>Super admin (not from this screen)</option>
            </select>
          </Field>
          {changing.role === 'collegeAdmin' && (
            <Field label="College" error={errors.collegeId}>
              <select value={changing.collegeId} onChange={(e) => setChanging((c) => ({ ...c, collegeId: e.target.value }))}>
                <option value="">Choose an institution</option>
                {(colleges.data || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
          )}
          <Field label="Reason (written to the audit log)" error={errors.reason}>
            <textarea value={changing.reason} onChange={(e) => setChanging((c) => ({ ...c, reason: e.target.value }))} />
          </Field>
          <Banner tone="info" title="They are signed out everywhere.">The new role applies the next time they sign in.</Banner>
        </Modal>
      )}

      {suspending && (
        <Modal
          title={suspending.row.suspended ? `Reactivate ${suspending.row.name}?` : `Suspend ${suspending.row.name}?`}
          onClose={() => setSuspending(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setSuspending(null)}>Cancel</Button>
              <Button variant={suspending.row.suspended ? 'primary' : 'danger'} onClick={saveSuspension} disabled={busy}>
                {suspending.row.suspended ? 'Reactivate' : 'Suspend'}
              </Button>
            </>
          }
        >
          <p style={{ margin: 0 }}>
            {suspending.row.suspended ? 'They can sign in again.' : 'They are signed out and can’t sign in until reactivated. Their work is kept.'}
          </p>
          <Field label="Reason (written to the audit log)" error={errors.reason}>
            <textarea value={suspending.reason} onChange={(e) => setSuspending((s) => ({ ...s, reason: e.target.value }))} />
          </Field>
        </Modal>
      )}
    </Page>
  );
}
