// Super admin: every college subscription, with filters, extend 30 days, revoke with a reason and
// a manual grant with a reason.
import React, { useState } from 'react';
import { billingApi } from '../../api';
import { subscribeColleges, subscribePaymentSettings, subscribePlans, subscribeSubscriptions } from '../../firebase/firestoreService';
import { EXTEND_DAYS, toMillis } from '../../utils/billing.js';
import { STATUS_PILL, SUBSCRIPTION_FILTERS, reasonError, subscriptionRows } from '../adminLogic';
import Icon from '../icons';
import { Button, Card, Chips, Empty, ErrorNote, Field, Loading, Modal, Page, Pill, formatDate, useAction, useLive } from '../ui';

const FILTER_LABEL = { all: 'All', active: 'Active', ending: 'Ends soon', grace: 'Grace period', expired: 'Expired', revoked: 'Revoked' };

export default function Subscriptions() {
  const subs = useLive((cb) => subscribeSubscriptions(cb), []);
  const settings = useLive((cb) => subscribePaymentSettings(cb), []);
  const colleges = useLive((cb) => subscribeColleges(cb), []);
  const plans = useLive((cb) => subscribePlans(cb), []);
  const { busy, run } = useAction();
  const [filter, setFilter] = useState('all');
  const [modal, setModal] = useState(null); // { kind: 'extend'|'revoke'|'grant', sub? }
  const [form, setForm] = useState({ reason: '', collegeId: '', planId: '', days: '' });
  const [errors, setErrors] = useState({});

  if (subs.loading) return <Loading />;

  const graceDays = Number(settings.data?.graceDays) || 0;
  const rows = subscriptionRows(subs.data || [], { graceDays, filter });
  const open = (kind, sub = null) => {
    setModal({ kind, sub });
    setForm({ reason: '', collegeId: '', planId: '', days: '' });
    setErrors({});
  };
  const set = (key) => (e) => {
    const value = e.target.value;
    setForm((f) => {
      const next = { ...f, [key]: value };
      if (key === 'planId') next.days = String((plans.data || []).find((p) => p.id === value)?.days || '');
      return next;
    });
    setErrors((er) => ({ ...er, [key]: undefined }));
  };

  const confirm = async () => {
    const e = {};
    const reasonErr = reasonError(form.reason);
    if (reasonErr) e.reason = reasonErr;
    if (modal.kind === 'grant') {
      if (!form.collegeId) e.collegeId = 'Choose a college.';
      if (!form.planId) e.planId = 'Choose a plan.';
      const d = Number(form.days);
      if (!Number.isInteger(d) || d < 1 || d > 1000) e.days = 'Use 1 to 1000 days.';
    }
    setErrors(e);
    if (Object.keys(e).length) return;
    const reason = form.reason.trim();
    const action = {
      extend: () => billingApi.extendSubscription(modal.sub.id, reason),
      revoke: () => billingApi.revokeSubscription(modal.sub.id, reason),
      grant: () => billingApi.grantSubscription({ collegeId: form.collegeId, planId: form.planId, days: Number(form.days), reason }),
    }[modal.kind];
    const done = { extend: `Extended by ${EXTEND_DAYS} days.`, revoke: 'Subscription revoked.', grant: 'Plan granted.' }[modal.kind];
    const r = await run(action, done);
    if (r.ok) setModal(null);
  };

  const title = modal && {
    extend: `Extend ${modal.sub?.collegeName} by ${EXTEND_DAYS} days?`,
    revoke: `Revoke ${modal.sub?.collegeName}'s plan?`,
    grant: 'Grant a plan without payment',
  }[modal.kind];

  return (
    <Page
      title="Subscriptions"
      intro="Every college plan. Extensions, revokes and grants are written to the audit log with your reason."
      actions={<Button onClick={() => open('grant')}><Icon name="plus" size={18} /> Manual grant</Button>}
    >
      <div className="stack" style={{ gap: 18 }}>
        <ErrorNote error={subs.error} />
        <Card>
          <Chips label="Filter by status" value={filter} onChange={setFilter} options={SUBSCRIPTION_FILTERS.map((id) => ({ id, label: FILTER_LABEL[id] }))} />
          {rows.length === 0 ? (
            <Empty title={filter === 'all' ? 'No subscriptions yet' : `No ${FILTER_LABEL[filter].toLowerCase()} subscriptions`}>
              {filter === 'all' ? 'A subscription starts when you approve a payment or grant a plan.' : null}
            </Empty>
          ) : (
            <div className="tw" style={{ marginTop: 12 }}>
              <table className="table">
                <thead>
                  <tr><th scope="col">College</th><th scope="col">Plan</th><th scope="col" className="r">Seats</th><th scope="col">Ends</th><th scope="col">Status</th><th scope="col">Source</th><th scope="col"><span className="sr-only">Actions</span></th></tr>
                </thead>
                <tbody>
                  {rows.map((s) => {
                    const pill = STATUS_PILL[s.state.status];
                    return (
                      <tr key={s.id}>
                        <td><strong>{s.collegeName}</strong></td>
                        <td>{s.planName}</td>
                        <td className="r num">{s.seats}</td>
                        <td>{formatDate(toMillis(s.endsAt))}{s.state.daysLeft != null && <span className="s">{s.state.daysLeft} days left</span>}</td>
                        <td><Pill tone={pill.tone}>{pill.label}</Pill>{s.status === 'revoked' && s.revokedReason && <span className="s">{s.revokedReason}</span>}</td>
                        <td>{s.source === 'grant' ? 'Manual grant' : 'Payment'}</td>
                        <td>
                          <div className="acts">
                            <Button size="sm" variant="secondary" onClick={() => open('extend', s)} disabled={busy || s.status === 'revoked'}>Extend {EXTEND_DAYS} days</Button>
                            <Button size="sm" variant="ghostDanger" onClick={() => open('revoke', s)} disabled={busy || s.status === 'revoked'}>Revoke</Button>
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

      {modal && (
        <Modal
          title={title}
          onClose={() => setModal(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setModal(null)}>Cancel</Button>
              <Button variant={modal.kind === 'revoke' ? 'danger' : 'primary'} onClick={confirm} disabled={busy}>
                {{ extend: 'Extend', revoke: 'Revoke plan', grant: 'Grant plan' }[modal.kind]}
              </Button>
            </>
          }
        >
          {modal.kind === 'revoke' && <p style={{ margin: 0 }}>Lecturers at this college lose their college seats straight away. The college admin sees your reason.</p>}
          {modal.kind === 'extend' && <p style={{ margin: 0 }}>The plan ends {EXTEND_DAYS} days later than it does now.</p>}
          {modal.kind === 'grant' && (
            <>
              <Field label="College" error={errors.collegeId}>
                <select value={form.collegeId} onChange={set('collegeId')}>
                  <option value="">Choose a college</option>
                  {(colleges.data || []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </Field>
              <div className="grid2">
                <Field label="Plan" error={errors.planId}>
                  <select value={form.planId} onChange={set('planId')}>
                    <option value="">Choose a plan</option>
                    {(plans.data || []).map((p) => <option key={p.id} value={p.id}>{p.name}{p.hidden ? ' (hidden)' : ''}</option>)}
                  </select>
                </Field>
                <Field label="Days" error={errors.days}>
                  <input className="in num" inputMode="numeric" value={form.days} onChange={set('days')} />
                </Field>
              </div>
            </>
          )}
          <Field label="Reason (written to the audit log)" error={errors.reason}>
            <textarea value={form.reason} onChange={set('reason')} />
          </Field>
        </Modal>
      )}
    </Page>
  );
}
