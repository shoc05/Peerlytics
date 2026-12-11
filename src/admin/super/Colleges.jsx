// Super admin: colleges, universities and schools, and the admins who run them.
import React, { useState } from 'react';
import { billingApi } from '../../api';
import { subscribeAllUsers, subscribeColleges, subscribeSubscriptions } from '../../firebase/firestoreService';
import { INSTITUTION_TYPES, emailMatchesDomain, normalizeDomain, subscriptionState } from '../../utils/billing.js';
import { STATUS_PILL, collegeFormErrors, reasonError } from '../adminLogic';
import Icon from '../icons';
import { Button, Card, Empty, ErrorNote, Field, Loading, Modal, Page, Pill, useAction, useLive } from '../ui';

const typeLabel = (type) => ({ college: 'College', university: 'University', school: 'School' })[type] || 'College';

export default function Colleges() {
  const colleges = useLive((cb) => subscribeColleges(cb), []);
  const users = useLive((cb) => subscribeAllUsers(cb), []);
  const subs = useLive((cb) => subscribeSubscriptions(cb), []);
  const { busy, run } = useAction();
  const [adding, setAdding] = useState(null);
  const [appointing, setAppointing] = useState(null); // { college, email, reason }
  const [errors, setErrors] = useState({});

  if (colleges.loading) return <Loading />;

  const names = new Map((users.data || []).map((u) => [u.id, u.name || u.email]));
  const subOf = new Map((subs.data || []).map((s) => [s.id, s]));
  const rows = [...(colleges.data || [])].sort((a, b) => a.name.localeCompare(b.name));

  const add = async () => {
    const e = collegeFormErrors(adding);
    setErrors(e);
    if (Object.keys(e).length) return;
    const r = await run(() => billingApi.addCollege({ name: adding.name.trim(), type: adding.type, emailDomain: normalizeDomain(adding.emailDomain) }), `${adding.name.trim()} added.`);
    if (r.ok) setAdding(null);
  };

  const appoint = async () => {
    const e = {};
    const email = appointing.email.trim().toLowerCase();
    if (!email.includes('@')) e.email = 'Enter their email address.';
    else if (appointing.college.emailDomain && !emailMatchesDomain(email, appointing.college.emailDomain)) e.email = `Use an address ending in @${appointing.college.emailDomain}.`;
    const rErr = reasonError(appointing.reason);
    if (rErr) e.reason = rErr;
    setErrors(e);
    if (Object.keys(e).length) return;
    const r = await run(
      () => billingApi.appointCollegeAdmin(appointing.college.id, { email, reason: appointing.reason.trim() }),
      `${email} is now an admin. They must sign in again.`
    );
    if (r.ok) setAppointing(null);
  };

  return (
    <Page
      title="Institutions"
      intro="Colleges, universities and schools. Each one's admin invites its lecturers or teachers by email address."
      actions={<Button onClick={() => { setAdding({ name: '', type: 'college', emailDomain: '' }); setErrors({}); }}><Icon name="plus" size={18} /> Add institution</Button>}
    >
      <div className="stack" style={{ gap: 18 }}>
        <ErrorNote error={colleges.error} />
        <Card>
          {rows.length === 0 ? (
            <Empty title="No institutions yet">Add one, then appoint its admin.</Empty>
          ) : (
            <div className="tw">
              <table className="table">
                <thead>
                  <tr><th scope="col">Name</th><th scope="col">Type</th><th scope="col">Email domain</th><th scope="col">Admins</th><th scope="col">Plan</th><th scope="col"><span className="sr-only">Actions</span></th></tr>
                </thead>
                <tbody>
                  {rows.map((c) => {
                    const state = subscriptionState(subOf.get(c.id) || null);
                    const pill = STATUS_PILL[state.status];
                    const admins = (c.adminUids || []).map((uid) => names.get(uid) || uid);
                    return (
                      <tr key={c.id}>
                        <td><strong>{c.name}</strong></td>
                        <td>{typeLabel(c.type)}</td>
                        <td className="mono">{c.emailDomain ? `@${c.emailDomain}` : <span className="s">None</span>}</td>
                        <td>{admins.length ? admins.join(', ') : <span className="s">None yet</span>}</td>
                        <td><Pill tone={pill.tone}>{pill.label}</Pill></td>
                        <td>
                          <div className="acts">
                            <Button size="sm" variant="secondary" onClick={() => { setAppointing({ college: c, email: '', reason: '' }); setErrors({}); }}>Appoint admin</Button>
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

      {adding && (
        <Modal
          title="Add an institution"
          onClose={() => setAdding(null)}
          footer={<><Button variant="secondary" onClick={() => setAdding(null)}>Cancel</Button><Button onClick={add} disabled={busy}>Add institution</Button></>}
        >
          <Field label="Type">
            <select value={adding.type} onChange={(e) => setAdding((a) => ({ ...a, type: e.target.value }))}>
              {INSTITUTION_TYPES.map((type) => <option key={type} value={type}>{typeLabel(type)}</option>)}
            </select>
          </Field>
          <Field label="Name" error={errors.name}>
            <input value={adding.name} onChange={(e) => setAdding((a) => ({ ...a, name: e.target.value }))} />
          </Field>
          <Field label="Email domain (optional)" hint="For example college.edu.bt. Leave it empty if it has no domain of its own." error={errors.emailDomain}>
            <input className="in mono" value={adding.emailDomain} onChange={(e) => setAdding((a) => ({ ...a, emailDomain: e.target.value }))} />
          </Field>
        </Modal>
      )}

      {appointing && (
        <Modal
          title={`Appoint an admin for ${appointing.college.name}`}
          onClose={() => setAppointing(null)}
          footer={<><Button variant="secondary" onClick={() => setAppointing(null)}>Cancel</Button><Button onClick={appoint} disabled={busy}>Appoint</Button></>}
        >
          <p style={{ margin: 0 }}>The person must already have a Peerlytics account. The admin manages seats and payments but never sees student documents or grades.</p>
          <Field label="Their email address" hint={appointing.college.emailDomain ? `Must end in @${appointing.college.emailDomain}.` : undefined} error={errors.email}>
            <input type="email" value={appointing.email} onChange={(e) => setAppointing((a) => ({ ...a, email: e.target.value }))} />
          </Field>
          <Field label="Reason (written to the audit log)" error={errors.reason}>
            <textarea value={appointing.reason} onChange={(e) => setAppointing((a) => ({ ...a, reason: e.target.value }))} />
          </Field>
        </Modal>
      )}
    </Page>
  );
}
