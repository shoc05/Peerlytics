import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { loadConfig, missingProviderKeys } from './index.js';

describe('loadConfig', () => {
  test('an empty environment gives the old defaults', () => {
    const c = loadConfig({});
    assert.equal(c.port, 5000);
    assert.equal(c.corsOrigin, true);
    assert.equal(c.env, 'development');
    assert.equal(c.runJobs, true);
  });

  test('RUN_JOBS=false turns the background jobs off; other values are rejected', () => {
    assert.equal(loadConfig({ RUN_JOBS: 'false' }).runJobs, false);
    assert.equal(loadConfig({ RUN_JOBS: 'true' }).runJobs, true);
    assert.equal(loadConfig({ RUN_JOBS: '' }).runJobs, true);
    assert.throws(() => loadConfig({ RUN_JOBS: 'no' }), /RUN_JOBS/);
  });

  test('empty strings from .env count as unset', () => {
    const c = loadConfig({ PORT: '', CORS_ORIGIN: '' });
    assert.equal(c.port, 5000);
    assert.equal(c.corsOrigin, true);
  });

  test('reads the values that are set', () => {
    const c = loadConfig({
      PORT: '8080',
      CORS_ORIGIN: 'http://localhost:3000',
      NODE_ENV: 'production',
    });
    assert.equal(c.port, 8080);
    assert.deepEqual(c.corsOrigin, ['http://localhost:3000']);
    assert.equal(c.env, 'production');
    assert.ok(Object.isFrozen(c));
  });

  test('CORS_ORIGIN can list several origins, separated by commas', () => {
    assert.deepEqual(
      loadConfig({ CORS_ORIGIN: ' https://a.web.app, https://a.firebaseapp.com/ ,' }).corsOrigin,
      ['https://a.web.app', 'https://a.firebaseapp.com']
    );
    assert.equal(loadConfig({ CORS_ORIGIN: ' , ' }).corsOrigin, true);
  });

  test('bad values fail with every variable named and no value echoed', () => {
    assert.throws(
      () => loadConfig({ PORT: 'secret-value', RUN_JOBS: 'maybe' }),
      (err) => {
        assert.match(err.message, /PORT/);
        assert.match(err.message, /RUN_JOBS/);
        assert.doesNotMatch(err.message, /secret-value/);
        return true;
      }
    );
  });
});

describe('missingProviderKeys', () => {
  test('lists keys that are unset or still placeholders', () => {
    const missing = missingProviderKeys({ HF_API_KEY: 'your_hf_key_here', VWT_API_KEY: 'real' });
    assert.deepEqual(missing.map(([k]) => k), ['HF_API_KEY']);
  });

  test('is empty when both keys are set', () => {
    assert.deepEqual(missingProviderKeys({ HF_API_KEY: 'a', VWT_API_KEY: 'b' }), []);
  });
});

test('with FLAG_AI_PROVIDER=openai the new services are the ones needed', () => {
  const missing = missingProviderKeys({ FLAG_AI_PROVIDER: 'openai', PANGRAM_API_KEY: 'a', HF_API_KEY: '' });
  assert.deepEqual(missing.map(([k]) => k), ['OPENAI_API_KEY', 'LANGUAGETOOL_URL']);
});
