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

function reviewed(q) {
  if (!q) return null;
  const {defects,rework,missing,requirements,regressions} = q;
  if (![defects,rework,missing,requirements].every(n=>Number.isSafeInteger(n) && n>=0 && n<=1000000)
      || !requirements || missing>requirements) return null;
  if (regressions != null && (!Number.isSafeInteger(regressions) || regressions<0 || regressions>defects)) return null;
  let release = null;
  if (q.release != null) {
    const {artifact,deps,recheck=null} = q.release;
    if (typeof artifact!=='boolean' || typeof deps!=='boolean' ||
        (rework ? typeof recheck!=='boolean' : recheck!==null)) return null;
    release = {artifact,deps,recheck};
  }
  return {defects,rework,missing,requirements,omission:missing*100/requirements,regressions:regressions ?? null,release};
}

function sameReview(a,b) {
  return !!a && !!b && a.requirements===b.requirements && (a.regressions==null)===(b.regressions==null)
    && !!a.release===!!b.release;
}

function readiness(side) {
  if (!side.release) return {};
  if (!side.pass && !side.fail) return {direct:null,ready:null};
  const {artifact,deps,recheck} = side.release;
  const direct = side.pass && artifact && deps && !side.defects && !side.missing && !side.rework;
  return {direct,ready:side.rework ? side.pass && recheck : direct};
}

function deliveryReason(left,right) {
  if (left.fail || right.fail) return 'failed';
  return left.ready===false || right.ready===false ? 'blocked' : '';
}

export function compareRuns(a,b,matched) {
  const left = summarizeRun(a), right = summarizeRun(b);
  const qa = reviewed(a.quality), qb = reviewed(b.quality);
  const audited = sameReview(qa,qb);
  const invalid = (a.quality || b.quality || a.fail || b.fail) &&
    (!audited || (a.fail && left.pass) || (b.fail && right.pass));
  if (audited) {
    Object.assign(left,qa,{fail:!!a.fail});
    Object.assign(right,qb,{fail:!!b.fail});
    for (const side of [left,right]) Object.assign(side,readiness(side));
  }
  const reason = left.provider !== right.provider ? 'providers'
    : left.incomplete || right.incomplete ? 'incomplete'
    : invalid ? 'quality'
    : !matched || !(left.pass || left.fail) || !(right.pass || right.fail) ? 'pending'
    : deliveryReason(left,right);
  return {left,right,reason,audited,qualityOnly:reason==='failed' || reason==='blocked',
    tokens:reason ? null : lower(left.total,right.total),
    time:!reason && left.ms && right.ms && left.manual === right.manual ? lower(left.ms,right.ms) : null};
}

const comparisonText = {
  en:{
    quality:'Enter matching, complete quality checks for both runs.',
    failed:'At least one delivery failed. Only quality metrics count for this pair.',
    blocked:'At least one delivery is not ready to release. Only quality metrics count for this pair.',
    releaseLabels:['First package compatible','First dependency checks passed','Direct release','Release recheck after rework','Ready at final review'],
    negative:'No',releaseCount:'Pairs with release checks',directWins:'Direct release wins',
    releaseRule:'If only one side can ship immediately, it wins on direct release. Otherwise the pair ties.',
    failedLabel:'Failed', qualityLabels:['Defects at first delivery','Rework rounds','Requirements missed at first delivery'],
    regressionLabel:'Regressions at first delivery',regressionCount:'Regression pairs',regressionTotal:'Total regressions',
    regressionDetail:'Regressions (included in defects)',
    overall:'Overall omissions',qualityCount:'Pairs with quality checks',qualityOnly:'Quality only',
    acceptance:'Final passes', passedLabel:'Passed', qualityDetail:'Defects · rework · missed / required · final status',
    defectTotal:'Total initial defects',reworkTotal:'Total rework rounds',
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
    quality:'请完整填写两边的质量数据，并使用同一份需求清单。',
    failed:'有交付未通过验收，本轮只比较质量，不判定用量和速度胜负。',
    blocked:'有交付未满足发布条件，本轮只比较质量，不判定用量和速度胜负。',
    releaseLabels:['首版发布兼容性','首版模块依赖通过','首版可直接发布','返工后发布复验','最终可发布'],
    negative:'否',releaseCount:'发布检查配对数',directWins:'首版直发胜场',
    releaseRule:'仅一方首版可直接发布时，该方赢得直发比较，其他情况记平局。',
    failedLabel:'未通过',qualityLabels:['首版缺陷数','返工次数','首版需求遗漏率'],
    regressionLabel:'首版回归缺陷数',regressionCount:'回归配对数',regressionTotal:'回归缺陷合计',
    regressionDetail:'回归缺陷数（已含在缺陷中）',
    overall:'累计需求遗漏率',qualityCount:'质量配对数',qualityOnly:'仅质量',
    acceptance:'最终通过',passedLabel:'通过',qualityDetail:'缺陷 · 返工 · 遗漏 / 需求总数 · 最终验收',
    defectTotal:'首版缺陷合计',reworkTotal:'返工合计',
    title:'会话对比', synthetic:'模拟示例 · 不代表实测结果', pending:'请确认任务条件一致，并标明双方的验收结果。',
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
function auditPercent(n) {
  if (n>0 && n<0.01) return '<0.01%';
  if (n>99.99 && n<100) return '>99.99%';
  return Number(n.toFixed(2))+'%';
}
const omissionText = x => x.missing+'/'+x.requirements+' ('+auditPercent(x.omission)+')';

function releaseCells(side,t) {
  if (!side.release) return t.releaseLabels.map(()=>'—');
  const {artifact,deps,recheck} = side.release;
  return [artifact,deps,side.direct,recheck,side.ready].map((v,i)=>
    v==null ? i===3 ? '—' : t.no : v ? t.yes : t.negative);
}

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
      String(side.files),side.provider === 'Codex' ? 'Codex' : 'Claude Code',side.pass?t.yes:side.fail?t.failedLabel:t.no])
    .concat(result.audited ? [String(side.defects),String(side.rework),omissionText(side)] : []);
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
  const fields = result.audited ? [...t.fields,...t.qualityLabels] : t.fields;
  if (result.audited && result.left.regressions != null) {
    fields.push(t.regressionLabel);
    l.push(String(result.left.regressions));
    r.push(String(result.right.regressions));
  }
  if (result.audited && result.left.release) {
    fields.push(...t.releaseLabels);
    l.push(...releaseCells(result.left,t));
    r.push(...releaseCells(result.right,t));
  }
  return {names,output,next,rows:fields.map((label,i)=>[label,l[i],r[i]])};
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

function releaseStats(rounds) {
  const checked = rounds.filter(r=>r.audited && r.left.release);
  const count = f=>['left','right'].map(k=>checked.filter(r=>f(r[k])).length);
  const wins = [0,0];
  for (const {left,right} of checked) {
    if (left.direct!==right.direct) wins[left.direct?0:1]++;
  }
  return {n:checked.length,artifact:count(s=>s.release.artifact),deps:count(s=>s.release.deps),
    direct:count(s=>s.direct),ready:count(s=>s.ready),wins,ties:checked.length-wins[0]-wins[1]};
}

export function seriesStats(rounds) {
  for (const r of rounds) {
    for (const side of [r.left,r.right]) {
      const {direct,ready} = readiness(side);
      if ((side.release && !r.audited) || side.direct!==direct || side.ready!==ready ||
          (r.audited && side.pass===side.fail)) throw new Error('INELIGIBLE');
    }
    const reason = deliveryReason(r.left,r.right);
    const accepted = r.tokens && !r.qualityOnly && !r.reason && !reason && r.left.pass && r.right.pass;
    const failed = r.qualityOnly && reason && r.reason===reason && r.audited && !r.tokens && !r.time;
    if ((!accepted && !failed) || r.left.incomplete || r.right.incomplete ||
        (r.audited && !sameReview(reviewed(r.left),reviewed(r.right))) ||
        ![r.left.total,r.right.total,r.left.excluding,r.right.excluding].every(Number.isSafeInteger))
      throw new Error('INELIGIBLE');
    if (r.left.provider !== r.right.provider || r.left.provider !== rounds[0].left.provider)
      throw new Error('PROVIDER');
  }
  const qualified = rounds.filter(r=>!r.qualityOnly);
  const audited = rounds.filter(r=>r.audited);
  const checked = audited.filter(r=>r.left.regressions != null);
  const timed = qualified.filter(r=>r.time && r.left.manual === r.right.manual);
  const quality = ['left','right'].map(key=>{
    const sum = field => audited.reduce((n,r)=>n+r[key][field],0);
    const missing = sum('missing'), requirements = sum('requirements');
    return {defects:sum('defects'),rework:sum('rework'),missing,requirements,omission:requirements ? missing*100/requirements : null,
      regressions:checked.length ? checked.reduce((n,r)=>n+r[key].regressions,0) : null,
      passes:audited.filter(r=>r[key].pass).length};
  });
  return {total:score(qualified,'total'),excluding:score(qualified,'excluding'),quality,
    defects:score(audited,'defects'),rework:score(audited,'rework'),omission:score(audited,'omission'),
    regressions:score(checked,'regressions'),release:releaseStats(audited),
    measured:score(timed.filter(r=>r.left.manual),'ms'),span:score(timed.filter(r=>!r.left.manual),'ms'),
    noTime:qualified.length-timed.length};
}

const experimentText = {
  en:{
    title:'Paired trials',saveRound:'Record round',seriesReport:'Export trials',removeRound:'Remove',
    how:'Confirm both results, then record the round. Only use the same task and settings throughout.',
    scope:'Wins ÷ eligible pairs, including ties. Lower values win on usage, time, defects, rework and omissions per pair. Times use matching clocks only.',
    fields:['Total tokens','Excluding reads','Measured time','Log span'],round:'Round',ties:'Ties',
    median:'Median',rate:'Win rate',na:'No matching time',skipped:'Pairs without comparable time',
    different:'Use the same provider across rounds or start a new series.',count:'Recorded pairs',
    detail:'Total / excluding reads / time', badNumbers:'Counts are outside the supported range.'
  },
  zh:{
    title:'多轮实验汇总',saveRound:'记录本轮',seriesReport:'导出多轮报告',removeRound:'移除',
    how:'确认双方验收结果后记录本轮。后续各轮请保持任务和设置一致。',count:'已记录轮数',
    scope:'胜率按胜场除以有效轮数计算，平局计入分母。用量、耗时、缺陷、返工和遗漏率逐轮比较，较小者胜。耗时只在相同计时方式下比较。',
    fields:['Token 总量','排除缓存读取','实测耗时','记录跨度'],round:'轮次',ties:'平局',
    median:'中位数',rate:'胜率',na:'无可比耗时',skipped:'耗时不可比的轮数',
    different:'请使用与前几轮相同的工具，或清空后重新开始。',detail:'总量 / 排除缓存读取 / 耗时',
    badNumbers:'用量超出可精确统计的范围。'
  }
};

export function seriesView(rounds,lang,generic=false) {
  const t = experimentText[lang], names = pairLabels(generic), stats = seriesStats(rounds);
  const copy = comparisonText[lang];
  const clock = n => (n/1000).toLocaleString('en-US',{maximumFractionDigits:4})+(lang==='zh'?' 秒':' s');
  const summary = [];
  const labels = [...t.fields,...copy.qualityLabels,copy.regressionLabel];
  for (const [i,key] of ['total','excluding','measured','span','defects','rework','omission','regressions'].entries()) {
    const s = stats[key];
    if (!s.n) continue;
    const cells = [0,1].map(j=>({
      median:key==='omission' ? auditPercent(s.median[j]) :
        key==='span' || key==='measured' ? clock(s.median[j]) : pairNumber(s.median[j]),
      rate:s.rates[j]+'% ('+s.wins[j]+'/'+s.n+')'
    }));
    summary.push({name:labels[i],cells,ties:s.ties});
  }
  const details = rounds.map((r,index)=>{
    const cell = side=>{
      const usage = [pairNumber(side.total),pairNumber(side.excluding),r.time ? clock(side.ms) : '—'].join(' / ');
      if (!r.audited) return usage;
      const fields = [side.defects,side.rework,omissionText(side),side.pass?copy.passedLabel:copy.failedLabel];
      if (stats.regressions.n) fields.push(side.regressions ?? '—');
      if (stats.release.n) fields.push(...releaseCells(side,copy));
      return usage+' ｜ '+fields.join(' · ');
    };
    return [String(index+1),cell(r.left),cell(r.right),r.qualityOnly?copy.qualityOnly:r.time ? t.fields[r.left.manual?2:3] : t.na];
  });
  const notes = stats.total.n ? [t.skipped+' · '+stats.noTime+' / '+stats.total.n] : [];
  const count = stats.defects.n;
  if (count) {
    notes.push(copy.qualityCount+' '+count+'/'+rounds.length+' · '+copy.qualityOnly+' '+(rounds.length-stats.total.n));
    stats.quality.forEach((q,i)=>notes.push([names[i],copy.defectTotal+' '+pairNumber(q.defects),
      copy.reworkTotal+' '+pairNumber(q.rework),copy.overall+' '+omissionText(q),copy.acceptance+' '+q.passes+'/'+count].join(' · ')));
  }
  if (stats.regressions.n) {
    notes.push(copy.regressionCount+' '+stats.regressions.n+'/'+rounds.length+' · '+
      stats.quality.map((q,i)=>names[i]+' '+copy.regressionTotal+' '+pairNumber(q.regressions)).join(' · '));
  }
  const release = stats.release, releaseRows = [];
  if (release.n) {
    notes.push(copy.releaseRule);
    const rate = v=>v+'/'+release.n+' ('+Math.round(v*1000/release.n)/10+'%)';
    notes.push(copy.releaseCount+' '+release.n+'/'+rounds.length+' · '+copy.directWins+' · '+
      names.map((name,i)=>name+' '+rate(release.wins[i])).join(' · ')+' · '+t.ties+' '+release.ties);
    for (const [key,j] of [['artifact',0],['deps',1],['direct',2],['ready',4]]) {
      releaseRows.push([copy.releaseLabels[j],...release[key].map(rate)]);
    }
  }
  const detail = t.detail+(count ? ' ｜ '+copy.qualityDetail : '')+(stats.regressions.n ? ' · '+copy.regressionDetail : '')+
    (release.n ? ' · '+copy.releaseLabels.join(' · ') : '');
  return {names,summary,details,note:notes.join('\n'),detail,releaseRows};
}

export function seriesMarkdown(rounds,lang,generic=false) {
  const t = experimentText[lang];
  const {names,summary,details,note,detail,releaseRows} = seriesView(rounds,lang,generic);
  const releaseLines = releaseRows.length ? names.map((name,i)=>
    [name,...releaseRows.map(row=>row[0]+' '+row[i+1])].join(' · ')) : [];
  const table = cells=>'| '+cells.join(' | ')+' |';
  return ['# BurnReel · '+t.title,'',t.count+' · '+rounds.length,'',t.scope,'',note.replaceAll('\n','\n\n'),'',
    ...releaseLines.flatMap(line=>[line,'']),
    table(['',...names.map(name=>name+' · '+t.median+' / '+t.rate),t.ties]),'| --- | --- | --- | --- |',
    ...summary.map(s=>table([s.name,...s.cells.map(c=>c.median+' / '+c.rate),s.ties])),
    '',detail,'',table([t.round,...names,lang==='zh'?'计时方式':'Clock']),'| --- | --- | --- | --- |',
    ...details.map(table),''].join('\n');
}
