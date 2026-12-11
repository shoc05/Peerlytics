import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MIN_PASSWORD_LENGTH,
  SILENT_RESET_CODES,
  loginContinueUrl,
  mapResetError,
  newPasswordError,
  readActionLink,
  resetSentMessage,
} from './passwordReset.js';

test('the "sent" message never says whether the account exists', () => {
  const msg = resetSentMessage('a@b.c');
  assert.match(msg, /If an account exists for a@b\.c/);
  assert.ok(SILENT_RESET_CODES.has('auth/user-not-found'));
});

test('readActionLink reads Firebase email action links', () => {
  assert.deepEqual(readActionLink('?mode=resetPassword&oobCode=ABC123&apiKey=k&continueUrl=https%3A%2F%2Fx%2Flogin'), {
    mode: 'resetPassword',
    oobCode: 'ABC123',
    continueUrl: 'https://x/login',
  });
  assert.deepEqual(readActionLink(''), { mode: '', oobCode: '', continueUrl: '' });
});

test('new password: length, spaces at the ends, and a matching confirmation', () => {
  assert.equal(MIN_PASSWORD_LENGTH, 6);
  assert.match(newPasswordError('abc', 'abc'), /at least 6/);
  assert.match(newPasswordError(' abcdef', ' abcdef'), /space/);
  assert.match(newPasswordError('abcdef', 'abcdeg'), /do not match/);
  assert.equal(newPasswordError('abcdef', 'abcdef'), '');
});

test('reset errors have readable messages', () => {
  assert.match(mapResetError({ code: 'auth/expired-action-code' }), /expired/);
  assert.match(mapResetError({ code: 'auth/invalid-action-code' }), /not valid/);
  assert.match(mapResetError({ code: 'something/else' }), /Something went wrong/);
});

test('the continue URL returns to this site\'s login page, with or without a base path', () => {
  assert.equal(loginContinueUrl('http://localhost:3000', '/'), 'http://localhost:3000/login?reset=done');
  assert.equal(loginContinueUrl('https://x.github.io', '/peerlytics/'), 'https://x.github.io/peerlytics/login?reset=done');
});
