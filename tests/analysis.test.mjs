import test from 'node:test';
import assert from 'node:assert/strict';
import {analyze, markdown, pageFor, watchSignals} from '../src/analysis.mjs';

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

test('late conflicts retract only the affected live cache drop', () => {
  const high = ['model',1000,4000,0], low = ['model',4500,500,0];
  const session = make(high,low,high,low);
  const alerts = watchSignals(make(high),session,9000);
  assert.deepEqual(alerts.map(a=>a.kind),['cache','budget','cache']);
  for (const index of [0,1]) {
    const revised = make(high,low,high,low);
    revised.calls[index].cacheUnknown = true;
    assert.deepEqual(watchSignals(session,revised,9000,alerts),alerts.slice(1));
  }
  assert.deepEqual(watchSignals(session,session,9000,alerts),alerts);
});

test('late fragments refresh live ranges and counts, then retract unsupported alerts', () => {
  const wait = ['wait',100,0,0], large = ['wait',10000,0,0];
  const three = make(wait,wait,wait);
  const first = watchSignals(make(wait),three,9000);
  const four = make(wait,wait,wait,large);
  const alerts = watchSignals(three,four,9000,first);
  assert.deepEqual(alerts, [
    {kind:'wait',start:0,end:3,tokens:10300},
    {kind:'spike',start:3,end:3,tokens:10000},
    {kind:'budget',end:3,limit:9000,tokens:10300}
  ]);
  const revised = make(wait,['mixed',100,0,0],wait,['wait',9500,0,0]);
  const kept = watchSignals(four,revised,12000,alerts);
  assert.deepEqual(kept, [
    {kind:'spike',start:3,end:3,tokens:9500},
    {kind:'budget',end:3,limit:9000,tokens:9800}
  ]);
  const corrected = make(wait,['mixed',100,0,0],wait,wait);
  assert.deepEqual(watchSignals(revised,corrected,12000,kept),[]);
  assert.deepEqual(watchSignals(corrected,revised,9000,[]),kept);
});

const usage = (...totals) => make(...totals.map(n=>['model',n,0,0]));

test('a late fragment can create an earlier spike without replaying a baseline spike', () => {
  const before = usage(101,101,101,101,101,101,5000);
  const after = usage(101,101,101,4200,101,101,5000);
  const alerts = watchSignals(before,after,0);
  assert.deepEqual(alerts,[{kind:'spike',start:3,end:3,tokens:4200}]);
  assert.deepEqual(watchSignals(after,after,0,alerts),alerts);
  assert.deepEqual(watchSignals(after,after,0),[]);
  assert.deepEqual(watchSignals(after,before,0,alerts),[]);
});

test('a revised median can turn an unchanged call into a spike up to five calls later', () => {
  for (const middle of [[3000,100],[3000,3000,100],[3000,3000,100,100]]) {
    const before = usage(3000,...middle,4096,100,100);
    const after = usage(100,...middle,4096,100,100);
    const index = middle.length + 1;
    const alerts = watchSignals(before,after,0);
    assert.deepEqual(alerts,[{kind:'spike',start:index,end:index,tokens:4096}]);
    assert.deepEqual(watchSignals(after,before,0,alerts),[]);
  }
});

test('refreshing the six latest alerts never brings back baseline or evicted findings', () => {
  const drops = n => make(...Array(n).fill([['model',1000,4000,0],['model',4500,500,0]]).flat());
  const session = drops(9);
  const visible = watchSignals(drops(1),session,0);
  assert.deepEqual(visible.map(a=>a.start),[6,8,10,12,14,16]);
  const revised = drops(9);
  revised.calls[16].cacheUnknown = true;
  assert.deepEqual(watchSignals(session,revised,0,visible),visible.slice(0,-1));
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
