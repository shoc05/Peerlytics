import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BLANK_REGISTRATION, registrationErrors, registrationPayload } from './registration.js';

const ok = { ...BLANK_REGISTRATION, type: 'school', name: ' Yangchenphug HSS ', position: 'Principal', lecturers: '40', students: '900' };

test('an empty form names every field that is needed; domain and note are optional', () => {
  assert.deepEqual(Object.keys(registrationErrors(BLANK_REGISTRATION)).sort(), ['lecturers', 'name', 'position', 'students']);
  assert.deepEqual(registrationErrors(ok), {});
  assert.ok(registrationErrors({ ...ok, emailDomain: 'not a domain' }).emailDomain);
  for (const students of ['0', '1.5', '-3', 'many']) assert.ok(registrationErrors({ ...ok, students }).students, students);
});

test('the payload is trimmed, with real numbers', () => {
  assert.deepEqual(registrationPayload({ ...ok, emailDomain: ' @YHSS.edu.bt ' }), {
    type: 'school', name: 'Yangchenphug HSS', emailDomain: 'yhss.edu.bt', position: 'Principal', lecturers: 40, students: 900, note: '',
  });
});
