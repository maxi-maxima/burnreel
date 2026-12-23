export const sizeOf = c => c.fresh + c.output + c.cached;
export const share = c => c.cached / (c.fresh + c.cached || 1);
export const percent = ratio => Math.round(ratio * 100) + '%';

const SPIKE_WINDOW = 5;

function isSpike(calls,i) {
  if (i < 3 || sizeOf(calls[i]) < 4096) return false;
  const recent = calls.slice(Math.max(0,i-SPIKE_WINDOW),i).map(sizeOf).sort((a,b)=>a-b);
  return sizeOf(calls[i]) >= recent[Math.floor((recent.length-1)/2)] + recent[Math.floor(recent.length/2)];
}

// A second Claude request can split a previously merged reply in the middle of the file.
// Follow the group that supplied the counts if it splits, otherwise keep its first position.
function splitPositions(previous,session) {
  if (!previous.usageSlots || previous.diagnostics.conflicts === session.diagnostics.conflicts) return;
  let next = 0;
  const positions = previous.usageSlots.map((_,i) => session.usageSlots?.[i] === null ? null : next++);
  const forward = [], back = [];
  previous.usageSlots.forEach((used,i) => {
    if (used === null) return;
    const position = positions[used] ?? positions[i];
    back[position] = forward.length;
    forward.push(position);
  });
  return {forward,back};
}

export function watchSignals(previous,session,limit,visible = [],onRefresh) {
  if (!previous || previous.source !== session.source || previous.provider !== session.provider) return [];
  const old = previous.calls.length ? analyze(previous) : {issues:[],totals:{total:0}};
  const now = analyze(session);
  function budget(threshold) {
    if (now.totals.total < threshold) return;
    let sum = 0;
    const end = session.calls.findIndex(call=>(sum += sizeOf(call)) >= threshold);
    return {kind:'budget',end,limit:threshold,tokens:now.totals.total};
  }
  function spike(i) {
    if (i < session.calls.length && isSpike(session.calls,i)) {
      return {kind:'spike',start:i,end:i,tokens:sizeOf(session.calls[i])};
    }
  }
  const moved = splitPositions(previous,session);
  const current = i => moved ? moved.forward[i] : i;
  // A wait can grow from the same start. A cache drop needs the same adjacent pair.
  const key = (kind,start,end) => kind + start + (kind === 'cache' ? '-' + end : '');
  const oldKey = x => key(x.kind,current(x.start),current(x.end));
  const newKey = x => key(x.kind,x.start,x.end);
  // Refresh visible alerts without restoring earlier ones that fell off the list.
  function refresh(alert) {
    if (alert.kind === 'budget') return budget(alert.limit);
    if (alert.kind === 'spike') return spike(current(alert.start));
    const id = oldKey(alert);
    return now.issues.find(x=>newKey(x) === id);
  }
  const kept = visible.map(alert=>{
    const updated = refresh(alert);
    if (updated) onRefresh?.(alert,updated);
    return updated;
  }).filter(Boolean);
  const known = new Set(old.issues.map(oldKey));
  const events = now.issues.filter(x=>x.kind !== 'peak' && !known.has(newKey(x)));
  // A late fragment can change any call's total and the next five rolling medians.
  let recheckThrough = -1;
  for (let i = 0; i < session.calls.length; i++) {
    const j = moved ? moved.back[i] : i;
    const prior = previous.calls[j];
    if (j !== i || !prior || sizeOf(prior) !== sizeOf(session.calls[i])) recheckThrough = i + SPIKE_WINDOW;
    if (i > recheckThrough) continue;
    const event = spike(i);
    if (event && (!prior || !isSpike(previous.calls,j))) events.push(event);
  }
  const crossing = limit > 0 && old.totals.total < limit && budget(limit);
  if (crossing) events.push(crossing);
  return kept.concat(events.sort((a,b)=>a.end-b.end)).slice(-6);
}

export function analyze({calls}) {
  let peak = 0, run = 0, runTokens = 0;
  const issues = [], totals = {fresh:0, cached:0, output:0, total:0};
  calls.forEach((c, i) => {
    const n = sizeOf(c);
    totals.total += n;
    totals.fresh += c.fresh;
    totals.cached += c.cached;
    totals.output += c.output;
    if (n > sizeOf(calls[peak])) peak = i;
    if (c.action === 'wait') {
      run++;
      runTokens += n;
      if (calls[i + 1]?.action !== 'wait') {
        if (run >= 3) issues.push({kind:'wait', start:i - run + 1, end:i, tokens:runTokens});
        run = runTokens = 0;
      }
    }
    const prev = calls[i - 1];
    if (!prev) return;
    const before = prev.fresh + prev.cached, now = c.fresh + c.cached;
    if (!prev.cacheUnknown && !c.cacheUnknown
        && Math.min(before, now) >= 4096 && now >= before / 2 && now <= before * 2
        && share(prev) >= 0.75 && share(c) <= 0.25) {
      issues.push({kind:'cache', start:i - 1, end:i, tokens:n});
    }
  });
  issues.unshift({kind:'peak', start:peak, end:peak, tokens:sizeOf(calls[peak])});
  return {totals, peak, issues};
}

export function pageFor(length, selected, count) {
  const start = Math.floor(selected / count) * count;
  return [start, Math.min(length, start + count)];
}

const tips = {
  en: {
    spike: ['Usage spike', 'Check which tool output or new input made this call at least twice the recent median.'],
    peak: ['Largest call', 'Check the previous tool result and the context included in this call.'],
    wait: ['Repeated waits', 'Check for polling. If possible, wait for completion or increase the polling interval.'],
    cache: ['Cache share fell', 'Compare the model and the stable prefix. Cache expiry can also change this ratio.']
  },
  zh: {
    spike: ['用量突增', '本次用量至少是近期中位数的两倍。检查刚加入的上下文和工具输出。'],
    peak: ['用量最高', '检查上一次工具返回的内容，以及这次请求携带的上下文。'],
    wait: ['连续等待', '检查是否在反复查询进度。可以尝试等待完成通知，或延长每次查询的间隔。'],
    cache: ['缓存占比下降', '对照模型和输入开头是否改变。缓存过期也可能影响占比。']
  }
};

export function describe(issue, calls, lang) {
  const {kind, start, end, tokens} = issue;
  const [title, tip] = tips[lang][kind];
  const range = (a, b) => a === b ? String(a) : a + '-' + b;
  const span = '#' + range(start + 1, end + 1);
  let first = calls[start].line, last = first;
  for (let i = start + 1; i <= end; i++) {
    first = Math.min(first, calls[i].line);
    last = Math.max(last, calls[i].line);
  }
  const lines = range(first, last);
  const reference = lang === 'zh' ? '第 ' + lines + ' 行' : (start === end ? 'line ' : 'lines ') + lines;
  const detail = kind === 'cache'
    ? percent(share(calls[start])) + ' → ' + percent(share(calls[end]))
    : tokens.toLocaleString('en-US') + ' tokens';
  return {title, tip, span, reference, detail};
}

export function diagnosticsText(session, lang) {
  const {invalid, duplicates, alternate, resets, conflicts, alternateInvalid, alternateResets,
    alternateConflicts} = session.diagnostics;
  const labels = lang === 'zh'
    ? ['无效数据', '重复记录', '已忽略的备用快照', '累计计数重置', '计数冲突', '无效快照', '快照重置', '快照冲突']
    : ['Invalid data', 'Duplicate records', 'Alternate snapshots ignored', 'Counter resets',
      'Counter conflicts', 'Invalid snapshots', 'Snapshot resets', 'Snapshot conflicts'];
  return [invalid, duplicates, alternate, resets, conflicts, alternateInvalid, alternateResets, alternateConflicts]
    .map((n, i) => n ? labels[i] + ' × ' + n : '')
    .filter(Boolean).join(' · ');
}

export function recommendations(session,lang,summary = analyze(session)) {
  const zh = lang === 'zh', calls = session.calls, items = [];
  const wait = summary.issues.filter(i=>i.kind === 'wait').sort((a,b)=>b.tokens-a.tokens)[0];
  const drop = summary.issues.find(i=>i.kind === 'cache');
  if (wait) {
    const d = describe(wait,calls,lang);
    const n = wait.end-wait.start+1;
    items.push({kind:'wait',index:wait.end,text:d.span+' · '+d.detail+' · '+(zh
      ? '连续等待 '+n+' 次。检查轮询间隔，可改为等待完成通知。'
      : n+' consecutive waits. Increase the polling interval or wait for a completion signal.')});
  }
  if (drop) {
    const d = describe(drop,calls,lang);
    items.push({kind:'cache',index:drop.end,text:d.span+' · '+d.detail+' · '+(zh
      ? '缓存占比下降。核对模型和前缀，把不变的说明放在前面，易变内容放在末尾。'
      : 'Cache share fell. Check the model and move changing details after the stable instructions.')});
  }
  let spike = -1, highest = 0;
  for (let i=0; i<calls.length; i++) {
    if (calls[i].fresh > calls[highest].fresh) highest = i;
    if ((spike < 0 || sizeOf(calls[i]) > sizeOf(calls[spike])) && isSpike(calls,i)) spike = i;
  }
  if (spike >= 0) {
    const n = sizeOf(calls[spike]).toLocaleString('en-US');
    items.push({kind:'spike',index:spike,text:'#'+(spike+1)+' · '+n+' tokens · '+(zh
      ? '用量至少是近期中位数的两倍。检查上次工具输出，试用行号范围或只返回匹配部分。'
      : 'At least twice the recent median. Try limiting tool output to matching lines or a smaller range.')});
  } else if (calls[highest].fresh && !calls[highest].cacheUnknown) {
    const n = calls[highest].fresh.toLocaleString('en-US');
    items.push({kind:'input',index:highest,text:'#'+(highest+1)+' · '+(zh
      ? '新增输入 '+n+' Token。核对是否重复附上整份文件，尝试只提供修改段落。'
      : n+' new input tokens. Check for repeated full files and try supplying only the changed sections.')});
  }
  return items;
}

export function markdown(session, lang) {
  const {totals: t, issues} = analyze(session);
  const zh = lang === 'zh';
  const lines = ['# BurnReel', ''];
  if (session.demo) lines.push(zh ? '**模拟示例**' : '**Synthetic example**', '');
  const provider = session.provider === 'Claude Code' ? 'Claude Code' : 'Codex';
  lines.push(provider + ' · ' + session.calls.length + (zh ? ' 次调用' : ' calls'), '',
    '- ' + (zh ? '总计 ' : 'Total ') + t.total + ' tokens',
    '- ' + (zh ? '非缓存读取输入 ' : 'Input excluding reads ') + t.fresh,
    '- ' + (zh ? '缓存读取 ' : 'Cache reads ') + t.cached + ' (' + percent(share(t)) +
        (zh ? ' 的输入)' : ' of input)'),
    '- ' + (zh ? '输出 ' : 'Output ') + t.output, '', diagnosticsText(session, lang), '',
    zh ? '## 排查线索' : '## Findings', '');
  for (const issue of issues) {
    const d = describe(issue, session.calls, lang);
    lines.push('- **' + d.title + '** · ' + d.span + ' · ' + d.reference + ' · ' + d.detail, '  ' + d.tip);
  }
  const actions = recommendations(session,lang,{issues});
  if (actions.length) lines.push('',zh?'## 优化建议':'## Next steps','',...actions.map(x=>'- '+x.text));
  lines.push('', zh ? '按记录统计。工具关联仅供排查，费用以实际账单为准。'
    : 'Based on recorded usage. Tool associations are approximate. Check your provider for billing.', '');
  return lines.join('\n');
}
