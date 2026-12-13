import {analyze} from './analysis.mjs';

export function measureFile(session) {
  const {invalid,resets,conflicts} = session.diagnostics;
  const {totals} = analyze(session);
  return {...totals,provider:session.provider,elapsedMs:session.elapsedMs,
    calls:session.calls.length,waits:session.calls.filter(c=>c.action === 'wait').length,
    incomplete:!!(invalid || resets || conflicts)};
}

export function summarizeRun(run) {
  const primary = run.sessions[0];
  const manual = run.seconds != null && run.seconds !== '';
  const seconds = Number(run.seconds);
  const measured = Math.round(seconds*1000);
  const ms = manual ? (seconds > 0 && seconds <= 31536000 && measured/1000 === seconds
    ? measured : null) : primary.elapsedMs;
  const totals = {total:0,fresh:0,cached:0,output:0,calls:0,waits:0,files:run.sessions.length,
    provider:primary.provider, ms, manual, pass:!!run.pass, incomplete:false};
  for (const s of run.sessions) {
    if (s.incomplete || s.provider !== primary.provider) totals.incomplete = true;
    for (const k of ['total','fresh','cached','output','calls','waits']) totals[k] += s[k];
  }
  totals.excluding = totals.fresh + totals.output;
  return totals;
}

function lower(a,b) {
  const difference = Math.abs(a-b);
  return {side:a === b ? null : a < b ? 0 : 1, difference,
    percent:Math.round(1000 * difference / Math.max(a,b,1)) / 10};
}

export function compareRuns(a,b,matched) {
  const left = summarizeRun(a), right = summarizeRun(b);
  const reason = left.provider !== right.provider ? 'providers'
    : left.incomplete || right.incomplete ? 'incomplete'
    : !matched || !left.pass || !right.pass ? 'pending' : '';
  return {left,right,reason,
    tokens:reason ? null : lower(left.total,right.total),
    time:!reason && left.ms && right.ms && left.manual === right.manual ? lower(left.ms,right.ms) : null};
}

const comparisonText = {
  en:{
    title:'Run comparison', synthetic:'Synthetic example · not a benchmark', pending:'Confirm the same task and both results before comparing.',
    providers:'Different providers. Review the numbers separately.',
    incomplete:'Invalid rows, resets, conflicts or mixed providers. Check the files before comparing.',
    timing:'Time unavailable. Use measured seconds for both runs or two valid log spans.',
    sameTokens:'Equal token totals.', sameTime:'Equal time.',
    fields:['Total tokens','Excluding reads','New input','Cache reads','Output','Calls','Wait-only calls','Elapsed','Files','Source','Accepted'],
    yes:'Yes', no:'Unconfirmed', manual:'measured', span:'log span', unknown:'Unknown',
    scope:'One pair only. Percentages use the larger value. Log spans include idle time. Check for missing or overlapping child sessions.',
    basis:'Same task, settings and coverage confirmed'
  },
  zh:{
    title:'会话对比', synthetic:'模拟示例 · 不代表实测结果', pending:'确认任务条件一致且双方均通过验收后，再比较结果。',
    providers:'两组使用的工具不同，仅展示各自数据。',
    incomplete:'存在无效行、计数回退、冲突或混用工具，请先核对文件。',
    timing:'耗时不可比。请两边都填实测秒数，或使用两份时间完整的记录。',
    sameTokens:'两组 Token 总量相同。',sameTime:'两组耗时相同。',
    fields:['Token 总量','排除缓存读取','新增输入','缓存读取','输出','调用次数','仅等待的调用','耗时','文件数','来源','验收通过'],
    yes:'是', no:'未确认', manual:'实测', span:'记录跨度', unknown:'未知',
    scope:'只比较本次任务，百分比以较大值为基准。记录跨度含空闲时间，请核对子会话是否遗漏或重叠。',
    basis:'同一任务、相同设置且统计范围一致'
  }
};

const pairLabels = generic => generic ? ['A','B'] : ['Aegis','Superpowers'];
const pairNumber = n => n.toLocaleString('en-US');
const pairSeconds = (ms,lang) => pairNumber(ms/1000) + (lang === 'zh' ? ' 秒' : ' s');

export function comparisonView(a,b,matched,lang,generic=false) {
  const t = comparisonText[lang], names = pairLabels(generic);
  const result = compareRuns(a,b,matched);
  function verdict(metric) {
    const diff = result[metric], time = metric === 'time';
    if (!diff) return t.timing;
    if (diff.side === null) return time ? t.sameTime : t.sameTokens;
    const name = names[diff.side], pct = (diff.percent || '<0.1')+'%';
    const amount = time ? pairSeconds(diff.difference,lang) : pairNumber(diff.difference)+' Token';
    if (lang === 'zh') return name + (time ? ' 快了 ' : ' 少用 ') + amount + '（' + pct + '）。';
    return name + (time ? ' finished '+amount+' sooner' : ' used '+pairNumber(diff.difference)+' fewer tokens') +
      ' (' + pct + ').';
  }
  const output = result.reason ? [t[result.reason]] : [verdict('tokens'),verdict('time')];
  const cells = side => [side.total,side.excluding,side.fresh,side.cached,side.output,side.calls,side.waits]
    .map(pairNumber).concat([side.ms ? pairSeconds(side.ms,lang)+' · '+(side.manual?t.manual:t.span) : t.unknown,
      String(side.files),side.provider === 'Codex' ? 'Codex' : 'Claude Code',side.pass?t.yes:t.no]);
  const l = cells(result.left), r = cells(result.right);
  let next = '';
  if (!result.reason) {
    const zh = lang === 'zh';
    const candidates = [
      ['fresh','新增输入','new input tokens','先检查重复上下文，缩小读取范围。','Check repeated context and narrow file reads.'],
      ['cached','缓存读取','cache reads','检查重复调用和上下文长度，保留可复用的前缀。','Check repeated calls and context length. Keep reusable prefixes.'],
      ['output','输出','output tokens','检查是否重复生成相同内容。','Check for repeated generation of the same output.']
    ];
    const gap = k => Math.abs(result.left[k]-result.right[k]);
    const [key,cn,en,zhTip,enTip] = candidates.sort((a,b)=>gap(b[0])-gap(a[0]))[0];
    const name = names[result.left[key] > result.right[key] ? 0 : 1];
    if (gap(key)) next = zh ? '优化建议 · '+name+' 的'+cn+'多 '+pairNumber(gap(key))+' Token。'+zhTip
      : 'Next steps · '+name+' recorded '+pairNumber(gap(key))+' more '+en+'. '+enTip;
  }
  return {names,output,next,rows:t.fields.map((label,i)=>[label,l[i],r[i]])};
}

export function compareMarkdown(a,b,matched,lang,generic=false,demo=false) {
  const t = comparisonText[lang];
  const {names,output,rows,next} = comparisonView(a,b,matched,lang,generic);
  const table = cells => '| '+cells.join(' | ')+' |';
  return ['# BurnReel · '+t.title, '', demo ? '**'+t.synthetic+'**' : '',
    t.basis+' · '+(matched?t.yes:t.no), '', ...output, '',
    table(['',...names]),'| --- | ---: | ---: |',...rows.map(table),'',next,'',t.scope,''].join('\n');
}

function median(values) {
  if (!values.length) return null;
  values.sort((a,b)=>a-b);
  const middle = Math.floor(values.length/2);
  const low = values[middle-1];
  return values.length%2 ? values[middle] : low+(values[middle]-low)/2;
}

function score(rounds,key) {
  const n = rounds.length, wins = [0,0];
  for (const {left,right} of rounds) {
    if (left[key] < right[key]) wins[0]++;
    if (right[key] < left[key]) wins[1]++;
  }
  const medians = ['left','right'].map(side=>median(rounds.map(r=>r[side][key])));
  return {n,median:medians,wins,rates:wins.map(w=>n ? Math.round(1000*w/n)/10 : null),
    ties:n-wins[0]-wins[1]};
}

export function seriesStats(rounds) {
  for (const r of rounds) {
    if (!r.tokens || r.reason || !r.left.pass || !r.right.pass || r.left.incomplete || r.right.incomplete ||
        ![r.left.total,r.right.total,r.left.excluding,r.right.excluding].every(Number.isSafeInteger))
      throw new Error('INELIGIBLE');
    if (r.left.provider !== r.right.provider || r.left.provider !== rounds[0].left.provider)
      throw new Error('PROVIDER');
  }
  const timed = rounds.filter(r=>r.time && r.left.manual === r.right.manual);
  return {total:score(rounds,'total'),excluding:score(rounds,'excluding'),
    measured:score(timed.filter(r=>r.left.manual),'ms'),span:score(timed.filter(r=>!r.left.manual),'ms'),
    noTime:rounds.length-timed.length};
}

const experimentText = {
  en:{
    title:'Paired trials',saveRound:'Record round',seriesReport:'Export trials',removeRound:'Remove',
    how:'Confirm both results, then record the round. Only use the same task and settings throughout.',
    scope:'Wins ÷ eligible pairs. Lower wins. Ties count in the denominator. Times use matching clocks only.',
    fields:['Total tokens','Excluding reads','Measured time','Log span'],round:'Round',ties:'Ties',
    median:'Median',rate:'Win rate',na:'No matching time',skipped:'Pairs without comparable time',
    different:'Use the same provider across rounds or start a new series.',count:'Recorded pairs',
    detail:'Total / excluding reads / time', badNumbers:'Counts are outside the supported range.'
  },
  zh:{
    title:'多轮实验汇总',saveRound:'记录本轮',seriesReport:'导出多轮报告',removeRound:'移除',
    how:'双方通过验收后记录本轮。后续各轮请保持任务和设置一致。',count:'已记录轮数',
    scope:'胜率按胜场除以有效轮数计算。数值较小者胜，平局也计入分母。耗时只在相同计时方式下比较。',
    fields:['Token 总量','排除缓存读取','实测耗时','记录跨度'],round:'轮次',ties:'平局',
    median:'中位数',rate:'胜率',na:'无可比耗时',skipped:'耗时不可比的轮数',
    different:'请使用与前几轮相同的工具，或清空后重新开始。',detail:'总量 / 排除缓存读取 / 耗时',
    badNumbers:'用量超出可精确统计的范围。'
  }
};

export function seriesView(rounds,lang,generic=false) {
  const t = experimentText[lang], names = pairLabels(generic), stats = seriesStats(rounds);
  const clock = n => (n/1000).toLocaleString('en-US',{maximumFractionDigits:4})+(lang==='zh'?' 秒':' s');
  const summary = [];
  for (const [i,key] of ['total','excluding','measured','span'].entries()) {
    const s = stats[key];
    if (!s.n) continue;
    const cells = [0,1].map(j=>({
      median:i<2 ? pairNumber(s.median[j]) : clock(s.median[j]),
      rate:s.rates[j]+'% ('+s.wins[j]+'/'+s.n+')'
    }));
    summary.push({name:t.fields[i],cells,ties:s.ties});
  }
  const details = rounds.map((r,index)=>{
    const cell = side=>[pairNumber(side.total),pairNumber(side.excluding),r.time ? clock(side.ms) : '—'].join(' / ');
    return [String(index+1),cell(r.left),cell(r.right),r.time ? t.fields[r.left.manual?2:3] : t.na];
  });
  return {names,summary,details,note:t.skipped+' · '+stats.noTime+' / '+rounds.length};
}

export function seriesMarkdown(rounds,lang,generic=false) {
  const t = experimentText[lang];
  const {names,summary,details,note} = seriesView(rounds,lang,generic);
  const table = cells=>'| '+cells.join(' | ')+' |';
  return ['# BurnReel · '+t.title,'',t.count+' · '+rounds.length,'',t.scope,'',note,'',
    table(['',...names.map(name=>name+' · '+t.median+' / '+t.rate),t.ties]),'| --- | --- | --- | --- |',
    ...summary.map(s=>table([s.name,...s.cells.map(c=>c.median+' / '+c.rate),s.ties])),
    '',t.detail,'',table([t.round,...names,lang==='zh'?'计时方式':'Clock']),'| --- | --- | --- | --- |',
    ...details.map(table),''].join('\n');
}
