// storage.rules in the Storage emulator: payment screenshots are read by the payer and super
// admins only; the payment QR image is written by super admins only.
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { getBytes, ref, uploadBytes } from 'firebase/storage';

const projectId = 'demo-peerlytics';
const rules = await readFile(new URL('../storage.rules', import.meta.url), 'utf8');
let env;

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const png = { contentType: 'image/png' };
const as = (uid, claims) => env.authenticatedContext(uid, claims).storage();

before(async () => {
  env = await initializeTestEnvironment({ projectId, storage: { rules } });
  await env.withSecurityRulesDisabled(async (context) => {
    await uploadBytes(ref(context.storage(), 'payments/payer-1/shot.png'), PNG, png);
    await uploadBytes(ref(context.storage(), 'paymentSettings/qr.png'), PNG, png);
  });
});

after(async () => {
  await env?.cleanup();
});

test('a college admin uploads a payment screenshot only into their own folder, as an image', async () => {
  const mine = as('payer-1', { role: 'collegeAdmin', collegeId: 'col-a' });
  await assertSucceeds(uploadBytes(ref(mine, 'payments/payer-1/new.png'), PNG, png));
  await assertFails(uploadBytes(ref(mine, 'payments/payer-2/new.png'), PNG, png));
  await assertFails(uploadBytes(ref(mine, 'payments/payer-1/new.html'), PNG, { contentType: 'text/html' }));
  await assertFails(uploadBytes(ref(mine, 'payments/payer-1/big.png'), new Uint8Array(5 * 1024 * 1024 + 1), png));
  // Write-once: no overwrite.
  await assertFails(uploadBytes(ref(mine, 'payments/payer-1/shot.png'), PNG, png));
  // Lecturers and students don't pay here.
  await assertFails(uploadBytes(ref(as('lec-1', { role: 'lecturer' }), 'payments/lec-1/x.png'), PNG, png));
});

test('only the payer and super admins read a payment screenshot', async () => {
  await assertSucceeds(getBytes(ref(as('payer-1', { role: 'collegeAdmin', collegeId: 'col-a' }), 'payments/payer-1/shot.png')));
  await assertSucceeds(getBytes(ref(as('sa-1', { role: 'superAdmin' }), 'payments/payer-1/shot.png')));
  for (const [uid, claims] of [['ca-2', { role: 'collegeAdmin', collegeId: 'col-a' }], ['lec-1', { role: 'lecturer' }], ['st-1', { role: 'student' }]]) {
    await assertFails(getBytes(ref(as(uid, claims), 'payments/payer-1/shot.png')));
  }
  await assertFails(getBytes(ref(env.unauthenticatedContext().storage(), 'payments/payer-1/shot.png')));
});

test('the payment QR image: anyone signed in reads it, only super admins change it', async () => {
  await assertSucceeds(getBytes(ref(as('payer-1', { role: 'collegeAdmin' }), 'paymentSettings/qr.png')));
  await assertFails(getBytes(ref(env.unauthenticatedContext().storage(), 'paymentSettings/qr.png')));
  await assertSucceeds(uploadBytes(ref(as('sa-1', { role: 'superAdmin' }), 'paymentSettings/qr2.png'), PNG, png));
  await assertFails(uploadBytes(ref(as('payer-1', { role: 'collegeAdmin' }), 'paymentSettings/qr3.png'), PNG, png));
});

test('nothing else in the bucket is readable or writable', async () => {
  await assertFails(uploadBytes(ref(as('sa-1', { role: 'superAdmin' }), 'other/file.png'), PNG, png));
  await assertFails(getBytes(ref(as('sa-1', { role: 'superAdmin' }), 'other/file.png')));
});
