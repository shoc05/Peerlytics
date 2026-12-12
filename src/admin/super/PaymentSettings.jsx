// Super admin: the account every payment goes into, the verification message, grace days, the
// price of one AI check and the refund text. Every save is written to the audit log.
import React, { useEffect, useState } from 'react';
import { billingApi } from '../../api';
import { subscribePaymentSettings } from '../../firebase/firestoreService';
import { APPROVAL_TIME, CHECK_MAX_WORDS, CHECK_PRICE, MAX_GRACE_DAYS } from '../../utils/billing.js';
import { settingsFormErrors } from '../adminLogic';
import { Button, Card, ErrorNote, Field, Loading, Page, useAction, useLive } from '../ui';

const EMPTY = { accountName: '', accountNumber: '', bank: '', verificationMessage: '', graceDays: '7', checkPrice: String(CHECK_PRICE), refundPolicy: '' };

const toForm = (s) =>
  s
    ? {
        accountName: s.accountName || '',
        accountNumber: s.accountNumber || '',
        bank: s.bank || '',
        verificationMessage: s.verificationMessage || '',
        graceDays: String(s.graceDays ?? 7),
        checkPrice: String(s.checkPrice ?? CHECK_PRICE),
        refundPolicy: s.refundPolicy || '',
      }
    : EMPTY;

export default function PaymentSettings() {
  const settings = useLive((cb) => subscribePaymentSettings(cb), []);
  const { busy, run } = useAction();
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (!settings.loading && form === null) setForm(toForm(settings.data));
  }, [settings.loading, settings.data, form]);

  if (settings.loading || !form) return <Loading />;

  const set = (key) => (e) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setErrors((er) => ({ ...er, [key]: undefined }));
  };

  const save = async (e) => {
    e.preventDefault();
    const found = settingsFormErrors(form);
    setErrors(found);
    if (Object.keys(found).length) return;
    await run(() => billingApi.savePaymentSettings({
      accountName: form.accountName.trim(),
      accountNumber: form.accountNumber.trim(),
      bank: form.bank.trim(),
      verificationMessage: form.verificationMessage.trim(),
      graceDays: Number(form.graceDays),
      checkPrice: Number(form.checkPrice),
      refundPolicy: form.refundPolicy.trim(),
    }), 'Payment settings saved.');
  };

  return (
    <Page title="Payment settings" intro="What people see when they pay. Changes are written to the audit log.">
      <form onSubmit={save} noValidate className="stack" style={{ gap: 18 }}>
        <ErrorNote error={settings.error} />
        <Card title="Bank account">
          <div className="stack">
            <p className="hint" style={{ margin: 0 }}>Every payment, from institutions and from students, goes into this account. People pay with their bank's app and send the journal number.</p>
            <Field label="Account name" error={errors.accountName}><input value={form.accountName} onChange={set('accountName')} /></Field>
            <Field label="Account number" error={errors.accountNumber}><input className="in mono" value={form.accountNumber} onChange={set('accountNumber')} /></Field>
            <Field label="Bank" error={errors.bank}><input value={form.bank} onChange={set('bank')} /></Field>
          </div>
        </Card>
        <Card title="Checking and refunds">
          <div className="stack">
            <Field label="Verification message" hint="Shown while a payment waits, e.g. how long checking takes." error={errors.verificationMessage}>
              <textarea value={form.verificationMessage} onChange={set('verificationMessage')} />
            </Field>
            <Field label="Grace days" hint={`Days an institution keeps its seats after the plan ends (0 to ${MAX_GRACE_DAYS}).`} error={errors.graceDays}>
              <input className="in num" inputMode="numeric" value={form.graceDays} onChange={set('graceDays')} style={{ maxWidth: 160 }} />
            </Field>
            <Field label="Price of one AI check without a plan (Nu.)" hint={`For one document, check only (it never submits), up to ${CHECK_MAX_WORDS.toLocaleString('en-IN')} words. Students are told that approval takes ${APPROVAL_TIME}.`} error={errors.checkPrice}>
              <input className="in num" inputMode="numeric" value={form.checkPrice} onChange={set('checkPrice')} style={{ maxWidth: 160 }} />
            </Field>
            <Field label="Refund policy" error={errors.refundPolicy}>
              <textarea value={form.refundPolicy} onChange={set('refundPolicy')} />
            </Field>
          </div>
        </Card>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <Button variant="secondary" onClick={() => { setForm(toForm(settings.data)); setErrors({}); }} disabled={busy}>Undo changes</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</Button>
        </div>
      </form>
    </Page>
  );
}
