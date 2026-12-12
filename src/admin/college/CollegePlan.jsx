// College admin: the current plan (period, price, seats) and payment history.
import React from 'react';
import { STATUS_PILL } from '../adminLogic';
import { formatNu, toMillis } from '../../utils/billing.js';
import { Banner, Button, Card, Empty, ErrorNote, Loading, Meter, Page, Pill, formatDate } from '../ui';
import { useCollegePlan } from './useCollegePlan';

const PAYMENT_PILL = { pending: ['info', 'Being checked'], approved: ['ok', 'Approved'], rejected: ['bad', 'Rejected'] };

export default function CollegePlan({ go, user }) {
  const plan = useCollegePlan(user?.collegeId);
  if (plan.loading) return <Loading />;

  const sub = plan.subscription;
  const pill = STATUS_PILL[plan.state.status];
  const { seatsUsed } = plan;

  return (
    <Page
      title="Your plan"
      intro="Your institution's plan, its seats and every payment you have sent."
      actions={
        <Button onClick={() => go('ca-renew')} disabled={Boolean(plan.pendingPayment)}>
          {sub ? 'Renew plan' : 'Choose a plan'}
        </Button>
      }
    >
      <div className="stack" style={{ gap: 18 }}>
        <ErrorNote error={plan.error} />
        {plan.pendingPayment && (
          <Banner tone="info" title="A payment is being checked.">
            Journal {plan.pendingPayment.journalNo} · {formatNu(plan.pendingPayment.amount)}. {plan.settings?.verificationMessage || ''}
          </Banner>
        )}
        {plan.state.status === 'grace' && (
          <Banner tone="bad" title="The plan has ended.">You are in the grace period. Renew now so lecturers keep their seats.</Banner>
        )}

        <Card title="Current plan" actions={<Pill tone={pill.tone}>{pill.label}</Pill>}>
          {sub ? (
            <div className="grid2">
              <dl className="kv">
                <dt>Plan</dt><dd>{sub.planName}</dd>
                <dt>Period</dt><dd>{formatDate(toMillis(sub.startsAt))} – {formatDate(toMillis(sub.endsAt))}</dd>
                <dt>Days left</dt><dd className="num">{plan.state.daysLeft ?? '—'}</dd>
                <dt>Students</dt><dd className="num">Up to {Number(sub.students || 0).toLocaleString('en-IN')} a year</dd>
                <dt>AI checks</dt><dd className="num">{Number(sub.aiPerMonth || 0).toLocaleString('en-IN')} a month</dd>
                {sub.status === 'revoked' && (<><dt>Revoked</dt><dd>{sub.revokedReason || '—'}</dd></>)}
              </dl>
              <div className="stack">
                <div className="mrow"><span>Seats</span><span className="num">{seatsUsed} of {sub.seats}</span></div>
                <Meter value={seatsUsed} max={sub.seats} label="Seats in use" />
                <Button variant="secondary" size="sm" onClick={() => go('ca-lecturers')}>Manage seats</Button>
              </div>
            </div>
          ) : (
            <Empty title="No plan yet">Choose a plan and pay with your bank's app. A Peerlytics admin checks the payment and starts the plan.</Empty>
          )}
        </Card>

        <Card title="Payment history">
          {plan.payments.length === 0 ? (
            <Empty title="No payments yet" />
          ) : (
            <div className="tw">
              <table className="table">
                <thead>
                  <tr><th scope="col">Sent</th><th scope="col">Plan</th><th scope="col">Amount</th><th scope="col">Journal no.</th><th scope="col">Reference</th><th scope="col">Status</th></tr>
                </thead>
                <tbody>
                  {plan.payments.map((p) => {
                    const [tone, label] = PAYMENT_PILL[p.status] || ['mute', p.status];
                    return (
                      <tr key={p.id}>
                        <td>{formatDate(toMillis(p.submittedAt))}</td>
                        <td>{p.plan?.name}</td>
                        <td className="num">{formatNu(p.amount)}</td>
                        <td className="num">{p.journalNo}</td>
                        <td className="num">{p.reference}</td>
                        <td>
                          <Pill tone={tone}>{label}</Pill>
                          {p.status === 'rejected' && p.reason && <div className="hint">{p.reason}</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        {plan.settings?.refundPolicy && (
          <p className="hint" style={{ margin: 0 }}>Refunds: {plan.settings.refundPolicy}</p>
        )}
      </div>
    </Page>
  );
}
