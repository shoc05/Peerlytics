// What a plan limits, counted so the limits really stop:
//
//   usage/{collegeId}/periods/{plan month}  { checks }: what the limit is compared with (planMonth)
//   usage/{collegeId}/months/{yyyy-mm}      { checks, checked, unchecked, byLecturer: { uid: checks } }
//   usage/{collegeId}/years/{yyyy}          { students }
//   usage/{collegeId}/years/{yyyy}/students/{uid}   one per student, so nobody is counted twice
//
// AI checks are taken before the paid services are called and given back when those answer
// nothing. One check covers WORDS_PER_CHECK words, because the services charge by length. At the
// limit the work is still handed in, only without the AI (submissions/write.js): nothing here
// ever throws into a submission.
import { FieldValue } from 'firebase-admin/firestore';
import { CHARS_PER_WORD, limitWords } from '../../services/providerSupport.js';
import { maxWords } from '../../services/analysisProviders.js';
import { WORDS_PER_CHECK, monthKey, planMonth } from '../../../src/utils/billing.js';
import { getFlag } from '../flags/index.js';
import { graceDays, planRuns } from './coverage.js';

const monthRef = (db, collegeId, now) => db.collection('usage').doc(collegeId).collection('months').doc(monthKey(now));
const periodRef = (db, collegeId, key) => db.collection('usage').doc(collegeId).collection('periods').doc(key);
const subscriptionRef = (db, collegeId) => db.collection('subscriptions').doc(collegeId);
const yearRef = (db, collegeId, now) => db.collection('usage').doc(collegeId).collection('years').doc(monthKey(now).slice(0, 4));

/** How many checks this text costs. Characters count too, for writing without spaces. */
export function checksFor(text) {
  const { text: analysed } = limitWords(text, maxWords());
  const words = analysed.match(/\S+/g)?.length || 0;
  return Math.max(1, Math.ceil(words / WORDS_PER_CHECK), Math.ceil(analysed.length / (WORDS_PER_CHECK * CHARS_PER_WORD)));
}

/** The most one submission can cost: a text of the longest length that is analysed. */
export const checksPerSubmission = () => Math.ceil(maxWords() / WORDS_PER_CHECK);

/**
 * Student places. Call it among the reads of a transaction: null when the college has no room for
 * the new ones, otherwise a function that writes them down.
 * A student counts once per college and calendar year, however many groups they join.
 */
export async function studentPlaces(tx, db, { collegeId, uids, now }) {
  const year = yearRef(db, collegeId, now);
  const snaps = await Promise.all(uids.map((uid) => tx.get(year.collection('students').doc(uid))));
  const fresh = uids.filter((_, i) => !snaps[i].exists);
  if (!fresh.length) return () => {};
  const [sub, counter] = await Promise.all([tx.get(subscriptionRef(db, collegeId)), tx.get(year)]);
  const students = (counter.exists && counter.data().students) || 0;
  if (students + fresh.length > (Number(sub.exists && sub.data().students) || 0)) return null;
  return () => {
    tx.set(year, { students: students + fresh.length }, { merge: true });
    for (const uid of fresh) tx.set(year.collection('students').doc(uid), { countedAt: new Date(now) });
  };
}

/**
 * Take the checks for one text, if the plan allows it.
 * @param {{ budget?: number }} input budget: how many this submission may still use
 * @returns {Promise<{ checks: number, period?: string, reason?: string }>} checks 0: don't call the
 *   paid services. period is the plan month they were taken from, for settleChecks.
 */
export async function reserveChecks({ db, group, text, budget = Infinity, now }) {
  const no = (reason) => ({ checks: 0, reason });
  const { collegeId } = group;
  if (!(await getFlag('ai_checks_available'))) return no('AI_OFF');
  if (!collegeId) return no('NO_PLAN');
  const checks = checksFor(text);
  if (checks > budget) return no('TOO_LONG');
  try {
    const grace = await graceDays(db);
    const month = monthRef(db, collegeId, now);
    return await db.runTransaction(async (tx) => {
      const sub = await tx.get(subscriptionRef(db, collegeId));
      if (!planRuns(sub, grace, now)) return no('PLAN_ENDED');
      const period = planMonth(sub.data(), now).key;
      const used = await tx.get(periodRef(db, collegeId, period));
      const before = (used.exists && used.data().checks) || 0;
      if (before + checks > (Number(sub.data().aiPerMonth) || 0)) return no('AI_LIMIT');
      // An assignment's students were counted when they joined. In a workspace a lecturer made
      // and filled by hand, they are counted here.
      if (!group.assignmentId) {
        const uids = (group.memberIds || []).filter((uid) => !(group.lecturerIds || []).includes(uid));
        const take = await studentPlaces(tx, db, { collegeId, uids, now });
        if (!take) return no('STUDENT_LIMIT');
        take();
      }
      tx.set(used.ref, { checks: before + checks }, { merge: true });
      tx.set(month, change(group, checks), { merge: true });
      return { checks, period };
    });
  } catch (err) {
    console.warn('[usage] no AI check, the plan could not be read:', err.message);
    return no('UNKNOWN');
  }
}

/** True while this workspace's institution has a running plan with checks left this plan month. */
export async function planHasChecks(db, group, now) {
  if (!group.collegeId) return false;
  const [sub, grace] = await Promise.all([subscriptionRef(db, group.collegeId).get(), graceDays(db)]);
  if (!planRuns(sub, grace, now)) return false;
  const used = await periodRef(db, group.collegeId, planMonth(sub.data(), now).key).get();
  return ((used.exists && used.data().checks) || 0) < (Number(sub.data().aiPerMonth) || 0);
}

/** After the analysis: count the submission, and give the checks back if no service answered. */
export async function settleChecks({ db, group, checks, period, aiUsed, now }) {
  if (!group.collegeId) return;
  const back = checks && !aiUsed;
  await Promise.all([
    back && periodRef(db, group.collegeId, period).set({ checks: FieldValue.increment(-checks) }, { merge: true }),
    monthRef(db, group.collegeId, now).set(
      { ...(back ? change(group, -checks) : {}), [aiUsed ? 'checked' : 'unchecked']: FieldValue.increment(1) },
      { merge: true }
    ),
  ]).catch((err) => console.warn('[usage] could not count a submission:', err.message));
}

function change(group, checks) {
  const [lecturerId] = group.lecturerIds || [];
  return {
    checks: FieldValue.increment(checks),
    ...(lecturerId ? { byLecturer: { [lecturerId]: FieldValue.increment(checks) } } : {}),
  };
}
