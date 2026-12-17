Object.assign(ui.en,{
  releaseToggle:'Check release readiness (optional)',
  releaseHelp:'Enter both first-build results for the agreed package and entry points, then the module checks. Direct release requires both checks, acceptance and no defects, omissions or rework. Retest both checks after rework.',
  releaseError:'Complete both release checks for each side and any required retests.',
  Artifact:'First package compatible',Deps:'First dependency checks',Recheck:'Both checks after rework',
  checkPending:'Select',checkPass:'Pass',checkFail:'Fail',
  Regressions:'Of these, regressions (optional)',
  regressionHelp:'Count defects that broke previously passing behavior. Enter zero if checked and clear, or leave both fields blank if untested.',
  regressionError:'Enter both regression counts or leave both blank. Use whole numbers from zero to the initial defect count for each side.',
  keepPair:'Keep previous files and measurements',
  qualityToggle:'Add quality checks (optional)',requirements:'Shared requirement count',
  qualityHelp:'Enter reviewed figures for both runs. Count distinct first-delivery defects, returned revisions and entirely omitted requirements. A failed delivery counts only toward quality.',
  qualityError:'Use whole numbers up to 1,000,000. Enter at least one requirement and no more omissions than requirements.',
  Defects:'Initial defects',Rework:'Rework rounds',Missing:'Omitted requirements',Failed:'Failed final acceptance',
  sessionMode:'Session', compareMode:'Compare', liveMode:'Live watch',
  compareTitle:'Compare runs', compareIntro:'Use the same task, model, settings and starting revision.',
  tryPair:'Try example',neutral:'Use A/B labels',clearAll:'Clear all',pickRun:'Open main file',
  replaceRun:'Replace main',childFiles:'Add child files',removeKids:'Remove children',
  accepted:'Passed the same checks',seconds:'Measured seconds',optional:'Optional',
  matched:'I verified the same task, settings and starting point, with comparable coverage and no overlaps.',
  coverage:'Add only separate child sessions not counted in the main file. Up to 8 files per side. Changing views clears the data.',
  repeatedFile:'This file includes usage already counted. Choose a separate session.',
  fileCount:'Up to 8 files per run, including the main file.', timeInvalid:'Enter 0.001 to 31,536,000 seconds, up to three decimal places.',
  noMain:'Open a main file first.',ready:'Local comparison',fileLabel:'Files',
  swapHint:'Drop a main file here'
});
Object.assign(ui.zh,{
  releaseToggle:'记录发布检查（选填）',
  releaseHelp:'按约定检查首版的打包路径、产物与入口，再检查模块依赖。两项和验收都通过，且无缺陷、无遗漏、无返工，才算首版可直接发布。返工后需复验两项。',
  releaseError:'请填完双方的发布检查结果，有返工的一侧还需填写复验结果。',
  Artifact:'首版发布兼容性',Deps:'首版模块依赖',Recheck:'返工后两项复验',
  checkPending:'请选择',checkPass:'通过',checkFail:'未通过',
  Regressions:'其中回归缺陷数（选填）',
  regressionHelp:'原版通过、改动后失败的缺陷算回归。已核验且没有回归填 0，未检验请两边都留空。',
  regressionError:'回归缺陷数请两边同时填写或同时留空。每边填非负整数，不能超过该侧首版缺陷数。',
  keepPair:'保留原来的文件和数据',
  qualityToggle:'记录交付质量（选填）',requirements:'共同需求总数',
  qualityHelp:'请根据验收结果填写两组数据。首版缺陷按根因去重，返工只算交付后退回修改的次数，遗漏只算整项未实现的需求。未通过的配对只比较质量。',
  qualityError:'请输入不超过 1,000,000 的非负整数。需求总数至少为 1，遗漏数不能超过需求总数。',
  Defects:'首版缺陷数',Rework:'返工次数',Missing:'遗漏需求数',Failed:'最终未通过验收',
  sessionMode:'会话分析',compareMode:'多会话对比',liveMode:'实时提醒',
  compareTitle:'对比两次运行',compareIntro:'用同一任务、模型、设置和起始代码，比较两边的用量和耗时。',
  tryPair:'试用示例',neutral:'使用 A/B 标签',clearAll:'全部清除',pickRun:'打开主会话',
  replaceRun:'更换主会话',childFiles:'添加子会话',removeKids:'移除子会话',
  accepted:'已通过相同验收',seconds:'实测秒数',optional:'选填',
  matched:'已确认任务、设置和起点相同，统计范围一致，没有重复计入子会话。',
  coverage:'只添加主文件尚未计入的独立子会话。每组最多 8 个文件，切换页面会清除数据。',
  repeatedFile:'这份文件包含已计入的用量，请选择独立会话。',fileCount:'每组最多 8 个文件，含主会话。',
  timeInvalid:'请输入 0.001 到 31,536,000 之间的秒数，最多三位小数。',noMain:'请先打开主会话。',
  ready:'本地对比',fileLabel:'文件数',swapHint:'或将主会话拖入此处'
});

let mode = 'session';
const sides = ['a','b'];
const auditCounts = ['Defects','Regressions','Rework','Missing'];
const releaseFields = ['Artifact','Deps','Recheck'];
const emptyRun = () => ({sessions:[],hashes:[],error:''});
let runs = [emptyRun(),emptyRun()], pairDemo = false, importing = false, batch = 0;
const rounds = [];

function setupCard(k,index) {
  const card = node('article',undefined,'runCard');
  const label = node('h2');
  label.id = k+'Label';
  const metric = node('strong');
  metric.id = k+'Total';
  const line = node('div',undefined,'row runHead');
  line.append(label,metric);
  const source = node('p',undefined,'sub runSource');
  source.id = k+'Source';
  card.append(line,source);
  const controls = node('div',undefined,'runActions');
  for (const type of ['Primary','Children']) {
    const input = node('input');
    input.id = k+type;
    input.hidden = true;
    input.type = 'file';
    input.multiple = type === 'Children';
    input.accept = '.jsonl';
    const button = node('button');
    button.id = k+type+'Button';
    button.onclick = () => input.click();
    const apply = list => {
      if (list.length) loadRun(index,Array.from(list),input.multiple);
    };
    input.onchange = () => { apply(input.files); input.value = ''; };
    if (!input.multiple) card.ondrop = event => {
      event.preventDefault();
      apply(event.dataTransfer.files);
    };
    controls.append(input,button);
  }
  const remove = node('button',undefined,'link');
  remove.id = k+'Remove';
  remove.dataset.t = 'removeKids';
  remove.onclick = () => {
    runs[index].sessions.splice(1);
    runs[index].hashes.splice(1);
    resetChoice(k);
    renderPair();
  };
  controls.append(remove);
  const checks = node('div',undefined,'runChecks');
  for (const field of ['Pass','Seconds']) {
    const wrap = node('label'), text = node('span'), input = node('input');
    input.id = k+field;
    if (field === 'Pass') {
      input.type = 'checkbox';
      text.dataset.t = 'accepted';
      wrap.append(input,text);
    } else {
      input.type = 'number';
      input.inputMode = 'decimal';
      input.min = input.step = '0.001';
      input.max = '31536000';
      text.dataset.t = 'seconds';
      wrap.append(text,input);
    }
    input.oninput = () => {
      if (field === 'Seconds') $(k+'Pass').checked = $('matched').checked = false;
      if (field === 'Seconds' || input.checked) $(k+'Failed').checked = false;
      renderPair();
    };
    checks.append(wrap);
  }
  card.append(controls,checks);
  $('runCards').append(card);
  const group = node('fieldset'), legend = node('legend');
  legend.id = k+'QualityName';
  group.append(legend);
  for (const field of [...auditCounts,...releaseFields,'Failed']) {
    const check = releaseFields.includes(field);
    const label = node('label'), input = node(check?'select':'input'), title = node('span');
    title.dataset.t = field;
    input.id = k+field;
    if (check) {
      for (const [value,key] of [['','checkPending'],['pass','checkPass'],['fail','checkFail']]) {
        const option = node('option');
        option.value = value;
        option.dataset.t = key;
        input.append(option);
      }
      input.setAttribute('aria-describedby','releaseHelp releaseError');
      label.append(title,input);
    } else if (field === 'Failed') {
      input.type = 'checkbox';
      label.append(input,title);
    } else {
      Object.assign(input,{type:'number',inputMode:'numeric',min:'0',max:'1000000'});
      if (field === 'Regressions') input.setAttribute('aria-describedby','regressionHelp regressionError');
      label.append(title,input);
    }
    input.oninput = () => {
      if (field !== 'Failed') $(k+'Failed').checked = $('matched').checked = false;
      if (field === 'Rework') $(k+'Recheck').value = '';
      $(k+'Pass').checked = false;
      renderPair();
    };
    group.append(label);
  }
  $('qualityCards').append(group);
}

function resetAudit(k) {
  $(k+'Failed').checked = false;
  for (const key of [...auditCounts,...releaseFields]) $(k+key).value = '';
}

function resetChoice(k) {
  resetAudit(k);
  $(k+'Seconds').value = '';
  $(k+'Pass').checked = $('matched').checked = false;
}

function clearPair(all = true) {
  if (all) rounds.length = 0;
  batch++;
  cancel();
  pairDemo = importing = false;
  runs = [emptyRun(),emptyRun()];
  $('qualityToggle').checked = false;
  $('releaseToggle').checked = false;
  $('requirements').value = '';
  sides.forEach(resetChoice);
  renderPair();
}

async function loadRun(index,files,children) {
  if (importing || mode !== 'compare') return;
  if (pairDemo) clearPair();
  const epoch = ++batch, run = runs[index];
  importing = true;
  renderPair();
  try {
    if (children && !run.sessions.length) throw 'noMain';
    if (!children && files.length !== 1) throw 'ONE';
    const next = children ? run : emptyRun();
    if (next.sessions.length + files.length > 8) throw 'fileCount';
    const pending = [];
    const seen = new Set([...next.hashes,...runs[1-index].hashes,...rounds.flatMap(r=>r.keys)]);
    for (const file of files) {
      const item = await readLocal(file,true);
      if (epoch !== batch) return;
      if (seen.has(item.digest)) throw 'repeatedFile';
      seen.add(item.digest);
      pending.push({session:measureFile(item.session),digest:item.digest});
    }
    // Keep the current measurements until the entire selection has passed validation.
    resetChoice(sides[index]);
    next.error = '';
    runs[index] = next;
    for (const item of pending) {
      next.sessions.push(item.session);
      next.hashes.push(item.digest);
    }
  } catch (code) {
    if (epoch === batch) run.error = typeof code === 'string' ? code : 'READ';
  } finally {
    if (epoch === batch) { importing = false; renderPair(); }
  }
}

function pairArgs() {
  const enabled = $('qualityToggle').checked;
  const checked = id => $(id).value ? $(id).value==='pass' : null;
  const quality = k => enabled ? {defects:$(k+'Defects').valueAsNumber,rework:$(k+'Rework').valueAsNumber,
    release:$('releaseToggle').checked ? {artifact:checked(k+'Artifact'),deps:checked(k+'Deps'),recheck:checked(k+'Recheck')} : null,
    regressions:$(k+'Regressions').value === '' ? null : $(k+'Regressions').valueAsNumber,
    missing:$(k+'Missing').valueAsNumber,requirements:$('requirements').valueAsNumber} : null;
  return [...runs.map((run,i)=>({...run,pass:$(sides[i]+'Pass').checked,
    quality:quality(sides[i]),fail:enabled && $(sides[i]+'Failed').checked,
    seconds:$(sides[i]+'Seconds').value})), $('matched').checked,lang,pairDemo || $('generic').checked,pairDemo];
}

function renderPair() {
  const names = pairLabels(pairDemo || $('generic').checked), copy = comparisonText[lang];
  $('generic').disabled = pairDemo || !!rounds.length;
  $('compareDemo').disabled = !!rounds.length;
  let badSeconds = false;
  sides.forEach((k,i)=>{
    const {sessions} = runs[i], loaded = sessions.length > 0;
    $(k+'Label').textContent = names[i];
    $(k+'Total').textContent = loaded ? fmt(summarizeRun(runs[i]).total) : '—';
    $(k+'Source').textContent = loaded ? sessions[0].provider+' · '+t('fileLabel')+' '+sessions.length+' · '+copy.fields[0]
      : t('swapHint');
    $(k+'PrimaryButton').textContent = t(loaded?'replaceRun':'pickRun');
    $(k+'ChildrenButton').textContent = t('childFiles');
    $(k+'PrimaryButton').disabled = importing;
    $(k+'ChildrenButton').disabled = !loaded || importing || pairDemo;
    for (const type of ['PrimaryButton','ChildrenButton']) {
      const button = $(k+type);
      button.setAttribute('aria-label',names[i]+' · '+button.textContent);
    }
    $(k+'Remove').hidden = sessions.length < 2;
    $(k+'Remove').disabled = importing;
    const input = $(k+'Seconds');
    input.placeholder = t('optional');
    input.disabled = $(k+'Pass').disabled = !loaded || importing || pairDemo;
    badSeconds ||= !input.validity.valid;
  });
  const ready = !importing && runs.every(r=>r.sessions.length);
  const enabled = $('qualityToggle').checked;
  $('qualityToggle').disabled = pairDemo || importing;
  $('qualityPanel').hidden = !enabled;
  const release = enabled && $('releaseToggle').checked;
  $('releaseToggle').disabled = importing || pairDemo;
  $('releaseHelp').hidden = !release;
  let releaseError = false;
  $('requirements').disabled = importing;
  let invalid = !$('requirements').validity.valid;
  const entered = sides.filter(k=>$(k+'Regressions').value !== '').length;
  let regressionError = ready && entered === 1;
  for (const [i,k] of sides.entries()) {
    $(k+'QualityName').textContent = names[i];
    for (const key of releaseFields) {
      const input = $(k+key);
      const active = release && (key!=='Recheck' || $(k+'Rework').valueAsNumber>0);
      input.parentNode.hidden = !active;
      input.disabled = !active || !runs[i].sessions.length || importing;
      releaseError ||= ready && active && !input.value;
    }
    for (const key of [...auditCounts,'Failed']) {
      const input = $(k+key);
      input.disabled = !runs[i].sessions.length || importing;
      if (key === 'Regressions') {
        regressionError ||= !input.validity.valid || input.valueAsNumber > $(k+'Defects').valueAsNumber;
      } else invalid ||= !input.validity.valid;
    }
    invalid ||= $(k+'Missing').valueAsNumber > $('requirements').valueAsNumber;
  }
  $('qualityError').hidden = !enabled || !invalid;
  $('regressionError').hidden = !enabled || !regressionError;
  $('releaseError').hidden = !releaseError;
  invalid ||= regressionError || releaseError;
  $('matched').disabled = !ready || pairDemo;
  $('compareLoading').hidden = !importing;
  const pairError = importing ? '' : runs.map((r,i)=>r.error ? names[i]+' · '+t(r.error) : '').filter(Boolean).join(' / ');
  const error = badSeconds ? t('timeInvalid') : pairError;
  $('compareError').textContent = error;
  $('compareError').hidden = !error;
  $('keepPair').hidden = !pairError || badSeconds || !ready;
  $('compareReport').disabled = !ready || !!error;
  $('comparison').hidden = !ready || !!error;
  $('pairTable').replaceChildren();
  $('verdict').replaceChildren();
  $('pairTip').textContent = '';
  const result = ready && !error && !pairDemo ? compareRuns(...pairArgs()) : null;
  if (enabled && (invalid || !result?.audited)) $('compareReport').disabled = true;
  const trial = experimentText[lang];
  const different = result && rounds.length && result.left.provider !== rounds[0].left.provider;
  const unsafe = result && ![result.left.total,result.right.total].every(Number.isSafeInteger);
  $('saveRound').textContent = trial.saveRound;
  $('saveRound').disabled = !(result?.tokens || result?.qualityOnly) || !!different || !!unsafe || (enabled && invalid);
  $('roundHint').textContent = different ? trial.different : unsafe ? trial.badNumbers :
    result?.qualityOnly ? copy[result.reason] : result?.reason==='quality' ? copy.quality : trial.how;
  renderSeries();
  if (!ready || error) return;
  const view = comparisonView(...pairArgs());
  $('pairSource').textContent = pairDemo ? copy.synthetic : t('ready');
  $('pairScope').textContent = copy.scope;
  $('pairTip').hidden = !view.next;
  $('pairTip').textContent = view.next;
  $('verdict').append(...view.output.map(line=>node('p',line)));
  appendComparisonRows($('pairTable'),['',...view.names],view.rows);
}

function appendComparisonRows(table,header,rows) {
  for (const [i,row] of [header,...rows].entries()) {
    const tr = node('tr');
    row.forEach((value,j)=>{
      const cell = node(!i || !j ? 'th' : 'td',value);
      if (cell.tagName === 'TH') cell.scope = i ? 'row' : 'col';
      tr.append(cell);
    });
    table.append(tr);
  }
}

function renderSeries() {
  const t = experimentText[lang], rows = $('roundRows');
  $('series').hidden = !rounds.length;
  $('seriesReport').disabled = !rounds.length;
  const releaseTable = $('releaseSummary');
  releaseTable.replaceChildren();
  releaseTable.hidden = true;
  for (const id of ['seriesSummary','seriesNote','seriesTitle','roundHead','roundRows']) $(id).replaceChildren();
  if (!rounds.length) return;
  const {names,summary,details,note,detail,releaseRows} = seriesView(rounds,lang,$('generic').checked);
  if (releaseRows.length) {
    releaseTable.hidden = false;
    appendComparisonRows(releaseTable,[lang==='zh'?'发布检查':'Release checks',...names],releaseRows);
  }
  $('seriesTitle').textContent = t.title+' · '+rounds.length;
  $('seriesReport').textContent = t.seriesReport;
  $('seriesNote').textContent = note+'\n'+t.scope;
  for (const metric of summary) {
    const block = node('section',undefined,'seriesMetric');
    const heading = node('div',undefined,'row');
    heading.append(node('strong',metric.name),node('small',t.ties+' '+metric.ties));
    block.append(heading);
    metric.cells.forEach((c,i)=>{
      const line = node('div',undefined,'metricSide');
      line.append(node('span',names[i]),node('b',t.median+' '+c.median),node('span',t.rate+' '+c.rate));
      block.append(line);
    });
    $('seriesSummary').append(block);
  }
  $('roundCaption').textContent = detail;
  const head = node('tr');
  head.append(...[t.round,...names,''].map(title=>node('th',title)));
  $('roundHead').append(head);
  for (const [i,[number,left,right,basis]] of details.entries()) {
    const tr = node('tr'), action = node('td'), remove = node('button',t.removeRound,'link');
    remove.setAttribute('aria-label',t.removeRound+' · '+t.round+' '+number);
    remove.disabled = importing;
    remove.onclick = () => {
      rounds.splice(i,1);
      renderPair();
      (rows.querySelector('button') ?? $('aPrimaryButton')).focus();
    };
    action.append(remove);
    const title = node('th',number);
    title.scope = 'row';
    title.append(node('small',basis));
    tr.append(title,node('td',left),node('td',right),action);
    rows.append(tr);
  }
}

sides.forEach(setupCard);
$('releaseToggle').onchange = $('qualityToggle').onchange = $('requirements').oninput = () => {
  $('matched').checked = false;
  for (const k of sides) $(k+'Pass').checked = $(k+'Failed').checked = false;
  if (!$('qualityToggle').checked) {
    sides.forEach(resetAudit);
    $('releaseToggle').checked = false;
    $('requirements').value = '';
  } else if (!$('releaseToggle').checked) {
    for (const k of sides) for (const key of releaseFields) $(k+key).value = '';
  }
  renderPair();
};
$('saveRound').onclick = () => {
  if ($('saveRound').disabled || mode !== 'compare') return;
  const result = compareRuns(...pairArgs());
  if ((!result.tokens && !result.qualityOnly) || pairDemo || importing) return;
  rounds.push({...result,keys:runs.flatMap(r=>r.hashes)});
  clearPair(false);
  $('seriesReport').focus({preventScroll:true});
  $('series').scrollIntoView({block:'nearest'});
};
$('seriesReport').onclick = () => {
  if (rounds.length) downloadReport('burnreel-trials.md',seriesMarkdown(rounds,lang,$('generic').checked));
};
$('compareClear').onclick = () => clearPair();
$('keepPair').onclick = () => {
  for (const run of runs) run.error = '';
  renderPair();
  $('matched').focus();
};
$('generic').onchange = $('matched').onchange = renderPair;
$('compareReport').onclick = () => downloadReport('burnreel-comparison.md',compareMarkdown(...pairArgs()));
$('compareDemo').onclick = () => {
  clearPair();
  pairDemo = true;
  const a = example(), b = example();
  a.elapsedMs = 240000;
  b.elapsedMs = 300000;
  b.calls = b.calls.map(c=>({...c,fresh:Math.round(c.fresh*0.7)}));
  runs[0].sessions.push(measureFile(a));
  runs[1].sessions.push(measureFile(b));
  $('aPass').checked = $('bPass').checked = $('matched').checked = true;
  renderPair();
};

function renderModes() {
  $('singlePanel').hidden = mode === 'compare';
  $('comparePanel').hidden = mode !== 'compare';
  $('livePanel').hidden = mode !== 'live';
  $('open').hidden = mode === 'live';
  $('export').disabled = !data || (mode === 'live' && !!data.demo);
  $('singleTitle').textContent = t(mode === 'live'?'liveMode':'heading');
  $('singleIntro').textContent = t(mode === 'live'?'watchIntro':'intro');
  $('results').hidden = !data || (mode === 'live' && data.demo);
  for (const k of ['session','compare','live']) $(k+'Mode').setAttribute('aria-pressed',mode === k);
  if (mode === 'compare') renderPair();
  if (mode === 'live') renderWatch();
}

for (const k of ['session','compare','live']) $(k+'Mode').onclick = () => {
  if (mode === k) return;
  if (mode === 'live') stopWatch();
  if (mode === 'compare') clearPair();
  cancel();
  mode = k;
  show(example());
};
