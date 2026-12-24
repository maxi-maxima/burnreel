const $ = id => document.getElementById(id);
const ui = {
  en: {
    nextSteps:'Next steps',
    private:'Local only', heading:'Session breakdown',
    intro:'Drop a Codex or Claude Code JSONL file here.', find:'Where are my logs?',
    open:'Open JSONL', save:'Export report', loading:'Reading locally…', reset:'Clear file',
    example:'Example session', local:'Your session', calls:' calls', total:'Total tokens',
    fresh:'New input', cached:'Cache reads', output:'Output', timeline:'Tokens per call',
    all:'All tokens', exclude:'Exclude reads', findings:'What to check', call:'Call',
    hint:'Select a bar or use the arrow keys to inspect a call.', compact:'Tap a bar to inspect.',
    prevPage:'Previous page', nextPage:'Next page', back:'Previous call', forward:'Next call',
    readShare:' of input cached', line:'Line ', more:'Show more', close:'Got it', drop:'Drop one JSONL file',
    caution:'Tool matches are approximate. Token counts alone cannot determine cost.',
    limits:'One UTF-8 .jsonl file, up to 64 MiB, 4 MiB per line and 50,000 calls. Uncompress it first. New input includes cache writes. Your file stays in this tab.',
    formats:'Look in your home folder (~). Enable hidden files in your file manager. These are the default locations.',
    model:'Model', tool:'Tool', shell:'Shell', edit:'Edit', read:'Read', wait:'Wait', mixed:'Multiple tools',
    defaultTip:'Compare adjacent calls to see which part of the request grew.',
    ONE:'Choose one .jsonl file at a time.', UTF8:'Choose an uncompressed UTF-8 file.',
    EMPTY:'The chosen file is empty.', UNSUPPORTED:'No supported usage records found. Check the file format.',
    MIXED:'This file mixes Codex and Claude Code logs. Open a single session.',
    SIZE_LIMIT:'File exceeds 64 MiB.', LINE_LIMIT:'A line exceeds 4 MiB.', CALL_LIMIT:'More than 50,000 calls.',
    READ:'Could not read this file. Try a modern browser with local workers enabled.'
  },
  zh: {
    nextSteps:'优化建议',
    private:'仅本地处理', heading:'会话用量分析',
    intro:'拖入 Codex 或 Claude Code 的 JSONL 文件。', find:'日志在哪？',
    open:'打开 JSONL', save:'导出报告', loading:'正在本地读取…', reset:'清除文件',
    example:'模拟示例', local:'本地会话', calls:' 次调用', total:'Token 总量',
    fresh:'新增输入', cached:'缓存读取', output:'输出', timeline:'每次调用的用量',
    all:'全部', exclude:'排除缓存读取', findings:'排查线索', call:'调用',
    hint:'点击柱子或使用左右方向键查看单次用量。', compact:'点柱子查看详情。',
    prevPage:'上一页', nextPage:'下一页', back:'上一次调用', forward:'下一次调用',
    readShare:' 的输入来自缓存', line:'原文件第 ', more:'显示更多', close:'知道了', drop:'拖入一个 JSONL 文件',
    caution:'工具由相邻记录推断，实际费用请查看对应平台的账单。',
    limits:'一次打开一个 UTF-8 编码的 .jsonl 文件。上限为 64 MiB、单行 4 MiB、50,000 次调用。请先解压。新增输入含缓存写入。文件仅在当前页面处理。',
    formats:'在用户主目录（~）中打开下列默认路径。若看不到文件夹，请在文件管理器中开启显示隐藏文件。',
    model:'模型', tool:'工具', shell:'终端', edit:'编辑', read:'读取', wait:'等待', mixed:'多个工具',
    defaultTip:'对照前后两次调用，看哪一部分用量增长最多。',
    ONE:'请一次选择一个 .jsonl 文件。', UTF8:'请选择解压后的 UTF-8 文件。',
    EMPTY:'文件为空。', UNSUPPORTED:'未找到支持的用量记录，请检查文件格式。',
    MIXED:'文件同时包含 Codex 和 Claude Code 的记录。请打开单个会话。',
    SIZE_LIMIT:'文件超过 64 MiB。', LINE_LIMIT:'单行超过 4 MiB。', CALL_LIMIT:'调用超过 50,000 次。',
    READ:'无法读取，请使用允许本地后台解析的新版浏览器。'
  }
};
const keys = ['fresh', 'cached', 'output'];
const fmt = n => n.toLocaleString('en-US');
const mobile = matchMedia('(max-width: 680px)');
const medium = matchMedia('(max-width: 980px)');
const capacity = () => mobile.matches ? 10 : medium.matches ? 22 : 36;
let lang = navigator.language.startsWith('zh') ? 'zh' : 'en';
let data, summary, selected, inspecting, activeIssue, visibleIssues, task, errorCode, exclude;
const focusedBar = () => $('bars').querySelector('button:focus');
const t = key => ui[lang][key];

function node(tag, text, cls) {
  const el = document.createElement(tag);
  if (text !== undefined) el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

function issueAt(index, kind) {
  const covers = i => i.start <= index && index <= i.end;
  const source = kind === 'spike' ? alarms : summary.issues;
  return (kind && source.find(i => i.kind === kind && covers(i))) || summary.issues.find(covers);
}

function show(session, error = '', previous) {
  data = session;
  summary = analyze(data);
  errorCode = error;
  if (!previous) {
    visibleIssues = 5;
    inspecting = exclude = false;
  }
  if (previous && (inspecting || focusedBar())) {
    // Follow the inspected call, even if a late Claude reply changes its number and line.
    selected = splitPositions(previous, session)?.forward[selected] ?? selected;
    activeIssue = issueAt(selected, activeIssue?.kind);
  } else {
    selected = summary.peak;
    activeIssue = summary.issues[0];
  }
  $('results').hidden = false;
  $('loading').hidden = true;
  render();
}

function render() {
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
  $('lang').textContent = lang === 'zh' ? 'English' : '中文';
  document.querySelectorAll('[data-t]').forEach(el => { el.textContent = t(el.dataset.t); });
  renderModes();
  for (const id of ['prevPage','nextPage','back','forward']) $(id).setAttribute('aria-label', t(id));
  $('error').textContent = errorCode ? t(errorCode) + ' ' + t('example') + ' ↓' : '';
  $('error').hidden = !errorCode;
  if (!data) return;
  $('source').textContent = t(data.demo ? 'example' : 'local');
  $('reset').hidden = !!data.demo;
  $('provider').textContent = data.provider;
  $('count').textContent = fmt(data.calls.length) + t('calls');
  const warnings = diagnosticsText(data, lang);
  $('warnings').textContent = warnings;
  $('warnings').hidden = !warnings;
  for (const key of ['total', ...keys]) $(key).textContent = fmt(summary.totals[key]);
  renderFindings();
  const advice = recommendations(data,lang,summary);
  $('nextSteps').hidden = !advice.length;
  $('advice').replaceChildren(...advice.map(item=>{
    const button = node('button',item.text);
    button.onclick = () => {
      select(item.index,undefined,true);
      $('inspect').scrollIntoView({block:'nearest'});
    };
    return button;
  }));
  renderPlot(focusedBar());
  inspect();
}

function renderPlot(held = null) {
  if (!data) return;
  const {calls} = data;
  const count = capacity(), [start, end] = pageFor(calls.length, selected, count);
  const value = call => sizeOf(call) - (exclude ? call.cached : 0);
  const max = Math.max(...calls.slice(start,end).map(value));
  const step = 10 ** Math.max(0, Math.floor(Math.log10(max || 1)) - 1);
  const top = Math.max(4, Math.ceil(max / (4 * step)) * 4 * step);
  const axis = n => n < 1000 ? n : new Intl.NumberFormat('en-US',{notation:'compact',maximumSignificantDigits:3}).format(n);
  $('scale').replaceChildren();
  for (let i = 0; i <= 4; i++) {
    const tick = node('span',axis(top * (4 - i) / 4));
    tick.style.top = (i * 25) + '%';
    $('scale').append(tick);
  }
  $('all').setAttribute('aria-pressed', !exclude);
  $('exclude').setAttribute('aria-pressed', exclude);
  const bars = $('bars');
  bars.setAttribute('aria-label', t('timeline'));
  // Rebuild around the focused button. Removing or moving it would break keyboard navigation.
  if (held) {
    for (const bar of [...bars.children]) if (bar !== held) bar.remove();
    held.replaceChildren();
  } else bars.replaceChildren();
  for (let i = start; i < end; i++) {
    const c = calls[i], button = i === selected && held ? held : node('button');
    button.title = '#' + (i + 1) + ' · ' + fmt(value(c)) + ' tokens';
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-pressed', i === selected);
    button.tabIndex = i === selected ? 0 : -1;
    for (const key of ['cached','fresh','output']) {
      if ((exclude && key === 'cached') || !c[key]) continue;
      const part = node('i', undefined, key);
      part.style.height = (c[key] * 100 / top) + '%';
      button.append(part);
    }
    // Long call numbers use the caption so they cannot collide with the next bar.
    if (end < 100 && (i === selected || ((i === start || (i + 1) % (mobile.matches ? 2 : 4) === 0) && Math.abs(i-selected) > 1)))
      button.append(node('span', i === selected ? '#' + (i+1) : i+1));
    button.onclick = () => select(i, undefined, true);
    if (button !== held) bars.insertBefore(button, i < selected ? held : null);
  }
  const current = '#' + (selected + 1) + ' · ' + fmt(value(calls[selected])) + ' tokens';
  $('hint').textContent = current + (mobile.matches ? '' : '     ' + t('hint'));
  $('pages').hidden = calls.length <= count;
  $('range').textContent = (start + 1) + '-' + end;
  $('prevPage').disabled = start === 0;
  $('nextPage').disabled = end === calls.length;
}

function renderFindings() {
  $('issueCount').textContent = fmt(summary.issues.length);
  $('findings').replaceChildren();
  for (const issue of summary.issues.slice(0,visibleIssues)) {
    const d = describe(issue, data.calls, lang);
    const button = node('button');
    const label = node('span');
    label.append(node('strong',d.title),node('small',d.span + ' · ' + d.reference));
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    const use = document.createElementNS(svg.namespaceURI,'use');
    use.setAttribute('href', '#' + issue.kind);
    svg.setAttribute('aria-hidden','true');
    svg.append(use);
    button.append(svg,label,node('span',d.detail,'detail'),node('span','›','chevron'));
    button.onclick = () => {
      select(issue.end, issue);
      if (medium.matches) $('inspect').scrollIntoView({block:'nearest'});
    };
    $('findings').append(button);
  }
  $('more').hidden = visibleIssues >= summary.issues.length;
}

function inspect() {
  const c = data.calls[selected];
  $('back').disabled = selected === 0;
  $('forward').disabled = selected === data.calls.length - 1;
  $('number').textContent = '#' + (selected + 1);
  $('location').textContent = t('line') + c.line + (lang === 'zh' ? ' 行' : '') + ' · ' + t(c.action);
  $('callTotal').textContent = fmt(sizeOf(c)) + ' tokens';
  $('ratio').textContent = percent(share(c)) + t('readShare');
  $('parts').replaceChildren();
  $('stack').replaceChildren();
  for (const key of keys) {
    const bar = node('i', undefined, key);
    bar.style.width = (c[key] * 100 / sizeOf(c)) + '%';
    $('stack').append(bar);
    const term = node('dt');
    term.append(node('i', undefined, key), t(key));
    $('parts').append(term,node('dd',fmt(c[key])));
  }
  $('tip').textContent = activeIssue ? describe(activeIssue, data.calls, lang).tip : t('defaultTip');
  Array.from($('findings').children).forEach((btn, i) =>
    btn.setAttribute('aria-pressed', summary.issues[i] === activeIssue));
}

function select(index, issue, focusBar) {
  inspecting = true;
  selected = Math.max(0, Math.min(data.calls.length - 1, index));
  activeIssue = issue ?? issueAt(selected);
  renderPlot();
  inspect();
  if (focusBar) $('bars').querySelector('[aria-pressed=true]').focus({preventScroll:true});
}

function cancel() {
  if (task) {
    task.reject('CANCELLED');
    task.worker.terminate();
    URL.revokeObjectURL(task.url);
    task = null;
  }
}

function readLocal(file,compare = false,live = false,prefix = null) {
  return new Promise((resolve,reject) => {
    if (!file?.name.toLowerCase().endsWith('.jsonl')) return reject('ONE');
    if (file.size > 64 * 1024 ** 2) return reject('SIZE_LIMIT');
    const url = URL.createObjectURL(new Blob([workerText], {type:'text/javascript'}));
    try {
      const worker = new Worker(url);
      task = {worker, url, reject};
      const finish = result => {
        if (task?.worker !== worker) return;
        if (result.error) reject(result.error);
        else resolve(result);
        cancel();
      };
      worker.onmessage = event => finish(event.data);
      worker.onerror = () => finish({error:'READ'});
      worker.postMessage({file,compare,live,prefix});
    } catch {
      reject('READ');
      URL.revokeObjectURL(url);
      cancel();
    }
  });
}

async function openFiles(files) {
  cancel();
  if (files.length !== 1) return show(example(),'ONE');
  data = summary = activeIssue = null;
  errorCode = '';
  $('results').hidden = $('error').hidden = true;
  $('loading').hidden = false;
  try {
    const result = await readLocal(files[0]);
    show(result.session);
  } catch (code) {
    if (code !== 'CANCELLED') show(example(),code);
  }
}

$('bars').onkeydown = event => {
  const move = {ArrowLeft:selected - 1, ArrowRight:selected + 1, Home:0, End:data.calls.length - 1};
  if (!Object.hasOwn(move,event.key)) return;
  event.preventDefault();
  select(move[event.key], undefined, true);
};
$('back').onclick = () => select(selected - 1);
$('forward').onclick = () => select(selected + 1);
$('prevPage').onclick = () => select(pageFor(data.calls.length, selected, capacity())[0] - capacity());
$('nextPage').onclick = () => select(pageFor(data.calls.length, selected, capacity())[1]);
$('more').onclick = () => { visibleIssues += 10; renderFindings(); inspect(); };
$('all').onclick = () => { exclude = false; renderPlot(); };
$('exclude').onclick = () => { exclude = true; renderPlot(); };
$('lang').onclick = () => { lang = lang === 'zh' ? 'en' : 'zh'; render(); };
$('help').onclick = () => $('paths').showModal();
$('close').onclick = () => $('paths').close();
$('open').onclick = () => $('file').click();
$('file').onchange = event => {
  if (event.target.files.length) openFiles(event.target.files);
  event.target.value = '';
};
$('reset').onclick = () => {
  if (mode === 'live') return stopWatch();
  cancel();
  show(example());
};
function downloadReport(filename,content) {
  const link = node('a');
  link.download = filename;
  link.href = URL.createObjectURL(new Blob([content],{type:'text/markdown;charset=utf-8'}));
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
$('export').onclick = () => {
  if (data && (mode === 'session' || (mode === 'live' && !data.demo))) {
    downloadReport('burnreel' + (data.demo ? '-example' : '') + '.md',markdown(data,lang));
  }
};
document.ondragover = event => {
  event.preventDefault();
  if (mode === 'session' && event.dataTransfer.types.includes('Files')) $('drop').hidden = false;
};
document.ondragleave = event => { if (!event.relatedTarget) $('drop').hidden = true; };
document.ondrop = event => {
  event.preventDefault();
  $('drop').hidden = true;
  if (mode === 'session' && event.dataTransfer.files.length) openFiles(event.dataTransfer.files);
};
for (const query of [mobile, medium]) query.onchange = () => renderPlot(focusedBar());
