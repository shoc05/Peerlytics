import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DAY_MS,
  emailMatchesDomain,
  isCovered,
  limitLevel,
  makeReference,
  lastMonths,
  monthKey,
  nextPeriod,
  normalizeDomain,
  REFERENCE_PATTERN,
  subscriptionState,
  toCsv,
  toMillis,
} from './billing.js';

const NOW = Date.UTC(2026, 10, 15, 12); // 15 Nov 2026

test('nextPeriod starts now when there is no running subscription', () => {
  assert.deepEqual(nextPeriod({ current: null, days: 30, now: NOW }), { startsAt: NOW, endsAt: NOW + 30 * DAY_MS, extendsCurrent: false });
  const ended = { status: 'active', endsAt: NOW - DAY_MS };
  assert.equal(nextPeriod({ current: ended, days: 10, now: NOW }).startsAt, NOW);
});

test('nextPeriod adds to the end of a running subscription so no days are lost', () => {
  const current = { status: 'active', endsAt: NOW + 5 * DAY_MS };
  const p = nextPeriod({ current, days: 30, now: NOW });
  assert.equal(p.startsAt, NOW + 5 * DAY_MS);
  assert.equal(p.endsAt, NOW + 35 * DAY_MS);
  assert.equal(p.extendsCurrent, true);
});

test('nextPeriod ignores a revoked subscription', () => {
  const current = { status: 'revoked', endsAt: NOW + 50 * DAY_MS };
  assert.equal(nextPeriod({ current, days: 30, now: NOW }).startsAt, NOW);
});

test('subscriptionState covers active, ending, grace, expired, revoked and none', () => {
  const at = (days) => ({ status: 'active', endsAt: NOW + days * DAY_MS });
  assert.equal(subscriptionState(null).status, 'none');
  assert.equal(subscriptionState(at(30), { now: NOW }).status, 'active');
  assert.equal(subscriptionState(at(14), { now: NOW }).status, 'ending');
  assert.equal(subscriptionState(at(15), { now: NOW }).status, 'active');
  assert.equal(subscriptionState(at(-2), { graceDays: 7, now: NOW }).status, 'grace');
  assert.equal(subscriptionState(at(-2), { graceDays: 0, now: NOW }).status, 'expired');
  assert.equal(subscriptionState({ status: 'revoked', endsAt: NOW + DAY_MS }, { now: NOW }).status, 'revoked');
  assert.equal(subscriptionState(at(30), { now: NOW }).daysLeft, 30);
  assert.equal(isCovered(subscriptionState(at(-2), { graceDays: 7, now: NOW })), true);
  assert.equal(isCovered(subscriptionState(at(-20), { graceDays: 7, now: NOW })), false);
});

test('toMillis reads Firestore Timestamps, dates, numbers and ISO strings', () => {
  assert.equal(toMillis({ toMillis: () => 5 }), 5);
  assert.equal(toMillis({ seconds: 2, nanoseconds: 0 }), 2000);
  assert.equal(toMillis(new Date(7)), 7);
  assert.equal(toMillis('1970-01-01T00:00:01Z'), 1000);
  assert.equal(toMillis(null), null);
  assert.equal(toMillis('not a date'), null);
});

test('makeReference matches the reference pattern and skips lookalike characters', () => {
  for (let i = 0; i < 200; i += 1) assert.match(makeReference(), REFERENCE_PATTERN);
  assert.equal(makeReference(() => 0), 'PL-AAAA');
  assert.doesNotMatch('PL-AB0I', REFERENCE_PATTERN);
});

test('domains: normalize and match the exact college domain only', () => {
  assert.equal(normalizeDomain(' @CST.edu.bt '), 'cst.edu.bt');
  assert.equal(normalizeDomain('not a domain'), '');
  assert.equal(emailMatchesDomain('a.b@cst.edu.bt', 'cst.edu.bt'), true);
  assert.equal(emailMatchesDomain('a@CST.EDU.BT', '@cst.edu.bt'), true);
  assert.equal(emailMatchesDomain('a@evilcst.edu.bt', 'cst.edu.bt'), false);
  assert.equal(emailMatchesDomain('a@cst.edu.bt.evil.com', 'cst.edu.bt'), false);
  assert.equal(emailMatchesDomain('a@cst.edu.bt', ''), false);
});

test('monthKey uses UTC', () => {
  assert.equal(monthKey(Date.UTC(2026, 0, 31, 23, 59)), '2026-01');
  assert.equal(monthKey(NOW), '2026-11');
});

test('lastMonths covers whole months with no gaps, across a new year', () => {
  const months = lastMonths({ count: 3, now: Date.UTC(2027, 0, 31, 23) });
  assert.deepEqual(months.map((m) => m.month), ['2026-11', '2026-12', '2027-01']);
  assert.equal(months[0].end, months[1].start);
  assert.equal(months[2].start, Date.UTC(2027, 0, 1));
  assert.equal(months[2].end, Date.UTC(2027, 1, 1));
});

test('toCsv quotes commas and quotes and defuses spreadsheet formulas', () => {
  const csv = toCsv([{ a: 'x,y', b: 'say "hi"' }, { a: '=SUM(A1)', b: 3 }], [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }]);
  assert.equal(csv, 'A,B\r\n"x,y","say ""hi"""\r\n\'=SUM(A1),3\r\n');
});

test('limits warn from 80% and at the limit; no limit means no warning', () => {
  assert.deepEqual([79, 80, 99, 100, 120].map((used) => limitLevel(used, 100)), [null, 'near', 'near', 'full', 'full']);
  assert.equal(limitLevel(5, 0), null);
});
