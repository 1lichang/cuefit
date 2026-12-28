// A deterministic, non-musical test signal. Build its timing independently
// from the input SRT so changes to parsing or alignment can be detected.
export function fixture(delay = 720, rate = 16000) {
  const pcm = new Float32Array(rate * 16);
  const ranges = [[560,1520],[2180,4040],[5600,6100],[6900,8180],[10080,12340],[13280,14020]];
  let state = 82371;
  for (const [a,b] of ranges) {
    const start = Math.round((a+delay)*rate/1000);
    const end = Math.round((b+delay)*rate/1000);
    for (let i = Math.max(0,start); i < Math.min(end,pcm.length); i++) {
      const t = (i-start)/rate;
      const fade = Math.min(1,t*55,(end-i)*55/rate);
      state = (Math.imul(1664525,state) + 1013904223) >>> 0;
      const noise = (state / 2147483648 - 1) * 0.018;
      const env = 0.6 + 0.35*Math.cos(27*t) + 0.05*Math.cos(48*t);
      pcm[i] = fade * env * (0.19*Math.sin(2*Math.PI*320*t) + noise);
    }
  }
  return pcm;
}

export function wave(pcm, rate = 16000) {
  const buf = Buffer.alloc(44+pcm.length*2);
  buf.write('RIFF',0);
  buf.writeUInt32LE(buf.length-8,4);
  buf.write('WAVEfmt ',8);
  buf.writeUInt32LE(16,16);
  buf.writeUInt16LE(1,20);
  buf.writeUInt16LE(1,22);
  buf.writeUInt32LE(rate,24);
  buf.writeUInt32LE(rate*2,28);
  buf.writeUInt16LE(2,32);
  buf.writeUInt16LE(16,34);
  buf.write('data',36);
  buf.writeUInt32LE(pcm.length*2,40);
  for(let i=0; i<pcm.length; i++) buf.writeInt16LE(Math.round(pcm[i]*32767),44+i*2);
  return buf;
}

