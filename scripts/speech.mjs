// Usage: node scripts/speech.mjs /path/to/vosk-test.wav
// Read only the exact public test fixture. No downloading or redistribution.
import {readFileSync, mkdirSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {edit,estimate} from '../_build/js/release/build/bridge/bridge.js';
import {energy} from '../web/audio.mjs';
const buf = readFileSync(process.argv[2]);
assert.equal(createHash('sha256').update(buf).digest('hex'),'dcfea5712c43a43ba7ae8083afb39d36993e5a69c46e88b68aaa72b65cb615bb');
const data = buf.indexOf('data')+8;
const pcm = Float32Array.from({length:buf.readUInt32LE(data-4)/2},(_,i)=>buf.readInt16LE(data+2*i)/32768);
const frames = energy([pcm],16000);
const source = readFileSync('examples/numbers.srt','utf8');
const offsets = [];
mkdirSync('dist',{recursive:true});
for (const expected of [0,720,-480]) {
  const shifted = JSON.parse(edit(source,false,0,-expected,0,0,false));
  writeFileSync('dist/numbers-'+expected+'.srt',shifted.srt);
  const result = JSON.parse(estimate(shifted.srt,frames.encoded,10000));
  const row = {expected,observed:result.delta_ms,error:result.delta_ms-expected,score:result.score,reliable:result.reliable};
  console.log(JSON.stringify(row));
  offsets.push(row.error);
  assert.equal(result.reliable,true);
  assert.ok(Math.abs(row.error)<=160);
}
assert.equal(new Set(offsets).size,1);

