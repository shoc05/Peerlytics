// Super admin: revenue by month (approved payments), active subscriptions, the pending total and a
// CSV export of every payment.
import React, { useState } from 'react';
import { getAllPayments, getPaymentTotals, subscribePaymentSettings, subscribeSubscriptions } from '../../firebase/firestoreService';
import { formatNu, toCsv } from '../../utils/billing.js';
import { PAYMENT_CSV_COLUMNS, paymentCsvRows, reportStats } from '../adminLogic';
import Icon from '../icons';
import { Button, Card, Empty, ErrorNote, Kpi, Loading, Page, useApi, useLive } from '../ui';

// A byte order mark so Excel reads the CSV as UTF-8.
const BOM = String.fromCharCode(0xfeff);

const monthLabel = (key) => {
  const [y, m] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
};

function RevenueChart({ months }) {
  const W = 640;
  const H = 240;
  const pad = { l: 16, r: 16, t: 24, b: 28 };
  const top = Math.max(1, ...months.map((m) => m.total));
  const slot = (W - pad.l - pad.r) / months.length;
  const barW = Math.min(56, slot * 0.6);
  const plotH = H - pad.t - pad.b;
  return (
    <figure className="chart" style={{ margin: 0 }}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Revenue by month: ${months.map((m) => `${monthLabel(m.month)} ${formatNu(m.total)}`).join(', ')}`}>
        <line x1={pad.l} x2={W - pad.r} y1={H - pad.b} y2={H - pad.b} stroke="var(--line)" />
        {months.map((m, i) => {
          const h = (m.total / top) * plotH;
          const x = pad.l + i * slot + (slot - barW) / 2;
          const y = H - pad.b - h;
          return (
            <g key={m.month}>
              <rect x={x} y={y} width={barW} height={Math.max(h, m.total ? 2 : 0)} rx="6" fill="var(--accent)" />
              {m.total > 0 && <text x={x + barW / 2} y={y - 6} textAnchor="middle">{Number(m.total).toLocaleString('en-IN')}</text>}
              <text x={x + barW / 2} y={H - 8} textAnchor="middle">{monthLabel(m.month)}</text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

export default function Reports() {
  const totals = useApi(() => getPaymentTotals(), []);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(null);
  const subscriptions = useLive((cb) => subscribeSubscriptions(cb), []);
  const settings = useLive((cb) => subscribePaymentSettings(cb), []);
  if (totals.loading || subscriptions.loading || settings.loading) return <Loading />;
  // Zeros would look like real numbers, so show only the error.
  if (!totals.data) return <Page title="Reports"><ErrorNote error={totals.error} /></Page>;
  const error = subscriptions.error || exportError;
  const s = reportStats({ totals: totals.data, subs: subscriptions.data || [], graceDays: Number(settings.data?.graceDays) || 0 });

  const exportCsv = async () => {
    setExporting(true);
    setExportError(null);
    let csv;
    try {
      csv = toCsv(paymentCsvRows(await getAllPayments()), PAYMENT_CSV_COLUMNS);
    } catch (err) {
      setExportError(err);
      return;
    } finally {
      setExporting(false);
    }
    const url = URL.createObjectURL(new Blob([BOM, csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `peerlytics-payments-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <Page
      title="Reports"
      intro="Revenue counts approved payments in the month they were approved."
      actions={<Button variant="secondary" onClick={exportCsv} disabled={exporting}><Icon name="download" size={18} /> Export CSV</Button>}
    >
      <div className="stack" style={{ gap: 18 }}>
        <ErrorNote error={error} />
        <div className="grid4">
          <Kpi label="Revenue this month" value={formatNu(s.revenueThisMonth)} />
          <Kpi label="Active subscriptions" value={s.active} detail={s.endingSoon ? `${s.endingSoon} end within 7 days` : 'None end this week'} />
          <Kpi label="Payments waiting" value={s.pendingCount} />
          <Kpi label="Waiting total" value={formatNu(s.pendingTotal)} />
        </div>
        <Card title="Revenue by month">
          {s.months.every((m) => m.total === 0) ? <Empty title="No approved payments in the last 6 months" /> : <RevenueChart months={s.months} />}
        </Card>
      </div>
    </Page>
  );
}
