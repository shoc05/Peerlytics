// Every page and role shows the real logo through <Logo>, which picks the light or dark image.
// Only Logo.jsx may spell out the name as a stand-in, for when the image can't load.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const dir = new URL('./', import.meta.url);
const read = (name) => readFileSync(new URL(name, dir), 'utf8');
const components = readdirSync(dir).filter((name) => name.endsWith('.jsx') && name !== 'Logo.jsx');

test('no component writes the name as a text logo', () => {
  for (const name of components) {
    assert.doesNotMatch(read(name), />\s*Peerlytics\s*</, name);
  }
});

test('the student, lecturer and admin headers all use <Logo> with the theme', () => {
  const withTheme = (text) => text.match(/<Logo\b[^>]*darkMode=\{darkMode\}[^>]*>/g) ?? [];
  // Student and lecturer header (and its mobile variant).
  assert.ok(withTheme(read('peerlytics-app.jsx')).length >= 1);
  // College admin and super admin header (src/admin).
  const admin = readFileSync(new URL('../admin/AdminShell.jsx', dir), 'utf8');
  assert.equal(withTheme(admin).length, 1);
  assert.doesNotMatch(admin, />\s*Peer\s*LYTICS\s*</i);
});

test('the sign-in, sign-up, set-up and loading screens use <Logo> with the theme', () => {
  for (const name of ['Login.jsx', 'Signup.jsx', 'AccountSetup.jsx', 'GuestRoute.jsx', 'ProtectedRoute.jsx']) {
    assert.match(read(name), /<Logo\b[^>]*darkMode=\{darkMode\}/, name);
  }
});
