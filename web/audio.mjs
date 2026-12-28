/** The library consumes 20 ms RMS levels. Average power, never signed samples,
 * across channels so inverted stereo is not mistaken for silence. */
export function energy(channels, sampleRate) {
  if (!channels.length || sampleRate < 50 || !Number.isInteger(sampleRate)) {
    throw Error('无法读取采样率或声道');
  }
  const length = channels[0].length;
  if (channels.some(ch => ch.length !== length)) throw Error('音频声道长度不一致');
  const frames = Math.ceil(length * 50 / sampleRate);
  const levels = new Int8Array(frames);
  let encoded = '';
  for (let f = 0; f < frames; f++) {
    const a = Math.floor(f * sampleRate / 50);
    const b = Math.min(length, Math.floor((f + 1) * sampleRate / 50));
    let power = 0;
    for (const channel of channels) {
      for (let i = a; i < b; i++) power += channel[i] * channel[i];
    }
    const db = Math.round(10 * Math.log10(power / ((b - a) * channels.length)));
    levels[f] = Math.max(-100, Math.min(0, db));
    encoded += String.fromCharCode(levels[f] + 133);
  }
  return { levels, encoded };
}

