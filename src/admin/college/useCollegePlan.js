// The college's subscription, payments and payment settings, live from Firestore.
import { useMemo } from 'react';
import {
  subscribeCollege,
  subscribeCollegePayments,
  subscribeCollegeSeats,
  subscribePaymentSettings,
  subscribeSubscription,
} from '../../firebase/firestoreService';
import { subscriptionState, toMillis } from '../../utils/billing.js';
import { useLive } from '../ui';

export function useCollegePlan(collegeId) {
  const college = useLive((cb) => (collegeId ? subscribeCollege(collegeId, cb) : (cb(null), () => {})), [collegeId]);
  const sub = useLive((cb) => (collegeId ? subscribeSubscription(collegeId, cb) : (cb(null), () => {})), [collegeId]);
  const payments = useLive((cb) => (collegeId ? subscribeCollegePayments(collegeId, cb) : (cb([]), () => {})), [collegeId]);
  const seats = useLive((cb) => (collegeId ? subscribeCollegeSeats(collegeId, cb) : (cb([]), () => {})), [collegeId]);
  const settings = useLive((cb) => subscribePaymentSettings(cb), []);

  const graceDays = Number(settings.data?.graceDays) || 0;
  const sorted = useMemo(
    () => [...(payments.data || [])].sort((a, b) => (toMillis(b.submittedAt) ?? Infinity) - (toMillis(a.submittedAt) ?? Infinity)),
    [payments.data]
  );
  return {
    loading: college.loading || sub.loading || payments.loading || settings.loading,
    error: college.error || sub.error || payments.error || settings.error,
    college: college.data,
    subscription: sub.data,
    seatsUsed: (seats.data || []).length,
    state: subscriptionState(sub.data, { graceDays }),
    payments: sorted,
    pendingPayment: sorted.find((p) => p.status === 'pending') || null,
    settings: settings.data,
    graceDays,
  };
}
