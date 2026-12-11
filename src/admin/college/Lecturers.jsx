// College admin: invite lecturers by college email domain and give or take back college seats.
import React, { useState } from 'react';
import { collegeApi } from '../../api';
import { emailMatchesDomain } from '../../utils/billing.js';
import { Banner, Button, Card, Empty, ErrorNote, Field, Loading, Meter, Modal, Page, Pill, formatDate, useAction, useApi } from '../ui';
import { useCollegePlan } from './useCollegePlan';

export default function Lecturers({ user }) {
  const plan = useCollegePlan(user?.collegeId);
  const list = useApi(() => collegeApi.getCollegeLecturers(), []);
  const { busy, run } = useAction();
  const [inviting, setInviting] = useState(false);
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [removing, setRemoving] = useState(null);

  if (plan.loading || list.loading) return <Loading />;

  const domain = plan.college?.emailDomain || '';
  const seats = plan.subscription?.seats || 0;
  const seatsUsed = list.data?.seatsUsed || 0;
  const lecturers = list.data?.lecturers || [];
  const invites = list.data?.invites || [];
  const covered = ['active', 'ending', 'grace'].includes(plan.state.status);
  const full = seatsUsed >= seats;

  const sendInvite = async () => {
    const value = email.trim().toLowerCase();
    if (!emailMatchesDomain(value, domain)) {
      setEmailError(`Use an address ending in @${domain}.`);
      return;
    }
    const r = await run(() => collegeApi.inviteLecturer(value), `Invitation sent to ${value}.`);
    if (r.ok) {
      setInviting(false);
      setEmail('');
      list.reload();
    }
  };

  const assign = async (l) => {
    const r = await run(() => collegeApi.assignSeat(l.uid), `${l.name} has a college seat.`);
    if (r.ok) list.reload();
  };

  const remove = async () => {
    const r = await run(() => collegeApi.removeSeat(removing.uid), `Seat taken back from ${removing.name}.`);
    if (r.ok) {
      setRemoving(null);
      list.reload();
    }
  };

  return (
    <Page
      title="Lecturers"
      intro={domain ? `Lecturers with an @${domain} address. A seat lets a lecturer use the college plan.` : 'Lecturers at your college.'}
      actions={<Button onClick={() => { setInviting(true); setEmailError(''); }} disabled={!domain}>Invite lecturer</Button>}
    >
      <div className="stack" style={{ gap: 18 }}>
        <ErrorNote error={plan.error || list.error} />
        {!covered && (
          <Banner tone="warn" title="Your college has no active plan.">Seats can be given once a plan is active.</Banner>
        )}
        <Card>
          <div className="mrow"><span>Seats in use</span><span className="num">{seatsUsed} of {seats}</span></div>
          <Meter value={seatsUsed} max={seats} label="Seats in use" />
        </Card>

        <Card title="Lecturers">
          {lecturers.length === 0 ? (
            <Empty title="No lecturers yet">Invite lecturers with their college email address.</Empty>
          ) : (
            <div className="tw">
              <table className="table">
                <thead>
                  <tr><th scope="col">Name</th><th scope="col">Email</th><th scope="col">Courses</th><th scope="col">Seat</th><th scope="col"><span className="sr-only">Actions</span></th></tr>
                </thead>
                <tbody>
                  {lecturers.map((l) => (
                    <tr key={l.uid}>
                      <td><strong>{l.name}</strong></td>
                      <td>{l.email}</td>
                      <td className="num">{l.courses}</td>
                      <td>{l.hasSeat ? <Pill tone="ok">Has seat</Pill> : <Pill tone="mute">No seat</Pill>}</td>
                      <td>
                        <div className="acts">
                          {l.hasSeat ? (
                            <Button size="sm" variant="ghostDanger" onClick={() => setRemoving(l)} disabled={busy}>Remove seat</Button>
                          ) : (
                            <Button size="sm" onClick={() => assign(l)} disabled={busy || !covered || full} title={full ? 'All seats are in use' : undefined}>
                              Assign seat
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        <Card title="Invitations not yet accepted">
          {invites.length === 0 ? (
            <Empty title="No open invitations" />
          ) : (
            <div className="tw">
              <table className="table">
                <thead><tr><th scope="col">Email</th><th scope="col">Invited</th><th scope="col">Email sent</th></tr></thead>
                <tbody>
                  {invites.map((i) => (
                    <tr key={i.email}>
                      <td>{i.email}</td>
                      <td>{formatDate(i.invitedAt)}</td>
                      <td>{i.emailed ? <Pill tone="ok">Sent</Pill> : <Pill tone="warn">Not sent</Pill>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      </div>

      {inviting && (
        <Modal
          title="Invite a lecturer"
          onClose={() => setInviting(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setInviting(false)}>Cancel</Button>
              <Button onClick={sendInvite} disabled={busy}>Send invitation</Button>
            </>
          }
        >
          <Field label="College email address" hint={`Must end in @${domain}.`} error={emailError}>
            <input type="email" autoComplete="off" value={email} onChange={(e) => { setEmail(e.target.value); setEmailError(''); }} onKeyDown={(e) => e.key === 'Enter' && sendInvite()} />
          </Field>
        </Modal>
      )}

      {removing && (
        <Modal
          title={`Remove ${removing.name}'s seat?`}
          onClose={() => setRemoving(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setRemoving(null)}>Cancel</Button>
              <Button variant="danger" onClick={remove} disabled={busy}>Remove seat</Button>
            </>
          }
        >
          <p>The seat becomes free for another lecturer. Their courses and students are not changed.</p>
        </Modal>
      )}
    </Page>
  );
}
