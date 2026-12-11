// College admin: AI checks per lecturer for a month, against the plan's monthly limit.
import React, { useState } from 'react';
import { collegeApi } from '../../api';
import { WORDS_PER_CHECK, monthKey } from '../../utils/billing.js';
import { Card, Empty, ErrorNote, Field, Kpi, Loading, Meter, Page, useApi } from '../ui';

const monthName = (key) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
};

function lastMonths(count) {
  const d = new Date();
  return Array.from({ length: count }, (_, i) => monthKey(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1)));
}

export default function Usage() {
  const months = lastMonths(12);
  const [month, setMonth] = useState(months[0]);
  const usage = useApi(() => collegeApi.getCollegeUsage(month), [month]);
  const u = usage.data;
  const top = Math.max(1, ...(u?.byLecturer || []).map((l) => l.count));
  const share = u?.limit ? Math.round((u.checks / u.limit) * 100) : null;

  return (
    <Page
      title="Usage"
      intro={`AI checks used in ${monthName(month)}. One check covers up to ${WORDS_PER_CHECK.toLocaleString('en-IN')} words. When they run out, students can still submit and lecturers grade by hand.`}
      actions={
        <div style={{ minWidth: 200 }}>
          <Field label="Month">
            <select className="in compact" value={month} onChange={(e) => setMonth(e.target.value)}>
              {months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
            </select>
          </Field>
        </div>
      }
    >
      {usage.loading ? (
        <Loading />
      ) : (
        <div className="stack" style={{ gap: 18 }}>
          <ErrorNote error={usage.error} />
          <div className="grid3">
            <Kpi label="AI checks" value={(u?.checks ?? 0).toLocaleString('en-IN')} detail={share != null ? `${share}% of limit` : 'None in your plan'} />
            <Kpi label="Work checked by AI" value={(u?.checked ?? 0).toLocaleString('en-IN')} />
            <Kpi label="Work handed in without a check" value={(u?.unchecked ?? 0).toLocaleString('en-IN')} />
          </div>
          {u?.limit > 0 && (
            <Card>
              <div className="mrow"><span>Monthly limit</span><span className="num">{u.checks} of {u.limit}</span></div>
              <Meter value={u.checks} max={u.limit} label="AI checks this month" />
            </Card>
          )}
          <Card title="By lecturer">
            {!u?.byLecturer?.length ? (
              <Empty title="No AI checks this month" />
            ) : (
              <div className="bars">
                {u.byLecturer.map((l) => (
                  <div className="hb" key={l.uid}>
                    <span>{l.name}</span>
                    <Meter value={l.count} max={top} warnAt={2} label={`${l.name}: ${l.count} AI checks`} />
                    <span className="num" style={{ textAlign: 'right' }}>{l.count}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </Page>
  );
}
