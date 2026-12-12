import test from 'node:test';
import assert from 'node:assert/strict';
import {parseLog} from '../src/parse.mjs';
import {analyze, describe, diagnosticsText, markdown} from '../src/analysis.mjs';

const read = (...rows) => parseLog(rows.map(r => JSON.stringify(r)).join('\n'));
const u = (input_tokens, output_tokens = 1) => ({input_tokens, output_tokens});
const zero = u(0,0);
const snap = (total_token_usage, last_token_usage) => ({type:'event_msg',
  payload:{type:'token_count',info:{total_token_usage,last_token_usage}}});
const raw = id => ({type:'token_usage_record',payload:{response_id:id, usage:u(10)}});
const fragment = (id, name, usage) => ({type:'assistant', requestId:'x', message:{id,usage,
  content:name ? [{type:'tool_use',name}] : []}});
const ids = ['a','b','c'];

test('Claude tools preceding or following usage survive blank and zero fragments', () => {
  const s = read(...ids.flatMap(id => [fragment(id,'Wait'), fragment(id,null,u(10,0)), fragment(id,null,zero)]));
  assert.deepEqual(s.calls.map(c=>c.action), ['wait','wait','wait']);
  assert.equal(analyze(s).totals.total,30);
  const m = read(...ids.flatMap(id => [fragment(id,'Wait',u(10)),fragment(id,'Bash')]));
  assert.deepEqual(m.calls.map(c=>c.action), ['mixed','mixed','mixed']);
  assert.equal(analyze(m).issues.length,1);
});

test('empty last counts use totals and an oversized last count cannot exceed a measured delta', () => {
  for (const value of [zero,u(100)]) {
    const s = read(snap(u(100)), snap(u(130,2),value), snap(u(160,3)));
    assert.equal(analyze(s).totals.total,163);
    if (value !== zero) assert.equal(s.diagnostics.conflicts,1);
  }
  assert.equal(read(snap(u(100),zero)).calls[0].fresh,100);
});

test('first cumulative snapshot reconciles prior usage while equal successive calls still count', () => {
  const s = read(snap(undefined,u(10)),snap(u(10),u(10)),snap(u(20,2),u(10)));
  assert.equal(analyze(s).totals.total,22);
  assert.equal(s.diagnostics.conflicts,1);
  const t = read(snap(undefined,u(10)),snap(u(20,2),u(10)));
  assert.equal(analyze(t).totals.total,22);
  assert.equal(t.diagnostics.conflicts,0);
});

test('custom tools and searches do not count as wait-only calls', () => {
  const item = (type,name) => ({type:'response_item',payload:{type,name}});
  for (const actions of [[item('custom_tool_call','wait')],
    [item('function_call','wait_agent'),item('web_search_call')]]) {
    const s = read(...ids.flatMap(id => [...actions, raw(id)]));
    assert.equal(analyze(s).issues.length,1);
  }
});

test('bad snapshot counts once and alternate anomalies remain visible without altering totals', () => {
  const rows = [snap(u(100)), snap(u(-1)), snap(u(20))];
  const s = read(...rows);
  assert.equal(s.diagnostics.invalid,1);
  const both = read(...rows,raw('a'));
  assert.equal(analyze(both).totals.total,11);
  assert.equal(both.diagnostics.alternateInvalid,1);
  assert.equal(both.diagnostics.alternateResets,1);
  for (const lang of ['en','zh']) {
    const label = diagnosticsText(both,lang);
    assert.ok(markdown(both,lang).includes(label));
    assert.match(label,lang === 'en' ? /Invalid snapshots × 1.*Snapshot resets × 1/ : /无效快照 × 1.*快照重置 × 1/);
  }
});

test('interleaved messages use the full ordered line range in the UI and report', () => {
  const s = read(...ids.map(id => fragment(id,'Wait',u(10))),fragment('a',null,u(10,2)));
  const issue = analyze(s).issues.find(i => i.kind === 'wait');
  for (const lang of ['en','zh']) {
    assert.match(describe(issue,s.calls,lang).reference,/2-4/);
    assert.match(markdown(s,lang),/2-4/);
  }
});
