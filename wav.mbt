///|
/// Properties and 20 ms dBFS frames of a little-endian PCM16 WAVE file.
#derive(ToJson)
pub(all) struct WavEnergy {
  sample_rate : Int32
  channels : Int32
  samples : Int32
  db : Array[Int32]
}

///|
fn u16le(raw : Bytes, i : Int32) -> Int32 {
  raw[i].to_int() + raw[i + 1].to_int() * 256
}

///|
// Values with the high bit set become negative and are rejected before use.
fn size32(raw : Bytes, i : Int32) -> Int32 {
  u16le(raw, i) + (u16le(raw, i + 2) << 16)
}

///|
fn has_tag(raw : Bytes, offset : Int32, tag : Bytes) -> Bool {
  raw.range_equal(start=offset, tag, other_start=0, len=4)
}

///|
/// Read mono or stereo RIFF/WAVE, ignoring ancillary chunks and their padding.
/// Each channel contributes power independently, preserving anti-phase audio.
/// Fails on compressed audio, duplicate format/data chunks or incomplete frames.
pub fn wav_energy(raw : Bytes) -> Result[WavEnergy, String] {
  if raw.length() < 12 || !has_tag(raw, 0, b"RIFF") || !has_tag(raw, 8, b"WAVE") {
    return Err("需要 RIFF/WAVE 音频")
  }
  let size = size32(raw, 4)
  if size < 4 || size > raw.length() - 8 {
    return Err("WAV 长度字段无效")
  }
  let stop = size + 8
  let mut pos = 12
  let mut sample_rate = 0
  let mut channels = 0
  let mut start = -1
  let mut count = 0
  while pos < stop {
    if stop - pos < 8 {
      return Err("WAV 数据块头不完整")
    }
    let n = size32(raw, pos + 4)
    let body = pos + 8
    if n < 0 || n > stop - body || n % 2 > stop - body - n {
      return Err("WAV 数据块被截断")
    }
    if has_tag(raw, pos, b"fmt ") {
      if n < 16 || sample_rate != 0 {
        return Err("WAV 格式块缺失或重复")
      }
      if u16le(raw, body) != 1 || u16le(raw, body + 14) != 16 {
        return Err("仅支持 16 位整数 PCM WAV")
      }
      channels = u16le(raw, body + 2)
      sample_rate = size32(raw, body + 4)
      if (channels != 1 && channels != 2) ||
        sample_rate < 8000 ||
        sample_rate > 96000 {
        return Err("需要单声道或立体声，采样率 8–96 kHz")
      }
      if u16le(raw, body + 12) != channels * 2 ||
        size32(raw, body + 8) != sample_rate * channels * 2 {
        return Err("WAV 采样格式不一致")
      }
    } else if has_tag(raw, pos, b"data") {
      if start >= 0 {
        return Err("WAV 含多个数据块")
      }
      start = body
      count = n
    }
    pos = body + n + n % 2
  }
  if sample_rate == 0 || start < 0 || count == 0 || count % (channels * 2) != 0 {
    return Err("缺少 WAV 格式或有效样本")
  }
  let samples = count / (channels * 2)
  if samples > sample_rate * 10800 {
    return Err("录音超过 3 小时")
  }
  let db = []
  let mut i = 0
  let mut remainder = 0
  // Carry the fractional frame duration for rates such as 11025 Hz.
  while i < samples {
    remainder += sample_rate
    let width = remainder / 50
    remainder = remainder % 50
    let next = if samples - i < width { samples } else { i + width }
    let mut power = 0.0
    for k in (i * channels)..<(next * channels) {
      let bits = u16le(raw, start + k * 2)
      let v = if bits >= 32768 { bits - 65536 } else { bits }
      let x = v.to_double() / 32768.0
      power += x * x
    }
    let mean = power / ((next - i) * channels).to_double()
    let level = if mean <= 1.0e-10 {
      -100
    } else {
      (10.0 * @math.log10(mean)).round().to_int()
    }
    db.push(level)
    i = next
  }
  Ok({ sample_rate, channels, samples, db, })
}
