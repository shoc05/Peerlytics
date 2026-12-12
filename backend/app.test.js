// createApp with stubbed Firebase clients.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { createApp } from './app.js';
import { loadConfig } from './config/index.js';
import { fakeAuth } from './src/auth/testFakes.js';
import { createMetrics } from './src/metrics/index.js';
import client from 'prom-client';

let server;
let baseUrl;
const clients = {
  auth: fakeAuth({
    tokens: {
      student: { uid: 'student-1', email: 'student@example.test', role: 'student' },
      unassigned: { uid: 'new-user', email: 'new@example.test' },
    },
  }),
};
const getClients = () => clients;

before(async () => {
  const app = createApp({
    config: loadConfig({}),
    metrics: createMetrics({ registry: new client.Registry() }),
    getClients,
  });
  await new Promise((resolve) => {
    server = app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

async function call(method, path, body, { raw, token = 'student' } = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  return { status: res.status, body: json };
}

describe('GET /api/health', () => {
  test('needs no token and keeps the old fields', async () => {
    const res = await call('GET', '/api/health', undefined, { token: null });
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { ok: true, status: 'ok', name: 'Peerlytics API', version: '1.0.0' });
  });

  test('names the commit the host built, so a deploy can wait for it', async () => {
    const saved = process.env.RENDER_GIT_COMMIT;
    try {
      process.env.RENDER_GIT_COMMIT = 'ABCDEF1234567890ABCDEF1234567890ABCDEF12';
      assert.equal((await call('GET', '/api/health', undefined, { token: null })).body.commit, 'abcdef1234567890abcdef1234567890abcdef12');
      process.env.RENDER_GIT_COMMIT = 'not a commit; <script>';
      assert.equal('commit' in (await call('GET', '/api/health', undefined, { token: null })).body, false);
    } finally {
      if (saved === undefined) delete process.env.RENDER_GIT_COMMIT;
      else process.env.RENDER_GIT_COMMIT = saved;
    }
  });
});

describe('the paid analysis', () => {
  test('cannot be called directly: the old open routes are gone', async () => {
    for (const path of ['/api/check', '/api/analyze']) {
      assert.equal((await call('POST', path, { text: 'Some writing that is long enough.' })).status, 404);
    }
  });

  test('submitting needs a sign-in and the student role', async () => {
    const body = { type: 'file', id: 'f1' };
    assert.equal((await call('POST', '/api/groups/g1/submission', body, { token: null })).body.code, 'NO_TOKEN');
    assert.equal((await call('POST', '/api/groups/g1/submission', body, { token: 'not-a-token' })).body.code, 'TOKEN_INVALID');
    assert.equal((await call('POST', '/api/groups/g1/submission', body, { token: 'unassigned' })).body.code, 'NO_ROLE');
  });

  test('answers 503 when the Admin SDK is not configured', async () => {
    const app = createApp({ config: loadConfig({}), metrics: createMetrics({ registry: new client.Registry() }), getClients: () => null });
    const s = await new Promise((resolve) => {
      const srv = app.listen(0, () => resolve(srv));
    });
    const res = await fetch(`http://127.0.0.1:${s.address().port}/api/groups/g1/submission`, { method: 'POST', headers: { Authorization: 'Bearer student' } });
    await new Promise((resolve) => s.close(resolve));
    assert.equal(res.status, 503);
  });
});

test('each allowed browser origin gets back only its own origin', async () => {
  const origins = ['https://a.web.app', 'https://a.firebaseapp.com'];
  const app = createApp({
    config: loadConfig({ CORS_ORIGIN: origins.join(',') }),
    metrics: createMetrics({ registry: new client.Registry() }),
    getClients: () => null,
  });
  const s = await new Promise((resolve) => {
    const srv = app.listen(0, () => resolve(srv));
  });
  try {
    const url = `http://127.0.0.1:${s.address().port}/api/health`;
    for (const origin of origins) {
      const pre = await fetch(url, { method: 'OPTIONS', headers: { Origin: origin, 'Access-Control-Request-Method': 'PUT' } });
      assert.equal(pre.headers.get('access-control-allow-origin'), origin);
      const res = await fetch(url, { headers: { Origin: origin } });
      assert.equal(res.headers.get('access-control-allow-origin'), origin);
    }
    const other = await fetch(url, { headers: { Origin: 'https://evil.example' } });
    assert.equal(other.headers.get('access-control-allow-origin'), null);
  } finally {
    await new Promise((resolve) => s.close(resolve));
  }
});

test('security headers are set and Express is not named', async () => {
  const res = await fetch(`${baseUrl}/api/health`);
  assert.ok(res.headers.get('content-security-policy'));
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'SAMEORIGIN');
  assert.equal(res.headers.get('x-powered-by'), null);
});

test('malformed JSON is a 400 INVALID_BODY, not a 500', async () => {
  const res = await call('POST', '/api/groups/g1/submission', undefined, { raw: '{"text": ' });
  assert.equal(res.status, 400);
  assert.equal(res.body.code, 'INVALID_BODY');
});
