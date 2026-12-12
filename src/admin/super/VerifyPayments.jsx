// Super admin: check each payment against the mBoB statement, then approve (with a preview of
// the new period) or reject (with a required reason). Oldest pending first.
import React, { useMemo, useState } from 'react';
import { billingApi } from '../../api';
import { subscribePayments, subscribeSubscriptions } from '../../firebase/firestoreService';
import { REJECT_REASONS, formatNu, nextPeriod, toMillis } from '../../utils/billing.js';
import { PAYMENT_TABS, paymentCounts, paymentRows, reasonError } from '../adminLogic';
import StoredImage from '../StoredImage';
import { Banner, Button, Card, Chips, Empty, ErrorNote, Field, Loading, Modal, Page, Pill, Tabs, formatDate, formatDateTime, useAction, useLive } from '../ui';

const TAB_LABEL = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected' };

export default function VerifyPayments() {
  const payments = useLive((cb) => subscribePayments(cb), []);
  const subs = useLive((cb) => subscribeSubscriptions(cb), []);
  const { busy, run } = useAction();
  const [tab, setTab] = useState('pending');
  const [search, setSearch] = useState('');
  const [approving, setApproving] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [reason, setReason] = useState('');
  const [reasonErr, setReasonErr] = useState('');

  const list = useMemo(() => payments.data || [], [payments.data]);
  const counts = paymentCounts(list);
  const rows = useMemo(() => paymentRows(list, tab, search), [list, tab, search]);
  const subOf = (collegeId) => (subs.data || []).find((s) => s.id === collegeId) || null;

  if (payments.loading) return <Loading />;

  const isCheck = approving?.kind === 'check'; // one AI check of one document, not a plan

  const approve = async () => {
    const r = await run(() => billingApi.approvePayment(approving.id), isCheck ? `Approved. "${approving.fileName || approving.groupName}" can be checked once.` : `Approved. ${approving.collegeName}'s plan is updated.`);
    if (r.ok) setApproving(null);
  };

  const reject = async () => {
    const err = reasonError(reason);
    setReasonErr(err);
    if (err) return;
    const r = await run(() => billingApi.rejectPayment(rejecting.id, reason.trim()), 'Payment rejected. The payer can see the reason.');
    if (r.ok) setRejecting(null);
  };

  const preview = approving && !isCheck && nextPeriod({ current: subOf(approving.collegeId), days: approving.plan?.days || 0 });

  return (
    <Page title="Verify payments" intro="Check each journal number against your mBoB statement, then approve or reject. Oldest first.">
      <div className="stack" style={{ gap: 18 }}>
        <ErrorNote error={payments.error} />
        <Card>
          <div className="row between" style={{ gap: 16 }}>
            <Tabs label="Payment status" value={tab} onChange={setTab} tabs={PAYMENT_TABS.map((id) => ({ id, label: TAB_LABEL[id], count: counts[id] }))} />
            <div style={{ maxWidth: 300, flex: 1, minWidth: 200 }}>
              <label className="sr-only" htmlFor="pay-search">Search journal no. or reference</label>
              <input id="pay-search" className="in" placeholder="Search journal no. or reference" value={search} onChange={(e) => setSearch(e.target.value)} />
            </div>
          </div>
          {rows.length === 0 ? (
            <Empty title={search ? 'No matching payments' : `No ${TAB_LABEL[tab].toLowerCase()} payments`}>
              {tab === 'pending' && !search ? 'New payments for plans and single AI checks appear here.' : null}
            </Empty>
          ) : (
            <div className="tw" style={{ marginTop: 8 }}>
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Sent</th><th scope="col">Institution or workspace</th><th scope="col">Plan</th><th scope="col" className="r">Amount</th>
                    <th scope="col">Journal no.</th><th scope="col">Reference</th><th scope="col">{tab === 'pending' ? 'Paid on' : 'Checked'}</th>
                    <th scope="col"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((p) => (
                    <tr key={p.id}>
                      <td>{formatDateTime(toMillis(p.submittedAt))}</td>
                      <td>{p.collegeName}<span className="s">{p.payerName || p.payerEmail}</span></td>
                      <td>{p.plan?.name}</td>
                      <td className="r num">{formatNu(p.amount)}</td>
                      <td className="mono">{p.journalNo}</td>
                      <td className="mono">{p.reference}</td>
                      <td>
                        {tab === 'pending' ? (
                          <>{p.paidOn}<span className="s">{p.method}</span></>
                        ) : (
                          <>
                            {formatDate(toMillis(p.reviewedAt))}<span className="s">{p.reviewerName}</span>
                            {p.status === 'rejected' && p.reason && <span className="s">{p.reason}</span>}
                          </>
                        )}
                      </td>
                      <td>
                        <div className="acts">
                          <Button size="sm" variant="secondary" onClick={() => setViewing(p)} disabled={!p.screenshotPath} title={p.screenshotPath ? undefined : 'No screenshot sent'}>
                            Screenshot
                          </Button>
                          {p.status === 'pending' && (
                            <>
                              <Button size="sm" onClick={() => setApproving(p)} disabled={busy}>Approve</Button>
                              <Button size="sm" variant="ghostDanger" onClick={() => { setRejecting(p); setReason(''); setReasonErr(''); }} disabled={busy}>Reject</Button>
                            </>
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
      </div>

      {approving && (
        <Modal
          title="Approve this payment?"
          onClose={() => setApproving(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setApproving(null)}>Cancel</Button>
              <Button onClick={approve} disabled={busy}>{isCheck ? 'Approve the AI check' : 'Approve and start plan'}</Button>
            </>
          }
        >
          <div className="shot">
            <span className="big num">{formatNu(approving.amount)}</span>
            <span>Journal <span className="mono">{approving.journalNo}</span> · reference <span className="mono">{approving.reference}</span></span>
            <span>{approving.method} · paid {approving.paidOn}</span>
          </div>
          {isCheck ? (
            <dl className="kv">
              <dt>Workspace</dt><dd>{approving.groupName}</dd>
              <dt>Payer</dt><dd>{approving.payerName || approving.payerEmail}</dd>
              <dt>Gives</dt><dd>One writing and AI check of "{approving.fileName || 'the document'}" (no submission)</dd>
            </dl>
          ) : (
            <dl className="kv">
              <dt>Institution</dt><dd>{approving.collegeName}</dd>
              <dt>Plan</dt><dd>{approving.plan?.name} · {approving.plan?.seats} seats · {approving.plan?.days} days</dd>
              <dt>New period</dt><dd className="num">{formatDate(preview.startsAt)} – {formatDate(preview.endsAt)}</dd>
            </dl>
          )}
          {preview?.extendsCurrent && <Banner tone="info" title="Added to the end of the current plan.">They still have days left, so the new period starts when the current one ends.</Banner>}
        </Modal>
      )}

      {rejecting && (
        <Modal
          title="Reject this payment?"
          onClose={() => setRejecting(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setRejecting(null)}>Cancel</Button>
              <Button variant="danger" onClick={reject} disabled={busy}>Reject payment</Button>
            </>
          }
        >
          <p style={{ margin: 0 }}>{rejecting.collegeName} · journal <span className="mono">{rejecting.journalNo}</span> · {formatNu(rejecting.amount)}</p>
          <Chips label="Common reasons" value={REJECT_REASONS.includes(reason) ? reason : null} onChange={(r) => { setReason(r); setReasonErr(''); }} options={REJECT_REASONS.map((r) => ({ id: r, label: r }))} />
          <Field label="Reason (the payer sees this)" error={reasonErr}>
            <textarea value={reason} onChange={(e) => { setReason(e.target.value); setReasonErr(''); }} />
          </Field>
        </Modal>
      )}

      {viewing && (
        <Modal title={`Screenshot · ${viewing.journalNo}`} wide onClose={() => setViewing(null)} footer={<Button variant="secondary" onClick={() => setViewing(null)}>Close</Button>}>
          <StoredImage path={viewing.screenshotPath} alt={`Payment screenshot for journal ${viewing.journalNo}`} className="shot-img" />
          <Pill tone="info">Compare the journal number, amount and remarks with the mBoB statement.</Pill>
        </Modal>
      )}
    </Page>
  );
}
