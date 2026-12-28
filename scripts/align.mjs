// Node supplies local file I/O. The same MoonBit engine handles both formats.
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { edit, estimate, wav } from '../_build/js/release/build/bridge/bridge.js';
try {
  const [srt, audio, dest, radius='10000'] = process.argv.slice(2);
  if (!dest || !/^\d{1,5}$/.test(radius)) {
    throw Error('用法: node scripts/align.mjs 输入.srt 音频.wav 输出.srt [搜索半径毫秒]');
  }
  if (statSync(srt).size > 4*1024*1024 || statSync(audio).size > 80*1024*1024) {
    throw Error('文件过大，字幕上限 4 MiB，PCM WAV 上限 80 MiB');
  }
  const text = new TextDecoder('utf-8',{fatal:true}).decode(readFileSync(srt));
  const frames = JSON.parse(wav(readFileSync(audio)));
  if (frames.error) throw Error(frames.error);
  const encoded = frames.db.map(db => String.fromCharCode(db+133)).join('');
  const found = JSON.parse(estimate(text,encoded,Number(radius)));
  if (!found.reliable) throw Error(found.error || found.reason);
  const out = JSON.parse(edit(text,false,0,found.delta_ms,0,0,false));
  if (out.error) throw Error(out.error);
  writeFileSync(dest,'\ufeff'+out.srt.replace(/\n/g,'\r\n'),{flag:'wx'});
  console.log(JSON.stringify({delta_ms:found.delta_ms,score:found.score,cues:out.result.cues.length,
    clipped:out.result.clipped,overlaps:out.result.overlaps,short_count:out.result.short_count}));
} catch (e) {
  console.error(e.code === 'EEXIST' ? '输出文件已存在，请选择新文件名。' : e.message);
  process.exitCode = 1;
}

