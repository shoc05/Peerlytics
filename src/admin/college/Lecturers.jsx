// College admin: invite lecturers by exact email address, and give or take back seats.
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
  const [leaving, setLeaving] = useState(null); // the lecturer being taken off the college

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
    if (!value.includes('@') || (domain && !emailMatchesDomain(value, domain))) {
      setEmailError(domain ? `Use an address ending in @${domain}.` : 'Enter an email address.');
      return;
    }
    const r = await run(() => collegeApi.inviteLecturer(value), `${value} is invited.`);
    if (r.ok) {
      setInviting(false);
      setEmail('');
      list.reload();
    }
  };

  const withdraw = async (address) => {
    const r = await run(() => collegeApi.withdrawInvite(address), `Invitation to ${address} withdrawn.`);
    if (r.ok) list.reload();
  };

  const removeLecturer = async () => {
    const r = await run(() => collegeApi.removeLecturer(leaving.uid), `${leaving.name} is no longer a lecturer here.`);
    if (r.ok) {
      setLeaving(null);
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
      intro="Only people you invite become lecturers. A seat lets a lecturer use your plan."
      actions={<Button onClick={() => { setInviting(true); setEmailError(''); }}>Invite lecturer</Button>}
    >
      <div className="stack" style={{ gap: 18 }}>
        <ErrorNote error={plan.error || list.error} />
        {!covered && (
          <Banner tone="warn" title="You have no active plan.">Seats can be given once a plan is active.</Banner>
        )}
        <Card>
          <div className="mrow"><span>Seats in use</span><span className="num">{seatsUsed} of {seats}</span></div>
          <Meter value={seatsUsed} max={seats} label="Seats in use" />
        </Card>

        <Card title="Lecturers">
          {lecturers.length === 0 ? (
            <Empty title="No lecturers yet">Invite lecturers with their official email address.</Empty>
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
                          <Button size="sm" variant="ghostDanger" onClick={() => setLeaving(l)} disabled={busy}>Remove</Button>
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
                <thead><tr><th scope="col">Email</th><th scope="col">Invited</th><th scope="col">Email sent</th><th scope="col"><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>
                  {invites.map((i) => (
                    <tr key={i.email}>
                      <td>{i.email}</td>
                      <td>{formatDate(i.invitedAt)}</td>
                      <td>{i.emailed ? <Pill tone="ok">Sent</Pill> : <Pill tone="warn">Not sent</Pill>}</td>
                      <td><div className="acts"><Button size="sm" variant="ghostDanger" onClick={() => withdraw(i.email)} disabled={busy}>Withdraw</Button></div></td>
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
          <p style={{ margin: '0 0 12px' }}>They become a lecturer when they sign up or sign in with this exact address.</p>
          <Field label="Official email address" hint={domain ? `Must end in @${domain}.` : undefined} error={emailError}>
            <input type="email" autoComplete="off" value={email} onChange={(e) => { setEmail(e.target.value); setEmailError(''); }} onKeyDown={(e) => e.key === 'Enter' && sendInvite()} />
          </Field>
        </Modal>
      )}

      {leaving && (
        <Modal
          title={`Remove ${leaving.name} as a lecturer?`}
          onClose={() => setLeaving(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setLeaving(null)}>Cancel</Button>
              <Button variant="danger" onClick={removeLecturer} disabled={busy}>Remove lecturer</Button>
            </>
          }
        >
          <p>They lose their seat and go back to a free account. They must sign in again. Nothing they or their students made is deleted.</p>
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
