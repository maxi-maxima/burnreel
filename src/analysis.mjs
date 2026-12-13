export const sizeOf = c => c.fresh + c.output + c.cached;
export const share = c => c.cached / (c.fresh + c.cached || 1);
export const percent = ratio => Math.round(ratio * 100) + '%';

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
    peak: ['Largest call', 'Check the previous tool result and the context included in this call.'],
    wait: ['Repeated waits', 'Check for polling. If possible, wait for completion or increase the polling interval.'],
    cache: ['Cache share fell', 'Compare the model and the stable prefix. Cache expiry can also change this ratio.']
  },
  zh: {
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
  lines.push('', zh ? '按记录统计。工具关联仅供排查，费用以实际账单为准。'
    : 'Based on recorded usage. Tool associations are approximate. Check your provider for billing.', '');
  return lines.join('\n');
}
