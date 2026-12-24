Object.assign(ui.en,{
  watchIntro:'Follow a growing JSONL file in this tab.',
  watchStart:'Start watching',watchStop:'Stop and clear',manual:'Select / refresh manually',
  budget:'Token limit',budgetReached:'Token limit crossed',watchIdle:'Choose a file to establish a baseline.',
  watching:'Watching · checks about every 3 seconds',watchStopped:'Stopped · data cleared',
  choosing:'Waiting for a file…',watchEmpty:'No usage yet. Waiting for new records.',
  manualReady:'Manual mode · reselect the same file to check for new calls.',
  denied:'File unavailable or permission lost. Choose it again.',
  changedFile:'File shrank or earlier content changed. Start a new watch.',
  unsupportedPicker:'Automatic watching is unavailable here. Use manual refresh.',
  watchHelp:'Only new events trigger in-page alerts. Keep this tab open. First read sets the baseline.',
  invalidBudget:'Enter a positive whole token limit.',limitHint:'Optional'
});
Object.assign(ui.zh,{
  watchIntro:'跟踪一个正在写入的 JSONL 文件。',
  watchStart:'开始跟踪',watchStop:'停止并清除',manual:'手动选择或刷新',
  budget:'Token 提醒值',budgetReached:'达到提醒值',watchIdle:'请先选择文件，建立用量基线。',
  watching:'跟踪中 · 约每 3 秒检查一次',watchStopped:'已停止并清除',
  choosing:'正在选择文件…',watchEmpty:'尚无用量，等待写入新记录。',
  manualReady:'手动模式 · 重选同一文件即可检查新增调用。',
  denied:'文件不可用或读取权限已失效，请重新选择。',
  changedFile:'文件缩短、原有内容或记录类型改变，请重新开始跟踪。',
  unsupportedPicker:'当前浏览器无法自动跟踪，请使用手动刷新。',
  watchHelp:'首次读取建立基线，只在页面内提醒新增事件。请保持页面打开。',
  invalidBudget:'提醒值须为正整数。',limitHint:'选填'
});

let watchEpoch = 0, timer, watchState = 'watchIdle', observed, alarms = [];
let pickerActive = false;
const alarmNodes = new WeakMap();

function renderWatch() {
  const supported = typeof window.showOpenFilePicker === 'function';
  $('watchStart').disabled = !supported || pickerActive;
  $('watchStop').disabled = !observed && !pickerActive && watchState !== 'loading';
  $('manual').disabled = pickerActive || watchState === 'loading';
  $('budget').placeholder = t('limitHint');
  const status = $('watchState');
  if (status.textContent !== t(watchState)) status.textContent = t(watchState);
  $('watchHelp').textContent = (!supported ? t('unsupportedPicker')+' ' : '') +
    t('watchHelp') + (!$('budget').validity.valid ? ' '+t('invalidBudget') : '');
  renderAlarms();
}

function renderAlarms() {
  const area = $('alarms');
  const stale = new Set(area.children);
  area.toggleAttribute('hidden',!alarms.length);
  // Surviving alerts stay in order. Moving a focused button would blur it.
  for (const info of alarms) {
    const budget = info.kind === 'budget';
    const item = alarmNodes.get(info) ?? node(budget ? 'p' : 'button');
    let label;
    if (budget) {
      label = t('budgetReached')+' · '+fmt(info.limit)+' · '+fmt(info.tokens)+' tokens';
    } else {
      const d = describe(info,data.calls,lang);
      label = d.title+' · '+d.span+' · '+d.detail;
      item.onclick = () => {
        select(info.end,info,true);
        $('inspect').scrollIntoView({block:'nearest'});
      };
    }
    if (item.textContent !== label) item.textContent = label;
    if (!stale.delete(item)) {
      alarmNodes.set(info,item);
      area.append(item);
    }
  }
  for (const item of stale) item.remove();
}

function stopWatch(state = 'watchStopped') {
  ++watchEpoch;
  clearTimeout(timer);
  cancel();
  observed = null;
  alarms = [];
  pickerActive = false;
  watchState = state;
  show(example());
}

async function updateObserved(file,epoch) {
  if (observed && file.size < observed.size) throw 'changedFile';
  if (pickerActive && file.size === observed?.size && file.lastModified === observed.modified) return;
  const prefix = observed && {size:observed.size,digest:observed.digest};
  const {session,digest} = await readLocal(file,false,true,prefix);
  if (epoch !== watchEpoch) return;
  const last = observed?.session;
  if (last && (!session || session.source !== last.source || session.provider !== last.provider ||
      session.calls.length < last.calls.length)) throw 'changedFile';
  const hadBaseline = !!observed;
  observed = {session,size:file.size,modified:file.lastModified,digest};
  if (!session) {
    watchState = 'watchEmpty';
    renderWatch();
    return;
  }
  const threshold = $('budget');
  const baseline = hadBaseline && !last ? {...session,calls:[]} : last;
  // Follow the same alert even if a late reply changes its call number.
  alarms = watchSignals(baseline,session,threshold.validity.valid ? threshold.valueAsNumber : 0,alarms,
    (prior,next) => alarmNodes.set(next,alarmNodes.get(prior)));
  watchState = pickerActive ? 'watching' : 'manualReady';
  show(session,'',last);
}

async function poll(handle,epoch) {
  if (epoch !== watchEpoch) return;
  try {
    const file = await handle.getFile();
    if (epoch !== watchEpoch) return;
    await updateObserved(file,epoch);
    if (epoch === watchEpoch) timer = setTimeout(()=>poll(handle,epoch),3000);
  } catch (error) {
    if (epoch === watchEpoch) stopWatch(typeof error === 'string' ? error : 'denied');
  }
}

$('watchStart').onclick = async () => {
  stopWatch('choosing');
  const epoch = watchEpoch;
  pickerActive = true;
  renderWatch();
  try {
    const [handle] = await window.showOpenFilePicker({
      multiple:false,types:[{description:'JSONL',accept:{'application/json':['.jsonl']}}]
    });
    if (epoch === watchEpoch) await poll(handle,epoch);
  } catch (error) {
    if (epoch === watchEpoch) stopWatch(error.name === 'AbortError' ? 'watchStopped' : 'denied');
  }
};
$('watchStop').onclick = () => stopWatch();
$('budget').oninput = renderWatch;
$('manual').onclick = () => {
  const epoch = ++watchEpoch;
  const picker = $('watchFile').cloneNode();
  $('watchFile').replaceWith(picker);
  picker.onchange = async () => {
    const [file] = picker.files;
    picker.value = '';
    if (epoch !== watchEpoch || mode !== 'live' || pickerActive || !file) return;
    watchState = 'loading';
    renderWatch();
    try { await updateObserved(file,epoch); }
    catch (error) {
      if (epoch === watchEpoch) stopWatch(typeof error === 'string' ? error : 'READ');
    }
  };
  picker.click();
};
