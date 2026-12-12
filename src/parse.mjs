// This entire module also runs in an isolated browser worker. No raw fields leave it.
const MiB = 1024 * 1024;
const MAX_CALLS = 50_000;
const encoder = new TextEncoder();
const isCount = n => Number.isSafeInteger(n) && n >= 0 && n <= 10_000_000_000;

function normalize(raw, claude = false) {
  if (!raw) return null;
  const {input_tokens: input, output_tokens: output} = raw;
  const cached = (claude ? raw.cache_read_input_tokens : raw.cached_input_tokens) ?? 0;
  const writes = claude ? raw.cache_creation_input_tokens ?? 0 : 0;
  if (![input, output, cached, writes].every(isCount) || (!claude && cached > input)) return null;
  const fresh = claude ? input + writes : input - cached;
  return {fresh, cached, output};
}

function actionFor(name, args) {
  if (name === 'write_stdin') {
    if (typeof args === 'string') {
      try { args = JSON.parse(args); } catch { return 'shell'; }
    }
    return args?.chars === '' ? 'wait' : 'shell';
  }
  switch (name) {
    case 'wait': case 'wait_agent': case 'Wait': return 'wait';
    case 'Bash': case 'exec_command': case 'shell': case 'shell_command': return 'shell';
    case 'Read': case 'Grep': case 'Glob': case 'read_file': return 'read';
    case 'Edit': case 'Write': case 'MultiEdit': case 'apply_patch': return 'edit';
    default: return 'tool';
  }
}

function combine(a, b) {
  if (!a || a === 'model') return b;
  return b === 'model' || a === b ? a : 'mixed';
}

function stream() {
  return {calls: [], pending: 'model', seen: new Map(), duplicates: 0, invalid: 0, resets: 0};
}

function add(group, counts, line, key) {
  const action = group.pending;
  group.pending = 'model';
  if (!counts) {
    group.invalid++;
    return;
  }
  if (counts.fresh + counts.cached + counts.output === 0) return;
  if (key && group.seen.has(key)) {
    group.duplicates++;
    return;
  }
  if (group.calls.length >= MAX_CALLS) throw new Error('CALL_LIMIT');
  const call = {line, ...counts, action};
  group.calls.push(call);
  if (key) group.seen.set(key, call);
}

function snapshot(group, info, line) {
  if (!info) return; // Rate-limit-only update.
  const current = normalize(info.total_token_usage);
  const previous = group.previous;
  const last = normalize(info.last_token_usage);
  if (!current) {
    if (info.total_token_usage != null) group.invalid++;
    // Advance a known baseline for rows that only report their last call.
    // Otherwise the next cumulative total would include those calls again.
    if (last && previous) {
      group.previous = {
        fresh: previous.fresh + last.fresh,
        cached: previous.cached + last.cached,
        output: previous.output + last.output
      };
    }
    add(group, last, line);
    return;
  }
  group.previous = current;
  if (info.last_token_usage != null && !last) group.invalid++;
  if (!previous && group.calls.length && !last) {
    group.resets++;
    group.pending = 'model';
    return;
  }
  let delta = current;
  if (previous) {
    delta = {
      fresh: current.fresh - previous.fresh,
      cached: current.cached - previous.cached,
      output: current.output - previous.output
    };
    if (Object.values(delta).every(n => n === 0)) {
      group.duplicates++;
      return;
    }
    if (Object.values(delta).some(n => n < 0)) {
      group.resets++;
      group.pending = 'model';
      if (!last) return; // Rebase the counter without attributing a full total to one call.
    }
  }
  add(group, last ?? delta, line);
}

function readClaude(group, row, line) {
  const {message} = row;
  if (!message?.usage) return;
  let action = 'model';
  if (Array.isArray(message.content)) {
    for (const block of message.content) {
      if (block?.type === 'tool_use') action = combine(action, actionFor(block.name, block.input));
    }
  }
  const counts = normalize(message.usage, true);
  const id = typeof message.id === 'string' && message.id;
  const key = id && JSON.stringify([id, typeof row.requestId === 'string' ? row.requestId : '']);
  const previous = key && group.seen.get(key);
  if (previous && counts) {
    group.duplicates++;
    previous.action = combine(previous.action, action);
    // Streaming fragments may repeat earlier counters. Prefer the most complete observation.
    if (counts.output >= previous.output) Object.assign(previous, counts, {line});
    return;
  }
  group.pending = action;
  add(group, counts, line, key);
}

export function parseLog(text) {
  if (text.length > 64 * MiB || encoder.encode(text).length > 64 * MiB) throw new Error('SIZE_LIMIT');
  const records = stream(), snapshots = stream(), claude = stream();
  let invalid = 0, line = 0, nonempty = 0;
  // Walking delimiters avoids allocating one array entry per newline in large files.
  for (let start = 0; start < text.length;) {
    const next = text.indexOf('\n', start);
    const end = next < 0 ? text.length : next;
    const raw = text.slice(start, end);
    start = end + 1;
    line++;
    if (raw.length > 4 * MiB || (raw.length > MiB && encoder.encode(raw).length > 4 * MiB)) {
      throw new Error('LINE_LIMIT');
    }
    if (!raw.trim()) continue;
    nonempty++;
    let row;
    try { row = JSON.parse(raw.trim()); } catch { invalid++; continue; }
    const p = row?.payload;
    if (row?.type === 'assistant') {
      readClaude(claude, row, line);
    } else if (row?.type === 'response_item' && ['function_call','custom_tool_call'].includes(p?.type)) {
      const category = actionFor(p.name, p.arguments);
      for (const group of [records, snapshots]) group.pending = combine(group.pending, category);
    } else if (row?.type === 'token_usage_record') {
      const id = typeof p?.response_id === 'string' && p.response_id;
      add(records, normalize(p?.usage), line, id);
    } else if (row?.type === 'event_msg' && p?.type === 'token_count') {
      snapshot(snapshots, p.info, line);
    }
  }
  if (!nonempty) throw new Error('EMPTY');
  if (claude.calls.length && (records.calls.length || snapshots.calls.length)) throw new Error('MIXED');
  const chosen = records.calls.length ? records : claude.calls.length ? claude : snapshots;
  if (!chosen.calls.length) throw new Error('UNSUPPORTED');
  const {calls, duplicates, resets} = chosen;
  return {
    provider: chosen === claude ? 'Claude Code' : 'Codex',
    source: chosen === claude ? 'messages' : chosen === records ? 'records' : 'snapshots',
    calls,
    diagnostics: {
      invalid: invalid + chosen.invalid + (chosen === snapshots ? records.invalid : 0),
      duplicates, resets, alternate: chosen === records ? snapshots.calls.length : 0
    }
  };
}
