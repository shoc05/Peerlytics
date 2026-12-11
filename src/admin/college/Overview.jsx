// College admin home: seats, lecturers, courses, AI analyses this month and what needs attention.
import React from 'react';
import { collegeApi } from '../../api';
import { needsAttention, STATUS_PILL } from '../adminLogic';
import { Banner, Button, Card, Empty, ErrorNote, Kpi, Loading, Meter, Page, Pill, formatDate, useApi } from '../ui';
import { toMillis } from '../../utils/billing.js';
import { useCollegePlan } from './useCollegePlan';

export default function Overview({ go, user }) {
  const plan = useCollegePlan(user?.collegeId);
  const overview = useApi(() => collegeApi.getCollegeOverview(), []);

  if (!user?.collegeId) {
    return (
      <Page title="Overview">
        <Banner tone="warn" title="Your account is not linked to a college.">Ask a Peerlytics super admin to appoint you again.</Banner>
      </Page>
    );
  }
  if (plan.loading || overview.loading) return <Loading />;

  const o = overview.data;
  const seats = plan.subscription?.seats || 0;
  const seatsUsed = o?.seatsUsed || 0;
  const items = needsAttention({
    state: plan.state,
    withoutSeat: o?.withoutSeat || [],
    pendingPayment: plan.pendingPayment,
    seatsFree: Math.max(0, seats - seatsUsed),
  });
  const pill = STATUS_PILL[plan.state.status];

  return (
    <Page
      title={plan.college?.name || 'Your college'}
      intro="Seats, lecturers and AI analyses for your college. You never see student documents or grades."
      actions={<Pill tone={pill.tone}>{pill.label}</Pill>}
    >
      <div className="stack" style={{ gap: 18 }}>
        <ErrorNote error={plan.error || overview.error} />
        <div className="grid4">
          <Kpi label="Seats in use" value={seats ? `${seatsUsed} / ${seats}` : seatsUsed} detail={seats ? `${Math.max(0, seats - seatsUsed)} free` : 'No plan yet'} />
          <Kpi label="Lecturers" value={o?.lecturers ?? 0} detail={o?.withoutSeat?.length ? `${o.withoutSeat.length} without a seat` : 'All have seats'} />
          <Kpi label="Courses" value={o?.courses ?? 0} detail={`${o?.students ?? 0} students`} />
          <Kpi label="AI analyses this month" value={o?.analyses ?? 0} detail={o?.limit ? `of ${o.limit.toLocaleString('en-IN')}` : 'No monthly limit set'} />
        </div>

        <div className="grid2">
          <Card title="Needs attention">
            {items.length === 0 ? (
              <Empty title="All clear">Nothing needs your attention right now.</Empty>
            ) : (
              <div className="stack">
                {items.map((item) => (
                  <Banner
                    key={item.title}
                    tone={item.tone}
                    title={item.title}
                    action={item.action && <Button size="sm" variant="secondary" onClick={() => go(item.go)}>{item.action}</Button>}
                  >
                    {item.text}
                  </Banner>
                ))}
              </div>
            )}
          </Card>

          <Card title="College plan" actions={<Button size="sm" variant="secondary" onClick={() => go('ca-plan')}>Open</Button>}>
            {plan.subscription ? (
              <div className="stack">
                <div className="mrow">
                  <span>{plan.subscription.planName}</span>
                  <span className="num">Ends {formatDate(toMillis(plan.subscription.endsAt))}</span>
                </div>
                <div className="mrow"><span>Seats</span><span className="num">{seatsUsed} of {seats}</span></div>
                <Meter value={seatsUsed} max={seats} label="Seats in use" />
                {o?.limit > 0 && (
                  <>
                    <div className="mrow"><span>AI analyses</span><span className="num">{o.analyses} of {o.limit}</span></div>
                    <Meter value={o.analyses} max={o.limit} label="AI analyses this month" />
                  </>
                )}
              </div>
            ) : (
              <Empty title="No plan yet">
                <p>Choose a plan to give your lecturers seats.</p>
                <Button onClick={() => go('ca-renew')}>Choose a plan</Button>
              </Empty>
            )}
          </Card>
        </div>
      </div>
    </Page>
  );
}
