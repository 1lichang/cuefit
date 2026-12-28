// All decisions about parsing, timing and match quality come from MoonBit.
const $ = id => document.getElementById(id);
const player = $('player'), raw = $('raw'), delta = $('delta');
const limit = 1800, pageSize = 80;
let original = [], edited = [], out = '', parseError = '', audioUrl = '';
let audioData, seconds = 0, sample = true, anchored = false, compare = false;
let subEpoch = 0, audioEpoch = 0, subBusy = false, soundBusy = false, page = 0;
let timer = 0, raf = 0, activeKey = '';
const ends = new WeakMap();
const signed = n => (n > 0 ? '+' : '') + n + ' ms';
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
  $('play').disabled = $('seek').disabled = !audioData;
  $('compare').disabled = !audioData || !edited.length;
  $('jump').hidden = !audioData;
  $('take1').disabled = $('take2').disabled = !audioData;
  $('badge').textContent = sample ? '示例素材' : '本地文件';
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
function notice(message = '') {
  $('fileNotice').hidden = !message;
  $('fileProblem').textContent = message;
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
  $('saveHint').textContent = '另存新文件，保留原字幕';
  const n = delta.valueAsNumber;
  $('direction').className = n ? 'active' : '';
  $('direction').textContent = n ? '整轨' + (n > 0 ? '推迟 ' : '提前 ') + Math.abs(n) + ' 毫秒，每次微调 100 ms。' :
    '负值提前，正值推迟。每次微调 100 ms。';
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
      if (r.clipped) issues.push('起点截至零 ' + r.clipped + ' 条');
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
  if (sample && !anchored && Number(delta.value)) report('已手动调整。可播放对比或重新自动校时。');
  else if (anchored) report('按两个同步点预览。自动校时会切回整体偏移。');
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
async function loadSound(file,name) {
  const epoch = ++audioEpoch;
  const replacing = !!audioData;
  player.pause();
  soundBusy = true;
  update();
  hint();
  try {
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
    if (epoch !== audioEpoch) return;
    if (duration > limit || duration < 3) throw Error('解码后的音频需在 3 秒到 30 分钟之间');
    clearSound();
    if (replacing) reset();
    audioData = next;
    seconds = duration;
    player.src = audioUrl = URL.createObjectURL(file);
    $('audioName').textContent = name;
    soundBusy = false;
    hint();
    if (replacing && !sample) report('已更换音频并重置校时参数，请重新校时。');
  } catch (e) {
    if (epoch !== audioEpoch) return;
    soundBusy = false;
    hint();
    notice(e.name === 'Error' ? e.message : '音频解码失败，请尝试 WAV 或 MP3。');
  }
  update();
}
async function loadSub(file) {
  const epoch = ++subEpoch;
  if (subBusy && timer) parse();
  player.pause();
  subBusy = true;
  update();
  hint();
  try {
    if (file.size > 4*1024*1024) throw Error('字幕不能超过 4 MiB');
    const src = new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
    if (epoch !== subEpoch) return;
    if (src.length > 2000000) throw Error('字幕超过 200 万字符，请分段处理。');
    const check = JSON.parse(edit(src,false,0,0,0,0,false));
    if (check.error) throw Error(check.error);
    raw.value = src;
    $('subName').textContent = file.name;
    parse();
  } catch (e) {
    if (epoch !== subEpoch) return;
    subBusy = false;
    hint();
    notice(e.name === 'Error' ? e.message : '读取失败，请使用 UTF-8 编码的 SRT 字幕。');
    update();
  }
}
for (const [id, buttonId] of [['srt','subButton'],['audio','audioButton']]) {
  const input = $(id), button = $(buttonId);
  const open = file => {
    if (!file) return;
    if (id === 'srt' && !/\.(srt|txt)$/i.test(file.name)) return notice('字幕入口只接受 .srt 或 .txt。音频请放到右侧。');
    if (id === 'audio' && /\.(srt|vtt|txt|ass)$/i.test(file.name)) return notice('这里需要音频，SRT 请放到左侧字幕入口。');
    notice();
    exitExample();
    if (id === 'srt') loadSub(file);
    else loadSound(file,file.name);
  };
  button.onclick = () => input.click();
  input.onchange = () => { open(input.files[0]); input.value = ''; };
  button.ondragover = e => { e.preventDefault(); button.classList.add('over'); };
  button.ondragleave = () => button.classList.remove('over');
  button.ondrop = e => { e.preventDefault(); button.classList.remove('over'); open(e.dataTransfer.files[0]); };
}
raw.oninput = () => {
  ++subEpoch;
  if (sample) {
    ++audioEpoch;
    soundBusy = false;
    clearSound();
  }
  notice();
  sample = false;
  $('subName').textContent = '手动编辑.srt';
  subBusy = true;
  original = [];
  parseError = '';
  update();
  hint();
  clearTimeout(timer);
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

