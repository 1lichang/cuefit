// Optional test: Microsoft Azure Samples' katiesteve.wav, kept outside the repo.
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {wav,estimate,edit} from '../_build/js/release/build/bridge/bridge.js';
import {wave} from './fixture.mjs';
const file=readFileSync(process.argv[2]);
assert.equal(createHash('sha256').update(file).digest('hex'),'d9ab6bdcd8137223386e8a0ac1d0a723f7ed029310111b9c60ef9ed6cedb4828');
const srt=readFileSync('examples/dialogue-late.srt','utf8');
const audio=JSON.parse(wav(file));
assert.equal(audio.channels,1);
assert.equal(audio.sample_rate,16000);
const start=file.indexOf('data')+8;
const padded=new Float32Array(audio.samples+21440);
for(let i=0;i<audio.samples;i++) padded[i+21440]=file.readInt16LE(start+2*i)/32768;
const delayed=wave(padded);
mkdirSync('dist',{recursive:true});
writeFileSync('dist/dialogue1340.wav',delayed);
for(const [bytes,expected] of [[file,-860],[delayed,480]]) {
  const frames=JSON.parse(wav(bytes));
  const values=frames.db.map(x=>String.fromCharCode(x+133)).join('');
  const fit=JSON.parse(estimate(srt,values,10000));
  assert.ok(fit.reliable);
  assert.ok(Math.abs(fit.delta_ms-expected)<=40);
  const result=JSON.parse(edit(srt,false,0,fit.delta_ms,0,0,false));
  assert.equal(result.result.cues.length,9);
  console.log(JSON.stringify({expected,observed:fit.delta_ms,score:fit.score,cues:result.result.cues.length}));
}
