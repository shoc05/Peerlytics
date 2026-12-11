import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deadlineStage, effectiveDeadline, FINAL_SUBMIT_MS, isExtended, localInputToIso } from './effectiveDeadline.js';

test('an extension wins over the original deadline', () => {
  assert.equal(effectiveDeadline({ deadline: 'a', extendedDeadline: 'b' }), 'b');
  assert.equal(effectiveDeadline({ deadline: 'a' }), 'a');
  assert.equal(effectiveDeadline(null), null);
  assert.equal(isExtended({ extendedDeadline: 'b' }), true);
  assert.equal(isExtended({ deadline: 'a' }), false);
});

test('the browser submits just before the deadline and never after it', () => {
  const at = Date.UTC(2026, 9, 20, 18);
  const iso = new Date(at).toISOString();
  assert.equal(deadlineStage(iso, at - FINAL_SUBMIT_MS - 1), 'open');
  assert.equal(deadlineStage(iso, at - FINAL_SUBMIT_MS), 'submit');
  assert.equal(deadlineStage(iso, at), 'closed');
  assert.equal(deadlineStage(null, at), 'open');
  assert.equal(deadlineStage('not a date', at), 'open');
});

test('datetime-local input becomes an exact instant', () => {
  const iso = localInputToIso('2026-10-23T18:00');
  assert.equal(new Date(iso).getTime(), new Date('2026-10-23T18:00').getTime());
  assert.equal(localInputToIso('tomorrow'), null);
  assert.equal(localInputToIso(''), null);
});
