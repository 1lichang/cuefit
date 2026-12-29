// All decisions about parsing, timing and match quality come from MoonBit.
const $ = id => document.getElementById(id);
const player = $('player'), raw = $('raw'), delta = $('delta');
const limit = 1800, pageSize = 80;
let original = [], edited = [], out = '', parseError = '', audioUrl = '';
let audioData, seconds = 0, sample = true, anchored = false, compare = false;
let subEpoch = 0, audioEpoch = 0, subBusy = false, soundBusy = false, page = 0;
let pairPending = false;
const problems = {srt:'', audio:''};
let timer = 0, raf = 0, activeKey = '';
const ends = new WeakMap();
const signed = n => (n > 0 ? '+' : '') + n + ' ms';
$('showGuide').onclick = () => {
  $('guideStart').textContent = sample
    ? '试试当前示例。' + example.note
    : '选好同一版本的字幕和音频，点“自动校时”。关闭说明后可以接着操作，当前文件和参数都会保留。';
  $('guide').showModal();
  $('guide').scrollTop = 0;
};
function time(ms) {
  const pad = n => String(n).padStart(2,'0');
  const h = Math.floor(ms / 3600000);
  return (h ? pad(h)+':' : '') + pad(Math.floor(ms/60000)%60) + ':' +
    pad(Math.floor(ms/1000)%60) + '.' + String(ms%1000).padStart(3,'0');
}
function report(message, kind = '') {
  $('note').className = 'note ' + kind;
  $('note').textContent = message;
}
function hint() {
  if (subBusy || soundBusy) return report('正在本地读取文件…');
  if (!original.length) return report('导入或粘贴一份 UTF-8 编码的 SRT 字幕。');
  if (!audioData) return report('导入同一版本的音频即可自动校时，也可直接手动调整。');
  if (sample) return report(example.note);
  report('将根据原字幕与声音的停顿推算偏移。建议导出前试听开头和结尾。');
}
function buttons() {
  const busy = subBusy || soundBusy || !$('fileNotice').hidden;
  $('auto').disabled = !original.length || !audioData || busy;
  $('save').disabled = !out || busy;
  $('play').disabled = $('seek').disabled = !audioData || soundBusy;
  $('compare').disabled = !audioData || !edited.length || soundBusy;
  $('jump').hidden = !audioData;
  $('take1').disabled = $('take2').disabled = !audioData || soundBusy;
  $('badge').textContent = sample ? '示例素材' : '本地文件';
  saveTip();
}
function saveTip() {
  $('saveHint').textContent = !$('fileNotice').hidden ? '已暂停导出，请先处理文件框下方的提示。' :
    compare ? '正在对比原字幕，导出仍用“校正后”的时间。' : '另存新文件，保留原字幕';
}
function setMode(two) {
  anchored = two;
  $('flat').setAttribute('aria-pressed',!two);
  $('two').setAttribute('aria-pressed',two);
  $('anchors').hidden = !two;
  $('shiftArea').hidden = two;
}
function reset() {
  setMode(false);
  delta.value = 0;
  $('radius').value = 10000;
  $('trim').checked = false;
  const first = original[0]?.start_ms ?? 0;
  const last = original.at(-1)?.start_ms ?? 0;
  $('x1').value = $('y1').value = first / 1000;
  $('x2').value = $('y2').value = (last > first ? last : (original[0]?.end_ms || 1000)) / 1000;
  setCompare(false);
}
function parse() {
  clearTimeout(timer);
  timer = 0;
  const input = raw.value;
  const data = input.length > 2000000 ? {error:'字幕文字超过 200 万字符，请分段处理'} :
    JSON.parse(edit(input,false,0,0,0,0,false));
  original = data.result?.cues || [];
  indexEnds(original);
  parseError = data.error || '';
  subBusy = false;
  page = 0;
  reset();
  hint();
  update();
}
// A successful audio read cannot acknowledge a failed subtitle replacement.
function notice(message = '', side = 'both') {
  if (side !== 'audio') problems.srt = message;
  if (side !== 'srt') problems.audio = message;
  const pending = [...new Set(Object.values(problems).filter(Boolean))];
  $('fileNotice').hidden = !pending.length;
  $('fileProblem').textContent = pending.join('　');
  const retry = problems.srt && problems.audio ? '请重新选择字幕和音频。' :
    problems.srt ? '请重新选择字幕。' : '请重新选择音频。';
  $('fileAdvice').textContent = pending.length
    ? retry + '如果要沿用页面上的文件，核对文件名后点“保留当前内容”。' : '';
  buttons();
}
$('keep').onclick = () => notice();
function parameters() {
  if (!anchored) {
    const n = delta.valueAsNumber;
    if (!Number.isInteger(n) || Math.abs(n) > 359999999) throw Error('请输入 100 小时以内的整数毫秒值');
    return [0,n,0,0];
  }
  return ['x1','y1','x2','y2'].map(id => {
    const n = $(id).valueAsNumber;
    if (!Number.isFinite(n) || n < 0 || n >= 360000) throw Error('同步点需要填写 0 至 360000 之间的秒数');
    return Math.round(n * 1000);
  });
}
function update() {
  edited = [];
  out = '';
  $('error').textContent = parseError;
  $('audit').textContent = '';
  const n = delta.valueAsNumber;
  $('direction').className = n ? 'active' : '';
  $('direction').textContent = n ? '整轨' + (n > 0 ? '推迟 ' : '提前 ') + Math.abs(n) + ' 毫秒，每次微调 100 ms。' :
    '字幕太早按 ＋，太晚按 −。每次调 100 毫秒。';
  if (original.length && !subBusy) {
    try {
      const result = JSON.parse(edit(raw.value,anchored,...parameters(),$('trim').checked));
      if (result.error) throw Error(result.error);
      const r = result.result;
      edited = r.cues;
      indexEnds(edited);
      out = result.srt;
      const issues = [];
      if (r.overlaps) issues.push('相邻重叠 ' + r.overlaps + ' 处');
      if (r.trimmed) issues.push('已裁短 ' + r.trimmed + ' 条');
      if (r.clipped) issues.push(r.clipped + ' 条字幕的起点已截到 0 秒');
      if (r.short_count) issues.push('不足 300 ms 的字幕 ' + r.short_count + ' 条');
      if (seconds && edited.some(c => c.end_ms > Math.round(seconds*1000))) issues.push('有字幕超过音频结尾');
      $('audit').textContent = issues.join(' · ');
    } catch (e) { $('error').textContent = e.message; }
  }
  buttons();
  renderRows();
  draw();
}
$('auto').onclick = () => {
  if ($('auto').disabled) return;
  const a = JSON.parse(estimate(raw.value,audioData.encoded,Number($('radius').value)));
  if (a.error || !a.reliable) {
    return report((a.error || a.reason + '，候选 ' + signed(a.delta_ms)) + '。未更改当前参数。','warn');
  }
  const checked = JSON.parse(edit(raw.value,false,0,a.delta_ms,0,0,$('trim').checked));
  if (checked.error) return report(checked.error + ' 未更改当前参数。','warn');
  setMode(false);
  delta.value = a.delta_ms;
  setCompare(false);
  update();
  report('已预览 ' + signed(a.delta_ms) + ' · 相关系数 ' + a.score.toFixed(2) +
    '。请试听后导出。','ok');
};
function manual() {
  const wasComparing = compare;
  if (wasComparing) setCompare(false);
  if (wasComparing) report('已切回校正后的字幕。点表格中的同一行可重新试听。');
  else if (anchored) report('按两个同步点预览。自动校时会切回整体偏移。');
  else if (original.length && delta.valueAsNumber) report('已手动调整。可试听或直接导出校正后的字幕。');
  else hint();
  update();
}
for (const i of [1,2]) $('take'+i).onclick = () => {
  $('y'+i).value = player.currentTime.toFixed(3);
  manual();
};
$('flat').onclick = () => { setMode(false); manual(); };
$('two').onclick = () => { setMode(true); manual(); };
$('reset').onclick = () => { reset(); manual(); };
$('radius').onchange = hint;
$('minus').onclick = () => { delta.value = Number(delta.value)-100; manual(); };
$('plus').onclick = () => { delta.value = Number(delta.value)+100; manual(); };
for (const id of ['delta','x1','y1','x2','y2','trim']) $(id).oninput = manual;

function clearSound() {
  player.pause();
  player.removeAttribute('src');
  player.load();
  if (audioUrl) URL.revokeObjectURL(audioUrl);
  audioUrl = '';
  audioData = null;
  seconds = 0;
  $('audioName').textContent = '选择音频文件';
  setCompare(false);
}
function exitExample() {
  if (!sample) return;
  sample = false;
  ++audioEpoch;
  soundBusy = false;
  clearSound();
  raw.value = '';
  $('paste').open = false;
  $('subName').textContent = '选择字幕文件';
  parse();
}
function metadata(file) {
  const probe = new Audio();
  const url = URL.createObjectURL(file);
  return new Promise((resolve,reject) => {
    const timeout = setTimeout(() => finish(NaN),12000);
    function finish(duration) {
      clearTimeout(timeout);
      probe.onerror = probe.onloadedmetadata = null;
      probe.removeAttribute('src');
      probe.load();
      URL.revokeObjectURL(url);
      if (!Number.isFinite(duration)) return reject(Error('音频无法读取，请转为 WAV 或 MP3'));
      if (duration > limit || duration < 3) return reject(Error('音频需在 3 秒到 30 分钟之间'));
      resolve();
    }
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => finish(probe.duration);
    probe.onerror = () => finish(NaN);
    probe.src = url;
  });
}
async function readSound(file, epoch) {
  if (file.size > 80*1024*1024) throw Error('音频超过 80 MiB，请压缩或分段处理');
  await metadata(file);
  if (epoch !== audioEpoch) return;
  const bytes = await file.arrayBuffer();
  if (epoch !== audioEpoch) return;
  const pcm = JSON.parse(wav(new Uint8Array(bytes)));
  let next, duration;
  if (pcm.db) {
    duration = pcm.samples/pcm.sample_rate;
    next = {levels:Int8Array.from(pcm.db),encoded:pcm.db.map(v => String.fromCharCode(v+133)).join('')};
  } else {
    const decoder = new OfflineAudioContext(1,1,16000);
    const buf = await decoder.decodeAudioData(bytes);
    if (epoch !== audioEpoch) return;
    duration = buf.duration;
    if (duration > limit || duration < 3) throw Error('解码后的音频需在 3 秒到 30 分钟之间');
    next = energy(Array.from({length:buf.numberOfChannels},(_,i) => buf.getChannelData(i)),buf.sampleRate);
  }
  if (duration > limit || duration < 3) throw Error('解码后的音频需在 3 秒到 30 分钟之间');
  return {next, duration};
}
async function readSub(file) {
  if (file.size > 4*1024*1024) throw Error('字幕不能超过 4 MiB');
  const src = new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
  if (src.length > 2000000) throw Error('字幕超过 200 万字符，请分段处理。');
  const check = JSON.parse(edit(src,false,0,0,0,0,false));
  if (check.error) throw Error(check.error);
  return src;
}
// A pair dropped in one gesture must either replace both files or neither.
// Independent file selections can still finish in either order.
function cancelReads(side) {
  if (side !== 'audio' || pairPending) {
    ++subEpoch;
    if (timer) parse();
    subBusy = false;
  }
  if (side !== 'srt' || pairPending) {
    ++audioEpoch;
    soundBusy = false;
  }
  pairPending = false;
}
async function loadFiles(sub, audio, demoName = '') {
  const pair = !!(sub && audio);
  const side = pair ? 'both' : sub ? 'srt' : 'audio';
  cancelReads(side);
  if (!pair && !demoName) exitExample();
  const s = subEpoch, a = audioEpoch;
  const stale = () => (sub && s !== subEpoch) || (audio && a !== audioEpoch);
  player.pause();
  pairPending = pair;
  if (sub) subBusy = true;
  if (audio) soundBusy = true;
  update();
  hint();
  let readingSub = !!sub;
  let src, sound, url;
  try {
    if (sub) src = await readSub(sub);
    if (stale()) return;
    readingSub = false;
    if (audio) {
      sound = await readSound(audio, a);
      if (stale()) return;
      url = URL.createObjectURL(audio);
    }
  } catch (e) {
    if (stale()) return;
    pairPending = false;
    if (sub) subBusy = false;
    if (audio) soundBusy = false;
    const fallback = readingSub ? '请使用 UTF-8 编码的 SRT 字幕。' : '音频解码失败，请尝试 WAV 或 MP3。';
    const prefix = pair ? '成对导入失败，请核对两个文件名。' : sub ? '字幕未导入。' : '音频未导入。';
    notice(prefix + (e.name === 'Error' ? e.message : fallback), side);
    hint();
    update();
    return;
  }
  pairPending = false;
  const replacedAudio = !!audioData && !!audio;
  if (pair) {
    sample = false;
    $('paste').open = false;
  }
  if (audio) {
    clearSound();
    audioData = sound.next;
    seconds = sound.duration;
    player.src = audioUrl = url;
    $('audioName').textContent = demoName || audio.name;
    soundBusy = false;
  }
  notice('',side);
  if (sub) {
    raw.value = src;
    $('subName').textContent = sub.name;
    parse();
  } else {
    if (replacedAudio) reset();
    hint();
    update();
    if (replacedAudio && !sample && !subBusy) report('已更换音频并重置校时参数，请重新校时。');
  }
}
function rejectFiles(side, message) {
  cancelReads(side);
  notice(message,side);
  hint();
  update();
}
const isSub = f => /\.(srt|txt)$/i.test(f.name);
function openFiles(files, side) {
  if (!files.length) return;
  if (files.length > 1) {
    const subs = files.filter(isSub);
    const sounds = files.filter(f => !isSub(f) && (f.type.startsWith('audio/') || /\.(wav|mp3|m4a|ogg|flac|aac|opus)$/i.test(f.name)));
    if (files.length !== 2 || subs.length !== 1 || sounds.length !== 1)
      return rejectFiles('both','请同时拖入一份 SRT 字幕和一份音频，或分别选择文件。');
    return loadFiles(subs[0],sounds[0]);
  }
  const file = files[0];
  if (side === 'srt') {
    if (!isSub(file)) return rejectFiles(side,'字幕入口只接受 .srt 或 .txt。音频请放到右侧。');
    return loadFiles(file,null);
  }
  if (/\.(srt|vtt|txt|ass)$/i.test(file.name)) return rejectFiles(side,'这里需要音频，SRT 请放到左侧字幕入口。');
  return loadFiles(null,file);
}
for (const [id, buttonId] of [['srt','subButton'],['audio','audioButton']]) {
  const input = $(id), button = $(buttonId);
  button.onclick = () => input.click();
  input.onchange = () => { openFiles(Array.from(input.files),id); input.value = ''; };
  button.ondragover = e => { e.preventDefault(); button.classList.add('over'); };
  button.ondragleave = () => button.classList.remove('over');
  button.ondrop = e => {
    e.preventDefault();
    button.classList.remove('over');
    openFiles(Array.from(e.dataTransfer.files),id);
  };
}
raw.oninput = () => {
  clearTimeout(timer);
  timer = 0;
  cancelReads('srt');
  if (sample) {
    ++audioEpoch;
    soundBusy = false;
    clearSound();
  }
  notice('','srt');
  sample = false;
  $('subName').textContent = '手动编辑.srt';
  subBusy = true;
  original = [];
  parseError = '';
  update();
  hint();
  timer = setTimeout(parse,200);
};
$('save').onclick = () => {
  if (!out || $('save').disabled) return;
  const file = new Blob(['\ufeff',out.replace(/\n/g,'\r\n')],{type:'application/x-subrip;charset=utf-8'});
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = ($('subName').textContent.replace(/\.(srt|txt)$/i,'') || 'captions') + '.cuefit.srt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href),30000);
  $('saveHint').textContent = '已请求下载，请查看浏览器下载记录';
};
