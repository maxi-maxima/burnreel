import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLog } from '../src/parse.mjs';

const log = (...rows) => rows.map(row => JSON.stringify(row)).join('\r\n');
const usage = (input_tokens, cached_input_tokens, output_tokens) =>
  ({input_tokens, cached_input_tokens, output_tokens, reasoning_output_tokens: 2});
const record = (response_id, u) => ({type:'token_usage_record', payload:{response_id, usage:u}});
const snapshot = (total_token_usage, last_token_usage) =>
  ({type:'event_msg', payload:{type:'token_count',info:{total_token_usage,last_token_usage}}});
const tool = (name, args) => ({type:'response_item', payload:{
  type:'function_call', name, arguments: JSON.stringify(args)
}});
const claude = (id, output, content = []) => ({
  type:'assistant', requestId:'PRIVATE', message:{id,content, usage:{
    input_tokens:10, cache_read_input_tokens:40, cache_creation_input_tokens:5, output_tokens:output
  }}
});

test('Codex prefers per-response usage to the snapshot stream and drops replays', () => {
  const u = usage(100, 70, 8);
  const r = record('PRIVATE', u);
  const s = parseLog(log(tool('write_stdin',{chars:''}), r, snapshot(u,u), r));
  assert.equal(s.source,'records');
  assert.deepEqual(s.calls,[{line:2, fresh:30, cached:70, output:8, action:'wait'}]);
  assert.equal(s.diagnostics.duplicates,1);
  assert.equal(s.diagnostics.alternate,1);
  assert.doesNotMatch(JSON.stringify(s), /PRIVATE/);
});

test('snapshot deltas skip unchanged totals, last-only records count, resets are marked', () => {
  const a = usage(300,20,10), b = usage(400,90,30);
  const s = parseLog('\ufeff'+log(snapshot(a),snapshot(a,a),snapshot(b),snapshot(a),snapshot(undefined,a)));
  assert.equal(s.source,'snapshots');
  assert.deepEqual(s.calls.map(c=>[c.line,c.fresh,c.cached,c.output]),[[1,280,20,10],[3,30,70,20],[5,280,20,10]]);
  assert.equal(s.diagnostics.resets,1);
  assert.equal(s.diagnostics.duplicates,1);
});

test('a last-usage value covers only that call in a partial transcript', () => {
  const s = parseLog(log(snapshot(usage(91000,1100,1550),usage(100,60,12))));
  assert.equal(s.calls[0].fresh,40);
});

test('a last-only row between totals must not make the next total count everything again', () => {
  const s = parseLog(log(snapshot(usage(100,60,8)),snapshot(undefined,usage(40,15,4)),
    snapshot(usage(180,100,16)),snapshot(usage(180,100,16))));
  assert.deepEqual(s.calls.map(c => c.fresh + c.cached + c.output), [108,44,44]);
  assert.equal(s.diagnostics.duplicates,1);
});

test('a missing initial baseline cannot attribute an entire history to one later call', () => {
  const s = parseLog(log(snapshot(undefined,usage(10,5,1)),snapshot(usage(98000,1200,1100)),
    snapshot(usage(98020,1200,1102))));
  assert.deepEqual(s.calls.map(c => c.fresh + c.cached + c.output), [11,22]);
  assert.equal(s.diagnostics.resets,1);
});

test('Claude split responses keep the latest counts, include cache creation and discard contents', () => {
  const s = parseLog(log(claude('PRIVATE',1,[{type:'tool_use',name:'Read',input:{file_path:'PRIVATE'}}]),
    claude('PRIVATE',9,[{type:'text',text:'PRIVATE'}]),claude('other',3)));
  assert.equal(s.provider,'Claude Code');
  assert.equal(s.calls.length,2);
  assert.deepEqual(s.calls[0],{line:2,fresh:15,cached:40,output:9,action:'read'});
  assert.doesNotMatch(JSON.stringify(s),/PRIVATE/);
});

test('only wait tools with clear intent count as polls', () => {
  const tools = [tool('write_stdin',{chars:'y'}), tool('write_stdin',{}),
    tool('wait',{cell_id:1}),tool('PRIVATE',{}),tool('write_stdin',{chars:''})];
  const s = parseLog(log(...tools.flatMap((t,i)=>[t,record(String(i),usage(6,4,2))]),
    tool('wait',{}),tool('exec_command',{cmd:'PRIVATE'}),record('x',usage(8,2,1))));
  assert.deepEqual(s.calls.map(c=>c.action),['shell','shell','wait','tool','wait','mixed']);
  assert.doesNotMatch(JSON.stringify(s),/PRIVATE/);
});

test('bad rows are reported, valid lines survive with true line numbers', () => {
  const s = parseLog('bad\n\n' + log(null,{},record('m',usage(8,10,3)),record('n',usage(-5,0,0)),
    record('p',usage('9',0,1)), record('q',usage(20,4,1))));
  assert.equal(s.calls.length,1);
  assert.equal(s.calls[0].line,8);
  assert.equal(s.diagnostics.invalid,4);
});

test('comparison uses every nonblank line in order without changing source line numbers', () => {
  const first = JSON.stringify(record('a  文',usage(40,10,5)));
  const second = JSON.stringify(record('b',usage(60,0,3)));
  const text = '\ufeff\t'+first+'  \r\n \n{bad}\r\n'+second+'\n';
  const lines = [];
  const session = parseLog(text,line=>lines.push(line));
  assert.deepEqual(lines,[first,'{bad}',second]);
  assert.deepEqual(session,parseLog(text));
  assert.deepEqual(session.calls.map(c=>c.line),[1,4]);
  assert.equal(session.diagnostics.invalid,1);
  assert.doesNotMatch(JSON.stringify(session),/文|bad/);
});

test('only counted, identified usage can establish a shared opening in Compare', () => {
  const u = usage(40,10,5);
  const cases = [
    [snapshot(u),record('',u),record('  ',u),record('zero',usage(0,0,0)),record('bad',{}),record('r',u)],
    [claude('',1),claude('  ',1),{type:'assistant',message:{id:'m',content:[{type:'tool_use',name:'Wait'}]}},claude('m',1)]
  ];
  for (const rows of cases) {
    const text = 'malformed\n'+log(...rows);
    const marks = [];
    const session = parseLog(text,(line,identified)=>marks.push(identified));
    assert.deepEqual(marks,[...rows.map(()=>false),true]);
    assert.deepEqual(session,parseLog(text));
  }
});

test('unsupported, mixed and overly long input fails safely', () => {
  assert.throws(()=>parseLog('  \n'),/EMPTY/);
  assert.throws(()=>parseLog('PRIVATE'),/UNSUPPORTED/);
  assert.throws(()=>parseLog(log(record('r',usage(2,0,1)),claude('m',1))),/MIXED/);
  assert.throws(()=>parseLog('x'.repeat(4194305)),/LINE_LIMIT/);
  assert.throws(()=>parseLog('x'.repeat(67108865)),/SIZE_LIMIT/);
  assert.throws(()=>parseLog((log(snapshot(undefined,usage(8,0,2)))+'\n').repeat(50001)),/CALL_LIMIT/);
});
