// Who gets a deadline reminder. Email is stubbed; nothing is sent.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fakeFirestore } from '../src/jobs/deadlines/fakeFirestore.js';
import { runReminderSweep } from './reminderService.js';

const NOW = Date.UTC(2026, 9, 20, 6);
const HOUR = 3600_000;

function setup() {
  const group = (hours, extra = {}) => ({ name: 'Essay', memberIds: ['s1', 's2', 's3'], lecturerIds: ['l1'], locked: false, deadlineAt: new Date(NOW + hours * HOUR), ...extra });
  return fakeFirestore({
    'groups/soon': group(3),
    'groups/later': group(48),
    'groups/past': group(-1),
    'groups/locked': group(3, { locked: true }),
    'groups/soon/presence/s2': { lastSeen: NOW - 1000 }, // online
    'submissions/x': { workspaceId: 'soon', submittedBy: 's3' }, // already submitted
    'users/s1': { name: 'Pema', email: 's1@example.test' },
    'users/s2': { name: 'Dorji', email: 's2@example.test' },
    'users/s3': { name: 'Sonam', email: 's3@example.test' },
  });
}

test('emails only offline students who have not submitted, for groups due soon', async () => {
  const db = setup();
  const sent = [];
  const run = () => runReminderSweep({ db, now: NOW, windowMs: 24 * HOUR, send: async (m) => sent.push(m) });
  await run();
  assert.deepEqual(sent.map((m) => [m.to, m.deadlineMs]), [['s1@example.test', NOW + 3 * HOUR]]);
  await run(); // also what happens after a restart: the record is in Firestore, not in memory
  assert.equal(sent.length, 1);
  db.store.get('groups/soon').deadlineAt = new Date(NOW + 5 * HOUR); // an extension is a new deadline
  await run();
  assert.equal(sent.length, 2);
});

test('a failed email is tried again on the next run', async () => {
  const db = setup();
  let fail = true;
  let sent = 0;
  const send = async () => {
    if (fail) throw new Error('SMTP down');
    sent += 1;
  };
  await runReminderSweep({ db, now: NOW, windowMs: 24 * HOUR, send });
  fail = false;
  await runReminderSweep({ db, now: NOW, windowMs: 24 * HOUR, send });
  assert.equal(sent, 1);
});
