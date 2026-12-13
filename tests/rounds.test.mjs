import test from 'node:test';
import assert from 'node:assert/strict';
import * as pair from '../src/compare.mjs';

const run = (n, seconds, cached=0, provider='Codex') => ({pass:true,seconds,
  sessions:[{provider,calls:1,total:n,output:0,cached,fresh:n-cached,waits:0,elapsedMs:null}]});
const round = (x,y,t,u,c=0,d=0)=>pair.compareRuns(run(x,t,c),run(y,u,d),true);
const three = [round(40,60,9,6,10,50),round(80,80,2,2),round(1000,200,7,8)];

test('subsecond differences survive manual timing and even medians', () => {
  const s = pair.seriesStats([round(10,20,'1.001','1.010'),round(30,40,'1.002','1.005')]);
  assert.deepEqual(s.measured.median,[1001.5,1007.5]);
  assert.equal(s.measured.wins[0],2);
  assert.equal(pair.seriesStats([round(1,2,'1.0001',1)]).measured.n,0);
  assert.equal(pair.seriesStats([round(1,2,'0.001',1)]).measured.n,1);
});

test('paired metrics use independent medians and count ties in the win rate denominator', () => {
  const s = pair.seriesStats(three);
  assert.deepEqual(s.total,{n:3,median:[80,80],wins:[1,1],rates:[33.3,33.3],ties:1});
  assert.deepEqual(s.excluding.wins,[0,2]);
  assert.deepEqual(s.measured.median,[7000,6000]);
  assert.deepEqual(s.measured.wins,[1,1]);
  assert.deepEqual(s.span.median,[null,null]);
  assert.deepEqual(s.span.rates,[null,null]);
  const even = pair.seriesStats([round(1,2),round(6,4)]);
  assert.deepEqual(even.total.median,[3.5,3]);
  assert.equal(even.measured.n,0);
});

test('unaccepted, conflicted and cross-provider pairs never enter the summary', () => {
  for (const bad of [pair.compareRuns(run(20),run(10),false),
    pair.compareRuns({...run(5),pass:false},run(30),true),
    pair.compareRuns(run(10),run(10,null,0,'Claude Code'),true),
    pair.compareRuns({pass:true,sessions:[{...run(8).sessions[0],incomplete:true}]},run(50),true)]) {
    assert.throws(()=>pair.seriesStats([three[0],bad]),/INELIGIBLE/);
  }
  const other = run(70,null,0,'Claude Code');
  assert.throws(()=>pair.seriesStats([three[0],pair.compareRuns(other,other,true)]),/PROVIDER/);
});

test('time has separate cohorts and reports omit keys, raw data and invented winners', () => {
  const log = run(10);
  log.sessions[0].elapsedMs = 1001;
  const missing = round(30,80,null,1);
  const list = [three[0],missing,{...pair.compareRuns(log,log,true),keys:['PRIVATE']}];
  const s = pair.seriesStats(list);
  assert.equal(s.total.n,3);
  assert.equal(s.measured.n,1);
  assert.equal(s.span.n,1);
  assert.equal(s.span.ties,1);
  assert.equal(s.noTime,1);
  for (const lang of ['zh','en']) {
    const md = pair.seriesMarkdown(list,lang,true);
    assert.match(md,lang === 'zh' ? /中位数/ : /Median/);
    assert.match(md,/66\.7%/);
    assert.doesNotMatch(md,/PRIVATE|Aegis|Superpowers|NaN|undefined|Infinity/);
  }
});
