import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {fixture, wave} from './fixture.mjs';
const text = file => readFileSync(file,'utf8').replace(/\r\n/g,'\n');
const engine = text('_build/js/release/build/bridge/bridge.js');
const demo = {
  title:'六段测试音',
  srt:text('examples/pulses.srt'),
  bytes:wave(fixture()).toString('base64'),
  note:'示例字幕比测试音早 720 ms。点击自动校时，试听前后差别。'
};
const parts = {
  LICENSES:['LICENSE','third_party/moonbit-core/LICENSE','third_party/moonbit-core/NOTICE']
    .map(path => path+'\n'+text(path)).join('\n\n').replaceAll('&','&amp;').replaceAll('<','&lt;'),
  CSS:text('web/style.css'),
  ENGINE:Buffer.from(engine).toString('base64'),
  AUDIO:text('web/audio.mjs'),
  DEMO:JSON.stringify(demo).replaceAll('<','\\u003c'),
  APP:text('web/app.js')+'\n'+text('web/timeline.js')
};
const html = text('web/template.html').replace(/@@(\w+)@@/g,(_,key) => {
  if (!(key in parts)) throw Error('Unknown part '+key);
  return parts[key];
});
mkdirSync('dist',{recursive:true});
writeFileSync('dist/CueFit.html',html);
console.log('Built dist/CueFit.html · '+ Buffer.byteLength(html) +' bytes');

