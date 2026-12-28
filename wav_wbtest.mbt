///|
fn push_le(out : Array[Byte], x : Int32, width : Int32) -> Unit {
  for i in 0..<width {
    out.push(((x >> (i * 8)) & 255).to_byte())
  }
}

///|
fn tiny_wav(rate : Int32, stereo : Bool) -> Bytes {
  let channels = if stereo { 2 } else { 1 }
  let data_size = (rate / 25 + 1) * channels * 2
  let b = b"RIFF".to_array()
  push_le(b, 46 + data_size, 4)
  b.append(b"WAVEJUNK".to_array())
  push_le(b, 1, 4)
  push_le(b, 66, 2)
  b.append(b"fmt ".to_array())
  push_le(b, 16, 4)
  push_le(b, 1, 2)
  push_le(b, channels, 2)
  push_le(b, rate, 4)
  push_le(b, rate * channels * 2, 4)
  push_le(b, channels * 2, 2)
  push_le(b, 16, 2)
  b.append(b"data".to_array())
  push_le(b, data_size, 4)
  for i in 0..<(rate / 25 + 1) {
    let v = if i < rate / 50 {
      16384
    } else if i == rate / 25 {
      -32768
    } else {
      0
    }
    push_le(b, v, 2)
    if stereo {
      push_le(b, if v == -32768 { v } else { -v }, 2)
    }
  }
  Bytes::from_array(b)
}

///|
test "PCM stereo phase, odd padded RIFF chunk, fractional frame and final sample" {
  for rate in [8000, 11025, 16000, 44100, 96000] {
    for stereo in [false, true] {
      let x = wav_energy(tiny_wav(rate, stereo)).unwrap()
      assert_true(x.sample_rate == rate && x.samples == rate / 25 + 1)
      assert_true(x.db == [-6, -100, 0])
    }
  }
}

///|
test "reject all truncated WAV prefixes and invalid size, codec or sample format" {
  let x = tiny_wav(8000, false)
  for len in 0..<x.length() {
    assert_true(wav_energy(Bytes::makei(len, i => x[i])) is Err(_))
  }
  for idx in [0, 7, 8, 19, 29, 30, 32, 37, 38, 42, 44, 50, 53] {
    let invalid = Bytes::makei(x.length(), i => {
      if i == idx {
        b'\xff'
      } else {
        x[i]
      }
    })
    assert_true(wav_energy(invalid) is Err(_))
  }
  assert_true(wav_energy(tiny_wav(7999, false)) is Err(_))
}

///|
test "degenerate headers of arbitrary length never count as speech" {
  for n in 0..<100 {
    assert_true(wav_energy(Bytes::make(n, b'\x00')) is Err(_))
  }
}
