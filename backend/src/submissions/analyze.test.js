// Without API keys every provider answers "unavailable" without any network call.
import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import axios from 'axios';

const TEXT = 'A short essay about the river valleys of Bhutan and their farms.';
let analyzeSubmission;

before(async () => {
  delete process.env.HF_API_KEY;
  delete process.env.VWT_API_KEY;
  ({ analyzeSubmission } = await import('./analyze.js'));
});

test('returns a report with the paste share of the text', async () => {
  const { report } = await analyzeSubmission({ text: TEXT, userId: 'u1', fileId: 'f1', groupId: 'g1', fileName: 'Essay', pasteEvents: [{ userId: 'u1', userName: 'Pema', contentSnippet: TEXT.slice(0, 32), changeType: 'paste-large' }] });
  assert.ok(report.id);
  assert.equal(report.plagiarismScore, 50);
  assert.equal(report.authorAttribution.u1.largePasteCount, 1);
});

test('content under 10 characters throws a 400 error', async () => {
  await assert.rejects(analyzeSubmission({ text: 'too short' }), (err) => err.status === 400);
});

test('with useAi false no service is called, even when one is set up', async () => {
  const real = axios.defaults.adapter;
  let calls = 0;
  axios.defaults.adapter = async () => { calls += 1; throw new Error('no network in tests'); };
  process.env.HF_API_KEY = 'test-key';
  try {
    const { report } = await analyzeSubmission({ text: TEXT }, { useAi: false });
    assert.equal(calls, 0);
    assert.equal(report.aiEvaluation, 'unavailable');
    assert.equal(report.suggestedGrade, null);
    assert.equal(report.scores.aiUsageScore, undefined);
  } finally {
    axios.defaults.adapter = real;
    delete process.env.HF_API_KEY;
  }
});
