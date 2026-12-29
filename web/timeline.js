function draw() {
  const canvas = $('plot'), ctx = canvas.getContext('2d');
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const pixel = Math.min(2,window.devicePixelRatio || 1);
  canvas.width = w*pixel;
  canvas.height = h*pixel;
  ctx.scale(pixel,pixel);
  const total = seconds*1000 || Math.max(1000,...[original,edited].map(list => list.reduce((m,c) => Math.max(m,c.end_ms),0)));
  const ticks = Math.max(2,Math.floor(w/92));
  ctx.font = '11px Consolas,monospace';
  for (let i=0;i<=ticks;i++) {
    const x = i*w/ticks;
    ctx.fillStyle = '#92a9ba';
    ctx.textAlign = i === 0 ? 'left' : i === ticks ? 'right' : 'center';
    ctx.fillText(time(Math.round(total*i/ticks)).split('.')[0],x,12);
    ctx.fillStyle = '#223b4f';
    ctx.fillRect(x,22,1,108);
  }
  if (audioData) {
    const levels = audioData.levels;
    let top = -99;
    for (const v of levels) top = Math.max(v,top);
    for (let x=0;x<w;x+=3) {
      let peak = -100;
      const stop = Math.min(levels.length,Math.ceil((x+3)*levels.length/w));
      for (let i=Math.floor(x*levels.length/w);i<stop;i++) peak = Math.max(peak,levels[i]);
      const t = peak <= -96 ? 0 : Math.max(0, 1-(top-peak)/42);
      const a = 1+27*t*t;
      ctx.fillStyle = t > 0.07 ? '#8ccdc9' : '#476377';
      ctx.fillRect(x,53-a,1.9,a*2);
    }
  } else {
    ctx.fillStyle = '#9db0c0';
    ctx.textAlign = 'center';
    ctx.fillText('导入音频可显示波形并试听',w/2,56);
  }
  for (const [cues,y,color] of [[original,91,'#899bb3'],[edited,112,'#50dfc1']]) {
    ctx.fillStyle = '#233c4f';
    ctx.fillRect(0,y,w,11);
    ctx.fillStyle = color;
    for (const c of cues) ctx.fillRect(c.start_ms/total*w,y,Math.max(1,(c.end_ms-c.start_ms)/total*w-1),11);
  }
  $('seek').max = seconds || 1;
  $('duration').textContent = '/ ' + time(Math.round(seconds*1000));
  $('cursor').hidden = !seconds;
  tick();
}
function showPlayback() {
  $('playIcon').setAttribute('d',player.paused ? 'M7 4v16l13-8z' : 'M6 5h4v14H6zM14 5h4v14h-4z');
  $('play').setAttribute('aria-label',player.paused ? '播放' : '暂停');
  cancelAnimationFrame(raf);
  tick();
  function loop() {
    tick();
    if (!player.paused) raf = requestAnimationFrame(loop);
  }
  if (!player.paused) raf = requestAnimationFrame(loop);
}
// A long line can still be active after a shorter nested line ends.
function indexEnds(list) {
  let end = 0;
  ends.set(list,list.map(c => end = Math.max(end,c.end_ms)));
}
function tick() {
  const t = seconds ? player.currentTime || 0 : 0;
  const ms = Math.round(t*1000);
  $('current').textContent = time(ms);
  $('seek').value = t;
  $('cursor').style.left = (seconds ? Math.min(100,t/seconds*100) : 0) + '%';
  const cues = compare ? original : edited;
  let lo=0, hi=cues.length;
  while (lo < hi) {
    const mid = (lo+hi) >> 1;
    if (cues[mid].start_ms <= ms) lo=mid+1;
    else hi=mid;
  }
  const live = [], maxEnd = ends.get(cues);
  for (let i=lo-1;i>=0 && maxEnd[i]>ms;i--) {
    if (cues[i].end_ms>ms) live.push(i);
  }
  live.reverse();
  const text = !seconds ? '可单独校正 SRT 时间轴' : live.length ? live.map(i=>cues[i].text).join('\n') :
    player.paused && !t ? '播放试听' : ' ';
  if ($('spoken').textContent !== text) $('spoken').textContent = text;
  const key = live.join(',');
  if (key !== activeKey) {
    $('rows').querySelectorAll('.live').forEach(row=>row.classList.remove('live'));
    for (const index of live) $('row'+index)?.classList.add('live');
    activeKey = key;
  }
}
function setCompare(value) {
  compare = value;
  $('compare').textContent = value ? '切回校正后' : '对比原字幕';
  $('compare').setAttribute('aria-pressed',value);
  $('listening').textContent = value ? '正在对比原字幕' : '时间轴';
  $('saveHint').textContent = value ? '正在试听原字幕，导出使用校正后时间' : '另存新文件，保留原字幕';
  tick();
}
$('compare').onclick = () => setCompare(!compare);
function play() {
  player.play().catch(e => {
    if (e.name !== 'AbortError') report('试听未能开始，请重新选择音频。','warn');
  });
}
$('play').onclick = () => player.paused ? play() : player.pause();
$('seek').oninput = () => { player.currentTime = $('seek').valueAsNumber; tick(); };
player.onplay = player.onpause = player.onended = showPlayback;
player.onseeked = tick;
function renderRows() {
  $('count').textContent = original.length + ' 条';
  const pages = Math.ceil(original.length/pageSize);
  page = Math.max(0,Math.min(page,pages-1));
  $('paging').hidden = pages < 2;
  $('page').textContent = (page+1)+' / '+pages;
  $('prev').disabled = !page;
  $('next').disabled = page+1 >= pages;
  const range = c => c ? time(c.start_ms)+'\n'+time(c.end_ms) : '—';
  const frag = document.createDocumentFragment();
  for (let i=page*pageSize;i<Math.min(original.length,(page+1)*pageSize);i++) {
    const c = original[i], row = document.createElement('tr');
    row.id = 'row'+i;
    for (const value of [c.id,range(c),range(edited[i]),c.text]) {
      const cell = document.createElement('td');
      cell.textContent = value;
      row.append(cell);
    }
    if (audioData && !soundBusy && edited[i]) {
      row.dataset.play = i;
      row.tabIndex = 0;
      row.onclick = () => {
        const target = (compare ? c : edited[i]).start_ms/1000;
        if (target >= seconds) return report('此句超出音频长度。','warn');
        player.currentTime = Math.max(0,target-0.25);
        play();
      };
      row.onkeydown = e => { if (e.key === 'Enter') row.click(); };
    }
    frag.append(row);
  }
  $('rows').replaceChildren(frag);
  activeKey = '';
}
for (const [id,d] of [['prev',-1],['next',1]]) $(id).onclick = () => {
  page += d;
  renderRows();
  $('rows').closest('.tablewrap').scrollTop = 0;
  tick();
};
function demo() {
  notice();
  clearSound();
  $('paste').open = false;
  ++subEpoch;
  sample = true;
  raw.value = example.srt;
  $('subName').textContent = example.title+'.srt';
  parse();
  const bytes = Uint8Array.from(atob(example.bytes),c => c.charCodeAt(0));
  loadFiles(null,new Blob([bytes],{type:'audio/wav'}),example.title+'.wav');
}
$('demo').onclick = () => {
  if (!sample && (raw.value || audioData) && !confirm('载入示例会替换当前字幕和音频。已导出的文件不受影响。继续吗？')) return;
  demo();
};
window.addEventListener('resize',draw);
demo();
