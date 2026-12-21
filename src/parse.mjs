// This entire module also runs in an isolated browser worker. No raw fields leave it.
const MiB = 1024 * 1024;
const MAX_CALLS = 50_000;
const encoder = new TextEncoder();
const isCount = n => Number.isSafeInteger(n) && n >= 0 && n <= 10_000_000_000;

function eventTime(stamp) {
  if (typeof stamp !== 'string' ||
      !/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(stamp)) return NaN;
  const time = Date.parse(stamp);
  // Date.parse can silently roll an impossible date into the next month.
  const day = stamp.slice(0,10);
  if (!Number.isFinite(time) || new Date(day+'T00:00:00Z').toISOString().slice(0,10) !== day) return NaN;
  return time;
}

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
  return {calls: [], pending: 'model', seen: new Map(), duplicates: 0, invalid: 0, resets: 0, conflicts: 0};
}

function add(group, counts, line, key) {
  const action = group.pending;
  group.pending = 'model';
  if (!counts) {
    group.invalid++;
    return;
  }
  if (counts.fresh + counts.cached + counts.output === 0) return;
  const previous = key && group.seen.get(key);
  if (previous) {
    group.duplicates++;
    // Keep the first call, but don't infer a cache drop from disputed input counts.
    const inputChanged = counts.fresh !== previous.fresh || counts.cached !== previous.cached;
    if (inputChanged || counts.output !== previous.output) group.conflicts++;
    if (inputChanged) previous.cacheUnknown = true;
    return;
  }
  if (group.calls.length >= MAX_CALLS) throw new Error('CALL_LIMIT');
  const call = {line, ...counts, action};
  group.calls.push(call);
  if (key) group.seen.set(key, call);
  return true;
}

const hasUsage = value => value && (value.fresh || value.cached || value.output);
const inputOf = value => value.fresh + value.cached;
const exceeds = (a,b) => a.fresh > b.fresh || a.cached > b.cached || a.output > b.output;
const plus = (a,b) => ({fresh:a.fresh+b.fresh, cached:a.cached+b.cached, output:a.output+b.output});

function snapshot(group, info, line) {
  if (!info) return; // Rate-limit-only update.
  const current = normalize(info.total_token_usage);
  const previous = group.previous;
  const rawLast = normalize(info.last_token_usage);
  const last = hasUsage(rawLast) ? rawLast : null;
  if ((!current && !rawLast) || (info.total_token_usage != null && !current)
      || (info.last_token_usage != null && !rawLast)) group.invalid++;
  if (!current) {
    if (!last) { group.pending = 'model'; return; }
    if (previous) group.previous = plus(previous, last);
    else group.unanchored = group.unanchored ? plus(group.unanchored, last) : last;
    add(group, last, line);
    return;
  }
  // Cache reads are part of input. A changed split alone cannot advance the baseline.
  if (previous && inputOf(current) === inputOf(previous) && current.output === previous.output) {
    group.duplicates++;
    if (current.cached !== previous.cached) group.conflicts++;
    return;
  }
  group.previous = current;
  if (!previous && group.unanchored) {
    // Initial last-only rows bound what could be new in the first cumulative row.
    if (!last) group.resets++;
    else if (exceeds(plus(group.unanchored, last), current)) group.conflicts++;
    else add(group, last, line);
    group.unanchored = undefined;
    group.pending = 'model';
    return;
  }
  let delta = current;
  if (previous) {
    const input = inputOf(current) - inputOf(previous);
    const output = current.output - previous.output;
    if (input < 0 || output < 0) {
      group.resets++;
      group.pending = 'model';
      if (last && !exceeds(last,current)) add(group, last, line);
      else if (last) group.conflicts++;
      return;
    }
    const cached = current.cached - previous.cached;
    if (cached < 0 || cached > input) {
      // The totals grew, but the split is inconsistent. Only trust a last call that fits.
      group.conflicts++;
      const fits = last && inputOf(last) <= input && last.output <= output;
      const counts = fits ? last : {fresh:input, cached:0, output};
      if (!fits || info.last_token_usage.cached_input_tokens == null) counts.cacheUnknown = true;
      add(group, counts, line);
      return;
    }
    delta = {fresh:input - cached, cached, output};
  }
  if (last && exceeds(last,delta)) {
    group.conflicts++;
    add(group, delta, line);
  } else {
    add(group, last ?? delta, line);
  }
}

const identifier = value => typeof value === 'string' && value.trim() ? value : '';

// Only one named request and one missing ID can share a slot.
const claudeSlots = requests => requests.size === 2 && requests.has('') ? 1 : requests.size;

function readClaude(group, row, line) {
  const {message} = row;
  if (!message) return;
  let action = 'model';
  if (Array.isArray(message.content)) {
    for (const block of message.content) {
      if (block?.type === 'tool_use') action = combine(action, actionFor(block.name, block.input));
    }
  }
  const counts = normalize(message.usage, true);
  if (message.usage != null && !counts) group.invalid++;
  const id = identifier(message.id);
  if (!hasUsage(counts) && (!id || action === 'model')) return;

  // A numeric line key cannot collide with a message ID or another unnamed row.
  const key = id || line;
  const request = identifier(row.requestId);
  let requests = group.seen.get(key);
  if (!requests) {
    requests = new Map();
    group.seen.set(key, requests);
  }
  let part = requests.get(request);
  if (!part) {
    const before = claudeSlots(requests);
    part = {action:'model'};
    requests.set(request, part);
    group.slots += claudeSlots(requests) - before;
    if (group.slots > MAX_CALLS) throw new Error('CALL_LIMIT');
  }
  part.action = combine(part.action, action);
  if (!hasUsage(counts)) return;
  if (part.usage) {
    group.duplicates++;
    if (counts.output >= part.usage.output) part.usage = {line,...counts};
    return;
  }
  part.usage = {line,...counts};
  part.index = group.calls.length;
  group.calls.push(part);
  return true;
}

function finishClaude(group) {
  // A second named request can arrive late. Resolve missing IDs only at EOF.
  for (const requests of group.seen.values()) {
    if (requests.size < 2 || !requests.has('')) continue;
    if (requests.size > 2) {
      group.conflicts++;
      continue;
    }
    // Keep the first usage position, even if a later row wins on output.
    let [a,b] = requests.values();
    if (!a.usage || (b.usage && b.index < a.index)) [a,b] = [b,a];
    a.action = combine(a.action,b.action);
    if (!b.usage) continue;
    group.duplicates++;
    group.calls[b.index] = null;
    if (b.usage.output > a.usage.output ||
        (b.usage.output === a.usage.output && b.usage.line > a.usage.line)) {
      a.usage = b.usage;
      a.usedIndex = b.index;
    }
  }
  // Pre-merge positions survive appends even when the displayed usage line changes.
  // Keep only numeric positions for live alignment, with null for a hidden fragment.
  if (group.calls.includes(null)) {
    group.usageSlots = group.calls.map(part => part && (part.usedIndex ?? part.index));
  }
  group.calls = group.calls.filter(Boolean).map(({usage,action}) => ({...usage,action}));
}

export function parseLog(text, onLine) {
  if (text.length > 64 * MiB || encoder.encode(text).length > 64 * MiB) throw new Error('SIZE_LIMIT');
  const records = stream(), snapshots = stream(), claude = {...stream(), slots:0};
  let invalid = 0, line = 0, nonempty = 0;
  let firstTime, lastTime, badClock = false, timedEnd = false;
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
    const trimmed = raw.trim();
    if (!trimmed) continue;
    nonempty++;
    let row, countedId;
    try { row = JSON.parse(trimmed); } catch {
      invalid++;
      onLine?.(trimmed,false);
      continue;
    }
    timedEnd = row?.timestamp != null;
    if (!timedEnd && nonempty === 1) badClock = true;
    if (timedEnd && !badClock) {
      const time = eventTime(row.timestamp);
      if (!Number.isFinite(time) || time < lastTime) badClock = true;
      firstTime ??= time;
      lastTime = time;
    }
    const p = row?.payload;
    if (row?.type === 'assistant') {
      if (readClaude(claude, row, line)) countedId = row.message.id;
    } else if (row?.type === 'response_item' && typeof p?.type === 'string' && p.type.endsWith('_call')) {
      const category = p.type === 'function_call' ? actionFor(p.name, p.arguments)
        : p.type === 'custom_tool_call' && p.name === 'apply_patch' ? 'edit' : 'tool';
      for (const group of [records, snapshots]) group.pending = combine(group.pending, category);
    } else if (row?.type === 'token_usage_record') {
      const id = typeof p?.response_id === 'string' && p.response_id;
      if (add(records, normalize(p?.usage), line, id)) countedId = id;
    } else if (row?.type === 'event_msg' && p?.type === 'token_count') {
      snapshot(snapshots, p.info, line);
    }
    onLine?.(trimmed,typeof countedId === 'string' && countedId.trim().length > 0);
  }
  if (!nonempty) throw new Error('EMPTY');
  if (claude.calls.length) finishClaude(claude);
  if (claude.calls.length && (records.calls.length || snapshots.calls.length)) throw new Error('MIXED');
  const chosen = records.calls.length ? records : claude.calls.length ? claude : snapshots;
  if (!chosen.calls.length) throw new Error('UNSUPPORTED');
  const {calls, duplicates, resets} = chosen;
  return {
    provider: chosen === claude ? 'Claude Code' : 'Codex',
    source: chosen === claude ? 'messages' : chosen === records ? 'records' : 'snapshots',
    elapsedMs: timedEnd && !badClock && lastTime > firstTime ? lastTime - firstTime : null,
    calls,
    ...(chosen.usageSlots && {usageSlots:chosen.usageSlots}),
    diagnostics: {
      invalid: invalid + chosen.invalid + (chosen === snapshots ? records.invalid : 0),
      duplicates, resets, conflicts: chosen.conflicts,
      alternate: chosen === records ? snapshots.calls.length : 0,
      alternateInvalid: chosen === records ? snapshots.invalid : 0,
      alternateResets: chosen === records ? snapshots.resets : 0,
      alternateConflicts: chosen === records ? snapshots.conflicts : 0
    }
  };
}
