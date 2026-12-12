// Super admin: the account colleges pay into, the QR image, the verification message, grace
// days and the refund text. Every save is written to the audit log.
import React, { useEffect, useState } from 'react';
import { billingApi } from '../../api';
import { subscribePaymentSettings } from '../../firebase/firestoreService';
import { MAX_QR_BYTES, imageFileError, uploadPaymentQr } from '../../firebase/storageService';
import { APPROVAL_TIME, CHECK_MAX_WORDS, CHECK_PRICE, MAX_GRACE_DAYS } from '../../utils/billing.js';
import { settingsFormErrors } from '../adminLogic';
import StoredImage from '../StoredImage';
import { Button, Card, ErrorNote, Field, Loading, Page, useAction, useLive } from '../ui';

const EMPTY = { accountName: '', accountNumber: '', bank: '', verificationMessage: '', graceDays: '7', checkPrice: String(CHECK_PRICE), refundPolicy: '', qrPath: null };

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
        qrPath: s.qrPath || null,
      }
    : EMPTY;

export default function PaymentSettings() {
  const settings = useLive((cb) => subscribePaymentSettings(cb), []);
  const { busy, run } = useAction();
  const [form, setForm] = useState(null);
  const [file, setFile] = useState(null);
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
    const fileErr = imageFileError(file, MAX_QR_BYTES);
    if (fileErr) found.qr = fileErr;
    setErrors(found);
    if (Object.keys(found).length) return;
    const r = await run(async () => {
      const qrPath = file ? await uploadPaymentQr(file) : form.qrPath;
      await billingApi.savePaymentSettings({
        accountName: form.accountName.trim(),
        accountNumber: form.accountNumber.trim(),
        bank: form.bank.trim(),
        qrPath: qrPath || null,
        verificationMessage: form.verificationMessage.trim(),
        graceDays: Number(form.graceDays),
        checkPrice: Number(form.checkPrice),
        refundPolicy: form.refundPolicy.trim(),
      });
      return qrPath;
    }, 'Payment settings saved.');
    if (r.ok) {
      setFile(null);
      setForm((f) => ({ ...f, qrPath: r.result || null }));
    }
  };

  return (
    <Page title="Payment settings" intro="What people see when they pay. Changes are written to the audit log.">
      <form onSubmit={save} noValidate className="stack" style={{ gap: 18 }}>
        <ErrorNote error={settings.error} />
        <div className="grid2">
          <Card title="Bank account">
            <div className="stack">
              <Field label="Account name" error={errors.accountName}><input value={form.accountName} onChange={set('accountName')} /></Field>
              <Field label="Account number" error={errors.accountNumber}><input className="in mono" value={form.accountNumber} onChange={set('accountNumber')} /></Field>
              <Field label="Bank" error={errors.bank}><input value={form.bank} onChange={set('bank')} /></Field>
            </div>
          </Card>
          <Card title="QR code">
            <div className="stack">
              <div className="qr"><StoredImage path={form.qrPath} alt="Current payment QR code" missing="No QR code uploaded." /></div>
              <Field label="Upload a new QR image" hint="PNG, JPG or WebP, under 2 MB. Anyone signed in can see it." error={errors.qr}>
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={(e) => { setFile(e.target.files?.[0] || null); setErrors((er) => ({ ...er, qr: undefined })); }} />
              </Field>
            </div>
          </Card>
        </div>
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
          <Button variant="secondary" onClick={() => { setForm(toForm(settings.data)); setFile(null); setErrors({}); }} disabled={busy}>Undo changes</Button>
          <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save settings'}</Button>
        </div>
      </form>
    </Page>
  );
}
