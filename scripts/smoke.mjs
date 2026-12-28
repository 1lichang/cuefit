import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fixture,wave} from './fixture.mjs';
import {energy} from '../web/audio.mjs';
import {edit,estimate,wav} from '../_build/js/release/build/bridge/bridge.js';

const raw = readFileSync('examples/pulses.srt','utf8');
const evaluate = (db, radius=4000) => JSON.parse(estimate(raw,db,radius));
const correct = (srt,delta) => JSON.parse(edit(srt,false,0,delta,0,0,false));
for (const rate of [16000,44100,48000]) {
  for (const delay of [-460,-200,0,340,720,1200]) {
    const pcm = fixture(delay,rate);
    const decoded = JSON.parse(wav(wave(pcm,rate)));
    assert.equal(decoded.sample_rate,rate);
    assert.equal(decoded.db.length,800);
    const directly = evaluate(decoded.db.map(x => String.fromCharCode(x+133)).join(''));
    assert.equal(directly.reliable,true);
    assert.equal(directly.delta_ms,delay);
    const inverted = pcm.map(v => -v);
    const frames = energy([pcm,inverted],rate);
    const match = evaluate(frames.encoded);
    assert.equal(match.reliable,true);
    assert.equal(match.delta_ms,delay);
    const out = correct(raw,match.delta_ms);
    assert.equal(out.result.cues[0].start_ms,560+delay);
    assert.equal(correct(out.srt,-delay).srt,correct(raw,0).srt);
  }
}
assert.match(evaluate(energy([new Float32Array(160000)],16000).encoded).error,/静音/);
assert.equal(evaluate(energy([fixture()],16000).encoded,720).reliable,false);
assert.match(correct('broken',0).error,/SRT/);
assert.equal(correct(raw.replace('短音','😀\n<b>多行</b>'),0).result.cues[0].text,'第一段 · 😀\n<b>多行</b>');
const drift = JSON.parse(edit(raw,true,560,1000,13280,14000,false));
assert.equal(drift.result.cues[0].start_ms,1000);
assert.equal(drift.result.cues.at(-1).start_ms,14000);
console.log('OK: 18 PCM + 18 WAV cases, SRT round trips, silence, boundary, errors, Unicode and anchors.');

