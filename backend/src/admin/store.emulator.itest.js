// The admin store against the Firestore emulator: npm run test:stores, from the repo root.
// Documents written here are test fixtures, not app data.
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import { getAdmin } from '../auth/firebaseAdmin.js';
import { createAdminStore } from './store.js';

if (!process.env.FIRESTORE_EMULATOR_HOST) throw new Error('Run this through `npm run test:stores` so the emulator is up.');

const LICENCE = { plan: 'trial', seats: 30, monthlyAiBudgetUsd: 12.5, startsOn: '2026-01-01', endsOn: null };
let db;
let store;

before(async () => {
  ({ db } = getAdmin());
  const project = process.env.GCLOUD_PROJECT || 'demo-peerlytics';
  await fetch(`http://${process.env.FIRESTORE_EMULATOR_HOST}/emulator/v1/projects/${project}/databases/(default)/documents`, { method: 'DELETE' });
  store = createAdminStore(db);
});

const listed = async (id) => (await store.listColleges()).find((c) => c.id === id);
const auditOf = async (collegeId) =>
  (await db.collection('auditLog').where('details.collegeId', '==', collegeId).get()).docs.map((d) => d.data());

describe('admin store on Firestore', () => {
  test('a new college has no licence, and creating it is audited', async () => {
    const college = await store.createCollege({ name: 'Audit College', slug: 'audit' }, 'admin-1');
    assert.equal(college.licence, null);
    assert.deepEqual(await listed(college.id), college);
    const [entry] = await auditOf(college.id);
    assert.equal(entry.action, 'college.created');
    assert.equal(entry.actorUid, 'admin-1');
  });

  test('a repeated slug is SLUG_TAKEN and writes nothing, also when two arrive at once', async () => {
    const results = await Promise.allSettled(['First', 'Second'].map((name) => store.createCollege({ name, slug: 'same' }, 'admin-1')));
    assert.deepEqual(results.map((r) => r.status).sort(), ['fulfilled', 'rejected']);
    assert.equal(results.find((r) => r.status === 'rejected').reason.code, 'SLUG_TAKEN');
    assert.equal((await store.listColleges()).filter((c) => c.slug === 'same').length, 1);
  });

  test('stores a licence with plain dates and a numeric budget, and audits it', async () => {
    const college = await store.createCollege({ name: 'Licence College', slug: 'licence' }, 'admin-1');
    const licence = await store.addLicence(college.id, LICENCE, 'admin-1');
    assert.deepEqual({ ...LICENCE, id: licence.id, createdAt: licence.createdAt }, licence);
    const entries = await auditOf(college.id);
    assert.deepEqual(entries.map((e) => e.action).sort(), ['college.created', 'licence.created']);
    assert.equal(entries.find((e) => e.action === 'licence.created').details.seats, 30);
  });

  test('the licence with the latest start date is current, and the older one is kept', async () => {
    const college = await store.createCollege({ name: 'History College', slug: 'history' }, 'admin-1');
    await store.addLicence(college.id, { ...LICENCE, startsOn: '2027-01-01', seats: 200 }, 'admin-1');
    await store.addLicence(college.id, { ...LICENCE, startsOn: '2026-01-01', seats: 50 }, 'admin-1');
    const { licence } = await listed(college.id);
    assert.deepEqual([licence.seats, licence.startsOn], [200, '2027-01-01']);
    assert.equal((await db.collection(`colleges/${college.id}/licences`).count().get()).data().count, 2);
  });

  test('a college added from the billing screens is listed and can get a licence', async () => {
    const ref = await db.collection('colleges').add({ name: 'Billing College', emailDomain: 'b.edu.bt', adminUids: ['ca-1'] });
    await store.addLicence(ref.id, LICENCE, 'admin-1');
    const college = await listed(ref.id);
    assert.deepEqual([college.slug, college.createdAt, college.licence.seats], [null, null, 30]);
    assert.equal((await ref.get()).get('emailDomain'), 'b.edu.bt', 'billing fields are untouched');
  });

  test('a licence for a college that does not exist is NOT_FOUND and leaves no audit entry', async () => {
    await assert.rejects(store.addLicence('missing', LICENCE, 'admin-1'), { code: 'NOT_FOUND' });
    assert.deepEqual(await auditOf('missing'), []);
  });
});
