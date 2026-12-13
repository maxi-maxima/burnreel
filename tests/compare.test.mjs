import test from 'node:test';
import assert from 'node:assert/strict';
import {parseLog} from '../src/parse.mjs';
import * as report from '../src/analysis.mjs';
import * as pair from '../src/compare.mjs';

const row = (n, timestamp) => JSON.stringify({type:'token_usage_record',timestamp,
  payload:{usage:{input_tokens:n,output_tokens:0}}});
const start = '2026-01-01T12:00:00Z', end = '2026-01-01T12:00:05.500Z';
const timed = n => parseLog(row(n/2,start)+'\n'+row(n/2,end));
const run = (n,extra = {}) => ({pass:true, ...extra,
  sessions:(extra.sessions ?? [timed(n)]).map(pair.measureFile)});

test('only an elapsed interval leaves the worker, invalid or reversed clocks stay unknown', () => {
  const s = timed(200);
  assert.equal(s.elapsedMs,5500);
  assert.doesNotMatch(JSON.stringify(s),/2026|12:00/);
  for (const times of [[start],[end,start],[start,start],[start,'bad',end],[start,end,start,end],
    [undefined,start,end],[start,end,undefined],['2026-02-29T00:00:00Z','2026-03-01T00:00:30Z']]) {
    assert.equal(parseLog(times.map(t=>row(20,t)).join('\n')).elapsedMs,null);
  }
});

test('an observed empty baseline alerts on its first batch, and the six newest signals are chronological', () => {
  const calls = [100,100,100,5000,5000,5000,11000,11000,11000,100,100,100]
    .map((fresh,i)=>({fresh,cached:0,output:0,action:i>=9?'wait':'model',line:i+1}));
  const batch = report.watchSignals({calls:calls.slice(0,3)},{calls},0);
  assert.equal(batch.at(-1).kind,'wait');
  assert.deepEqual(report.watchSignals({calls:[]},{calls:calls.slice(-3)},250).map(e=>e.kind),['wait','budget']);
});

test('a comparison keeps fixed per-file measurements without individual rows', () => {
  const sample = pair.measureFile(timed(200));
  assert.equal(sample.calls,2);
  assert.equal(sample.total,200);
  assert.equal(sample.elapsedMs,5500);
  assert.doesNotMatch(JSON.stringify(sample),/line|timestamp|action/);
});

test('a run adds child usage but not parallel wall time, with separate token and time results', () => {
  const a = run(100,{sessions:[timed(100),timed(50)], seconds:8});
  const b = run(120,{seconds:10});
  const outcome = pair.compareRuns(a,b,true);
  assert.equal(outcome.left.total,150);
  assert.equal(outcome.left.calls,4);
  assert.equal(pair.summarizeRun({...a,seconds:null}).ms,5500);
  assert.deepEqual(outcome.tokens,{side:1,difference:30,percent:20});
  assert.deepEqual(outcome.time,{side:0,difference:2000,percent:20});
  assert.equal(pair.compareRuns(a,run(120),true).time,null);
  assert.equal(pair.compareRuns(a,run(150),true).tokens.side,null);
});

test('unfinished or incompatible work cannot win, unknown elapsed time stays separate', () => {
  const a = run(200), b = run(120);
  const other = pair.measureFile({...timed(80),provider:'Claude Code'});
  for (const runB of [{...b,pass:false}, {...b,sessions:[other]},
    {...b,sessions:[pair.measureFile(timed(10)),other]}, {...b,sessions:[pair.measureFile(parseLog('BAD\n'+row(50)))]}]) {
    const result = pair.compareRuns(a,runB,true);
    assert.equal(result.tokens,null);
    assert.equal(result.time,null);
  }
  assert.equal(pair.compareRuns(a,b,false).tokens,null);
  const result = pair.compareRuns(a,{...b,sessions:[pair.measureFile(parseLog(row(120)))]},true);
  assert.equal(result.tokens.percent,40);
  assert.equal(result.time,null);
  for (const lang of ['en','zh']) {
    const text = pair.compareMarkdown(a,b,true,lang);
    assert.match(text,/40%/);
    assert.match(text,/Aegis/);
    assert.match(text,/Superpowers/);
    assert.doesNotMatch(text,/2026|PRIVATE/);
  }
});

test('watch skips history, detects new runs and budget crossings, and does not repeat a growing run', () => {
  const s = n => ({calls:Array.from({length:n},(_,i)=>({action:'wait',fresh:100,cached:0,output:0,line:i+1}))});
  assert.deepEqual(report.watchSignals(null,s(3),250),[]);
  assert.deepEqual(report.watchSignals(s(2),s(3),250).map(x=>x.kind),['wait','budget']);
  assert.deepEqual(report.watchSignals(s(3),s(4),250),[]);
  assert.deepEqual(report.watchSignals(s(4),s(4),250),[]);
  const before = s(3), after = s(5);
  after.calls[3] = {action:'model',fresh:1000,cached:4000,output:0,line:4};
  after.calls[4] = {action:'model',fresh:5000,cached:0,output:0,line:5};
  assert.deepEqual(report.watchSignals(before,after,0).map(x=>x.kind).sort(),['cache','spike','spike']);
  assert.deepEqual(report.watchSignals(after,after,0),[]);
});

test('recommendations cite observed waits, spikes and drops without copying text or promising savings', () => {
  const s = timed(200);
  const make = (fresh,cached,action,line) => ({fresh,cached,output:0,action,line,note:'PRIVATE'});
  s.calls = [1,2,3].map(i=>make(150,0,'wait',i));
  s.calls.push(make(1000,4000,'PRIVATE',4),make(5000,0,'model',5));
  for (const lang of ['en','zh']) {
    const tips = report.recommendations(s,lang);
    assert.deepEqual(tips.map(x=>x.kind).sort(),['cache','spike','wait']);
    const doc = report.markdown(s,lang);
    for (const tip of tips) assert.ok(doc.includes(tip.text));
    assert.match(doc,/450/);
    assert.match(doc,/80%.*0%/);
    assert.doesNotMatch(doc,/PRIVATE/);
  }
  const untrusted = run(100,{pass:false});
  assert.doesNotMatch(pair.compareMarkdown(run(200),untrusted,true,'en'),/Next steps/);
  assert.match(pair.compareMarkdown(run(200),run(100),true,'zh'),/优化建议.*100/);
});
