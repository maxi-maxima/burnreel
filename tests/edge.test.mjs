import test from 'node:test';
import assert from 'node:assert/strict';
import {parseLog} from '../src/parse.mjs';
import {analyze, describe, diagnosticsText, markdown} from '../src/analysis.mjs';

const read = (...rows) => parseLog(rows.map(r => JSON.stringify(r)).join('\n'));
const u = (input_tokens, output_tokens = 1) => ({input_tokens, output_tokens});
const cached = (input, output, reads) => ({...u(input,output), cached_input_tokens:reads});
const zero = u(0,0);
const snap = (total_token_usage, last_token_usage) => ({type:'event_msg',
  payload:{type:'token_count',info:{total_token_usage,last_token_usage}}});
const raw = (id, usage = u(10)) => ({type:'token_usage_record',payload:{response_id:id, usage}});
const fragment = (id, name, usage) => ({type:'assistant', requestId:'x', message:{id,usage,
  content:name ? [{type:'tool_use',name}] : []}});
const ids = ['a','b','c'];

test('blank Codex response IDs cannot suppress calls or create replay conflicts', () => {
  for (const id of [undefined,null,'',' ','\t','\u3000',' \t\u00a0']) {
    const first = raw(id,cached(90,10,20));
    const s = read(first,first,raw(id,cached(110,10,20)));
    assert.deepEqual(s.calls.map(c=>c.line),[1,2,3]);
    assert.equal(s.diagnostics.duplicates,0);
    assert.equal(s.diagnostics.conflicts,0);
    assert.match(markdown(s,'en'),/Total 320 tokens/);
    assert.match(markdown(s,'zh'),/总计 320 tokens/);
  }
  // Nonblank IDs are opaque. Only an exact match identifies a replay.
  const named = read(raw('a'),raw(' a '),raw(' a '));
  assert.deepEqual(named.calls.map(c=>c.line),[1,2]);
  assert.equal(named.diagnostics.duplicates,1);
});

test('Codex replays report conflicting counters without replacing or recounting the first response', () => {
  const first = raw('PRIVATE',cached(90,10,30));
  for (const other of [cached(190,10,30), cached(90,11,30), cached(89,11,30), cached(90,10,31)]) {
    const s = read(first,raw('b'),raw('PRIVATE',other),first);
    assert.deepEqual(s.calls.map(c=>[c.line,c.fresh,c.cached,c.output]),[[1,60,30,10],[2,10,0,1]]);
    assert.equal(s.diagnostics.duplicates,2);
    assert.equal(s.diagnostics.conflicts,1);
    assert.match(markdown(s,'en'),/Counter conflicts × 1/);
    assert.match(markdown(s,'zh'),/计数冲突 × 1/);
    assert.doesNotMatch(JSON.stringify(s)+markdown(s,'en'),/PRIVATE/);
  }
  const same = read(raw('a',zero),raw('a'),raw('a',cached(10,1,0)),raw('a',zero),raw('b'));
  assert.equal(same.calls.length,2);
  assert.equal(same.diagnostics.duplicates,1);
  assert.equal(same.diagnostics.conflicts,0);
});

test('disputed Codex inputs cannot establish a cache drop, but output-only changes do not affect it', () => {
  const high = raw('a',cached(5000,10,4500)), low = raw('b',cached(5000,10,0));
  const hasDrop = replay => analyze(read(high,low,replay)).issues.some(i=>i.kind==='cache');
  assert.equal(hasDrop(raw('a',cached(9000,10,4500))),false);
  assert.equal(hasDrop(raw('b',cached(5000,10,4500))),false);
  assert.equal(hasDrop(raw('b',cached(5000,11,0))),true);
  assert.equal(hasDrop(high),true);
});

test('Claude tools preceding or following usage survive blank and zero fragments', () => {
  const s = read(...ids.flatMap(id => [fragment(id,'Wait'), fragment(id,null,u(10,0)), fragment(id,null,zero)]));
  assert.deepEqual(s.calls.map(c=>c.action), ['wait','wait','wait']);
  assert.equal(analyze(s).totals.total,30);
  const m = read(...ids.flatMap(id => [fragment(id,'Wait',u(10)),fragment(id,'Bash')]));
  assert.deepEqual(m.calls.map(c=>c.action), ['mixed','mixed','mixed']);
  assert.equal(analyze(m).issues.length,1);
});

test('Claude split replies keep one call when only some fragments have a request ID', () => {
  const named = fragment('PRIVATE','Wait',u(90,10));
  for (const requestId of [undefined,null,'',' \t']) {
    const missing = {...fragment('PRIVATE','Read',u(90,30)),requestId};
    for (const [first,last,line] of [[named,missing,3],[missing,named,1]]) {
      const s = read(first,fragment('other',null,u(10)),last);
      assert.deepEqual(s.calls,[
        {line,fresh:90,cached:0,output:30,action:'mixed'},
        {line:2,fresh:10,cached:0,output:1,action:'model'}
      ]);
      assert.equal(s.diagnostics.duplicates,1);
      assert.equal(s.diagnostics.conflicts,0);
      assert.doesNotMatch(JSON.stringify(s)+markdown(s,'zh'),/PRIVATE/);
    }
  }
  const noId = (name,usage) => ({...fragment('PRIVATE',name,usage),requestId:undefined});
  const tie = read(named,noId('Wait',u(100,10)),named,noId(null,zero));
  assert.deepEqual(tie.calls,[{line:3,fresh:90,cached:0,output:10,action:'wait'}]);
  assert.equal(tie.diagnostics.duplicates,2);
  for (const rows of [[noId('Read'),named],[named,noId('Read',zero)],
      [fragment('PRIVATE','Wait'),noId('Read',u(90,10))]]) {
    assert.equal(read(...rows).calls[0].action,'mixed');
  }
});

test('Claude request matching never guesses between distinct requests or unnamed messages', () => {
  const a = fragment('PRIVATE','Wait',u(90,10));
  const b = {...a,requestId:'PRIVATE-b'};
  const missing = {...a,requestId:undefined};
  const separate = read(a,b,a,b);
  assert.equal(separate.calls.length,2);
  assert.equal(separate.diagnostics.conflicts,0);
  for (const rows of [[a,b,missing],[missing,a,b],[a,missing,b]]) {
    const s = read(...rows,missing);
    assert.equal(s.diagnostics.conflicts,1);
    assert.equal(s.calls.length,3);
    assert.match(markdown(s,'en'),/Counter conflicts × 1/);
    assert.doesNotMatch(JSON.stringify(s)+markdown(s,'zh'),/PRIVATE/);
  }
  for (const id of [undefined,'','   ']) {
    const row = fragment(id,null,u(90,10));
    assert.equal(read(row,row).calls.length,2);
  }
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

test('Codex cache-only changes cannot replay a call or shift the next delta', () => {
  const first = cached(100,10,60);
  for (const repeat of [cached(100,10,55), cached(100,10,65), u(100,10)]) {
    const rows = [snap(first,first), snap(repeat,repeat), snap(cached(130,13,70))];
    const s = read(...rows);
    assert.deepEqual(s.calls.map(c => [c.line,c.fresh,c.cached,c.output]), [[1,40,60,10],[3,20,10,3]]);
    assert.equal(s.diagnostics.duplicates,1);
    assert.equal(s.diagnostics.conflicts,1);
    assert.equal(s.diagnostics.resets,0);
    assert.match(markdown(s,'en'), /Total 143 tokens/);
    assert.match(markdown(s,'zh'), /总计 143 tokens/);
    const both = read(...rows,raw('a'));
    assert.equal(analyze(both).totals.total,11);
    assert.equal(both.diagnostics.alternateConflicts,1);
    assert.equal(both.diagnostics.alternateResets,0);
  }
});

test('an inconsistent cache split cannot erase growth or exceed the input and output deltas', () => {
  const first = snap(cached(100,10,60));
  for (const last of [undefined, cached(80,3,10), cached(20,4,10)]) {
    const s = read(first, snap(cached(130,13,10),last), snap(cached(150,15,20)));
    assert.deepEqual(analyze(s).totals, {fresh:80,cached:70,output:15,total:165});
    assert.equal(s.diagnostics.conflicts,1);
    assert.equal(s.diagnostics.resets,0);
  }
  const valid = read(first, snap(cached(130,13,95),cached(25,3,10)));
  assert.deepEqual(analyze(valid).totals, {fresh:55,cached:70,output:13,total:138});
  const reset = read(first, snap(cached(20,3,10),cached(20,3,10)));
  assert.equal(reset.diagnostics.resets,1);
  assert.equal(analyze(reset).totals.total,133);
});

test('a missing cache breakdown on growing totals does not manufacture a cache drop', () => {
  for (const last of [undefined, u(5000,10), cached(5000,10,0)]) {
    const s = read(snap(cached(5000,10,4500)), snap(u(10000,20),last), snap(cached(15000,30,9000)));
    assert.equal(analyze(s).totals.total,15030);
    assert.equal(s.diagnostics.conflicts,2);
    // Only an explicit zero on the last call confirms that reads actually dropped.
    assert.equal(analyze(s).issues.some(i => i.kind === 'cache'),last?.cached_input_tokens === 0);
  }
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
