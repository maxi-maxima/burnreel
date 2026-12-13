import test from 'node:test';
import assert from 'node:assert/strict';
import {compareRuns,comparisonView,compareMarkdown,seriesStats,seriesMarkdown} from '../src/compare.mjs';

const run = (total,q,fail=false)=>({pass:!fail,fail,seconds:5,quality:q,
  sessions:[{provider:'Codex',total,fresh:total,cached:0,output:0,calls:1,waits:0}]});
const q = (defects,rework,missing,requirements=10)=>({defects,rework,missing,requirements});
const pair = (a,b,failed=false)=>compareRuns(run(10,a,failed),run(20,b),true);

test('quality is optional, missing measurements are not perfect scores',()=>{
  const blank = pair();
  const good = pair(q(0,0,0),q(1,1,1));
  assert.equal(seriesStats([blank,good]).defects.n,1);
  assert.equal(seriesStats([blank,good]).total.n,2);
  const args = [run(1,q(0,0,0)),run(2,q(2,1,2)),true,'zh'];
  assert.match(compareMarkdown(...args),/2\/10.*20%/);
  assert.match(JSON.stringify(comparisonView(...args).rows),/返工/);
  assert.doesNotMatch(compareMarkdown(run(1),run(2),true,'en'),/Defects/);
});

test('invalid, partial or unequal checklists do not silently change denominators',()=>{
  for (const bad of [undefined,q(0,0,11),q(0,0,0,0),q(0,0,0,5),q(0,-1,0),q(1.1,0,0),q('',0,0)]) {
    assert.equal(pair(q(0,0,0),bad).reason,'quality');
  }
});

test('a partial omission rate never rounds to zero or total loss',()=>{
  const a = q(0,0,1,1000000), b = q(0,0,999999,1000000);
  const reports = [compareMarkdown(run(1,a),run(2,b),true,'en'),seriesMarkdown([pair(a,b)],'zh')];
  for (const doc of reports) {
    assert.match(doc,/1\/1000000 \(<0\.01%\)/);
    assert.match(doc,/999999\/1000000 \(>99\.99%\)/);
  }
});

test('failed deliveries keep quality evidence without earning speed or token wins',()=>{
  const a = pair(q(2,1,2),q(0,0,0),true);
  assert.equal(a.tokens,null);
  assert.equal(a.time,null);
  assert.equal(a.qualityOnly,true);
  const b = pair(q(0,0,0,2),q(0,0,1,2));
  const s = seriesStats([a,b]);
  assert.equal(s.total.n,1);
  assert.deepEqual(s.defects.median,[1,0]);
  assert.deepEqual(s.rework.wins,[0,1]);
  assert.deepEqual(s.omission.wins,[1,1]);
  assert.deepEqual(s.omission.median,[10,25]);
  for (const lang of ['en','zh']) {
    const doc = seriesMarkdown([a,b],lang);
    assert.match(doc,/2\/12.*16\.67%/);
    assert.match(doc,lang==='en'?/Failed/:/未通过/);
    assert.match(doc,lang==='en'?/Rework/:/返工/);
    assert.doesNotMatch(doc,/undefined|NaN/);
  }
  assert.throws(()=>seriesStats([compareRuns(run(1,q(1,0,0),true),run(2,q(1,0,0)),false)]),/INELIGIBLE/);
});

test('quality totals count reviewed pairs once, including explicit failures',()=>{
  const list = [pair(),pair(q(1,2,0),q(2,1,0)),pair(q(2,3,1),q(0,0,0),true)];
  const [a,b] = seriesStats(list).quality;
  assert.deepEqual([a.defects,a.rework,a.passes,a.requirements],[3,5,1,20]);
  assert.deepEqual([b.defects,b.rework,b.passes,b.requirements],[2,1,2,20]);
  assert.match(seriesMarkdown(list,'zh'),/首版缺陷合计 3 · 返工合计 5/);
  assert.match(seriesMarkdown(list,'en'),/Total initial defects 2 · Total rework rounds 1/);
});

const audited = (defects,regressions) => ({...q(defects,0,0),regressions});

test('regressions are an optional paired subset of first-delivery defects',()=>{
  const valid = audited(1,0);
  for (const bad of [q(1,0,0),audited(2,3),audited(1,-1),audited(1,0.5),audited(1,''),audited(1,NaN)]) {
    const r = pair(valid,bad);
    assert.equal(r.reason,'quality');
    assert.equal(r.tokens,null);
    assert.throws(()=>seriesStats([r]),/INELIGIBLE/);
  }
  assert.doesNotMatch(seriesMarkdown([pair(q(0,0,0),q(1,0,0))],'en'),/regression/i);
  const doc = compareMarkdown(run(1,valid),run(1,audited(2,2)),true,'zh');
  assert.match(doc,/回归缺陷数.*\| 0 \| 2 \|/);
});

test('regression counts have their own denominator and include failed reviews without double counting',()=>{
  const list = [pair(),pair(q(3,0,0),q(1,0,0)),pair(audited(2,2),audited(0,0),true),
    pair(audited(1,0),audited(0,0))];
  const stats = seriesStats(list);
  assert.equal(stats.total.n,3);
  assert.equal(stats.defects.n,3);
  assert.equal(stats.quality[0].defects,6);
  assert.deepEqual(stats.quality.map(s=>s.regressions),[2,0]);
  assert.deepEqual(stats.regressions,{n:2,median:[1,0],wins:[0,1],rates:[0,50],ties:1});
  assert.equal(seriesStats(list.slice(0,2)).quality[0].regressions,null);
  assert.match(seriesMarkdown(list,'zh'),/回归缺陷合计 2/);
  assert.match(seriesMarkdown(list,'en'),/Regressions.*50% \(1\/2\)/);
  assert.doesNotMatch(seriesMarkdown(list,'zh'),/undefined|NaN/);
  const invalid = structuredClone(list[2]);
  delete invalid.right.regressions;
  assert.throws(()=>seriesStats([invalid]),/INELIGIBLE/);
});
