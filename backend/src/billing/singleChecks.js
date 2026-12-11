// One AI check for one workspace, paid for by a student when no plan covers it. The payment is
// checked by hand like a college's, and the result is kept on the workspace:
//
//   groups/{id}.paidCheck   { status: pending | ready | running | used | rejected, paymentId, ... }
//   payments/{id}           { kind: 'check', groupId, groupName, ... }
//   groups/{id}/aiChecks/{paymentId}   the report of a check that was not handed in
//
// A workspace gets one, so the AI score can't be bought again and again until the text passes. It
// is only used up when a service answered. Clients can't write any of this (firestore.rules).
import { FieldValue } from 'firebase-admin/firestore';
import { APPROVAL_TIME, CHECK_MAX_WORDS, CHECK_PRICE } from '../../../src/utils/billing.js';
import { getFlag } from '../flags/index.js';
import { planHasChecks } from './usage.js';

const LEASE_MS = 5 * 60_000; // a run older than this crashed, and the check can be used again
const usable = (check, now) =>
  check?.status === 'ready' || (check?.status === 'running' && now - check.startedAtMs >= LEASE_MS);

/** Take the workspace's paid check for one analysis. False when there is none to use. */
export async function claimPaidCheck({ db, groupId, group, now }) {
  if (!group.paidCheck) return false;
  const ref = db.collection('groups').doc(groupId);
  return db.runTransaction(async (tx) => {
    const check = (await tx.get(ref)).data()?.paidCheck;
    if (!usable(check, now)) return false;
    tx.update(ref, { paidCheck: { ...check, status: 'running', startedAtMs: now } });
    return true;
  });
}

/** After the analysis: used up, or ready again when no service answered. */
export async function settlePaidCheck({ db, groupId, used, now }) {
  const ref = db.collection('groups').doc(groupId);
  await ref
    .update({ 'paidCheck.status': used ? 'used' : 'ready', 'paidCheck.usedAt': used ? new Date(now).toISOString() : null })
    .catch((err) => console.warn('[checks] could not settle a paid check:', err.message)); // the lease frees it
}

export function singleCheckMethods({ db, fail, auditRef, auditEntry, now }) {
  const groupOf = (id) => db.collection('groups').doc(id);
  const settingsRef = db.collection('paymentSettings').doc('current');
  const priceOf = (snap) => (snap.exists && Number(snap.get('checkPrice'))) || CHECK_PRICE;
  const memberGroup = (snap, uid) => {
    if (!snap.exists || !(snap.get('memberIds') || []).includes(uid)) fail(404, 'GROUP_NOT_FOUND');
    return snap.data();
  };

  return {
    /** What a student sees: is it on sale, where to pay, how far it is, and the report. */
    async checkInfo(user, groupId) {
      const [snap, settings, available] = await Promise.all([groupOf(groupId).get(), settingsRef.get(), getFlag('ai_checks_available')]);
      const group = memberGroup(snap, user.uid);
      const check = group.paidCheck || null;
      const [covered, report] = await Promise.all([
        planHasChecks(db, group, now()),
        check?.status === 'used' ? groupOf(groupId).collection('aiChecks').doc(check.paymentId).get() : null,
      ]);
      return {
        available,
        covered,
        price: priceOf(settings),
        maxWords: CHECK_MAX_WORDS,
        approvalTime: APPROVAL_TIME,
        status: check?.status || 'none',
        reason: check?.reason || '',
        account: settings.exists
          ? { bank: settings.get('bank'), name: settings.get('accountName'), number: settings.get('accountNumber'), refundPolicy: settings.get('refundPolicy') || '' }
          : null,
        report: report?.exists ? report.data() : null,
      };
    },

    /** Send the journal number of a payment. One waiting or approved payment per workspace. */
    async buyCheck(user, groupId, body) {
      if (!(await getFlag('ai_checks_available'))) fail(503, 'AI_OFF');
      const at = now();
      if (body.paidOn > new Date(at).toISOString().slice(0, 10)) fail(400, 'DATE_IN_FUTURE');
      if (await planHasChecks(db, memberGroup(await groupOf(groupId).get(), user.uid), at)) fail(409, 'PLAN_COVERS');

      const ref = db.collection('payments').doc();
      await db.runTransaction(async (tx) => {
        const [snap, settings, sameJournal] = await Promise.all([
          tx.get(groupOf(groupId)),
          tx.get(settingsRef),
          tx.get(db.collection('payments').where('journalNo', '==', body.journalNo).limit(1)),
        ]);
        const group = memberGroup(snap, user.uid);
        const status = group.paidCheck?.status;
        if (status === 'pending') fail(409, 'PAYMENT_PENDING');
        if (status && status !== 'rejected') fail(409, 'CHECK_EXISTS');
        if (!settings.exists) fail(409, 'PAYMENTS_OFF');
        const price = priceOf(settings);
        if (body.amount !== price) fail(400, 'AMOUNT_MISMATCH');
        if (!sameJournal.empty) fail(409, 'DUPLICATE_JOURNAL');

        const groupName = group.name || 'Workspace';
        tx.create(ref, {
          kind: 'check',
          groupId,
          groupName,
          collegeId: '', // not a college's payment, so no college admin can read it
          collegeName: `Workspace: ${groupName}`,
          payerUid: user.uid,
          payerName: user.name || '',
          payerEmail: user.email || '',
          plan: { id: 'single-check', name: 'One AI check', price },
          ...body,
          screenshotPath: null,
          status: 'pending',
          submittedAt: FieldValue.serverTimestamp(),
        });
        tx.update(groupOf(groupId), { paidCheck: { status: 'pending', paymentId: ref.id, by: user.uid, sentAtMs: at } });
        tx.set(auditRef(), auditEntry(user, 'Payment sent for checking', { target: `${groupName} · ${body.journalNo}`, details: { paymentId: ref.id, amount: body.amount, groupId } }));
      });
      return { id: ref.id, status: 'pending' };
    },
  };
}
