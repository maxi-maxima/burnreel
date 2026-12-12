import test from 'node:test';
import assert from 'node:assert/strict';
import {analyze, markdown, pageFor} from '../src/analysis.mjs';

const make = (...rows) => ({
  provider: 'PRIVATE', filename: 'PRIVATE.jsonl', source: 'records',
  diagnostics: {duplicates: 2, invalid: 1, resets: 0, alternate: 0},
  calls: rows.map(([action, fresh = 10, cached = 20, output = 1], i) =>
    ({line: i * 2 + 1, fresh, cached, output, action, extra: 'PRIVATE'}))
});

test('totals include all parts once, peak and contiguous waits have inclusive ranges', () => {
  const a = analyze(make(['wait'], ['wait'], ['read'], ['wait'], ['wait'], ['wait'], ['wait'], ['mixed',100]));
  assert.deepEqual(a.totals, {fresh:170, cached:160, output:8, total:338});
  assert.equal(a.peak, 7);
  assert.deepEqual(a.issues, [
    {kind:'peak', start:7, end:7, tokens:121},
    {kind:'wait', start:3, end:6, tokens:124}
  ]);
});

test('compare similar large inputs with a drop across both thresholds', () => {
  const a = analyze(make(['model',1024,3072], ['read',6144,2048], ['wait',1,8191], ['shell',4095,0],
    ['edit',0,18000], ['model',4096,0]));
  assert.deepEqual(a.issues.filter(i => i.kind === 'cache'),
    [{kind:'cache', start:0, end:1, tokens:8193}]);
});

test('pages snap to selection and stop at the end', () => {
  assert.deepEqual(pageFor(300, 31, 32), [0,32]);
  assert.deepEqual(pageFor(300, 32, 32), [32,64]);
  assert.deepEqual(pageFor(300, 299, 32), [288,300]);
});

test('reports are bilingual, have source references and only include allowlisted data', () => {
  const session = make(['PRIVATE'], ['wait'], ['wait'], ['wait']);
  session.demo = true;
  const en = markdown(session, 'en'), zh = markdown(session, 'zh');
  assert.match(en, /Synthetic example/);
  assert.match(en, /Repeated waits/);
  assert.match(en, /lines 3-7/);
  assert.match(zh, /连续等待/);
  assert.match(zh, /124/);
  assert.doesNotMatch(en + zh, /PRIVATE/);
});
