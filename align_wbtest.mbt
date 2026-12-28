///|
fn timeline(pairs : Array[(Int32, Int32)]) -> Array[Cue] {
  pairs.map(p => { id: "1", start_ms: p.0 * 20, end_ms: p.1 * 20, text: "x", })
}

///|
fn sample() -> Array[Cue] {
  timeline([
    (110, 141),
    (169, 240),
    (288, 339),
    (396, 426),
    (518, 606),
    (650, 680),
  ])
}

///|
fn synth(cues : Array[Cue], delay : Int32) -> Array[Int32] {
  let db = Array::make(800, -67)
  for c in cues {
    for i in (c.start_ms / 20 + delay)..<(c.end_ms / 20 + delay) {
      db[i] = if i % 23 == 1 { -62 } else { -22 + i % 7 }
    }
  }
  db[64] = -10
  db
}

///|
test "signed delay sweep with variable levels and small internal pauses" {
  let cues = sample()
  for i in 0..<41 {
    let d = (i - 20) * 4
    let e = estimate_delay(cues, synth(cues, d), limit_ms=2000).unwrap()
    assert_true(e.reliable && (e.delta_ms - d * 20).abs() <= 20)
  }
}

///|
test "no advice for silence, sustained noise, insufficient signal or invalid dB" {
  let cues = sample()
  for v in [-100, -23, 1, -101] {
    assert_true(estimate_delay(cues, Array::make(600, v)) is Err(_))
  }
  assert_true(estimate_delay(cues, [0]) is Err(_))
  assert_true(estimate_delay(cues, synth(cues, 0), limit_ms=60001) is Err(_))
  assert_true(estimate_delay(fixture(), synth(cues, 0)) is Err(_))
}

///|
test "refuse edge maxima and competing periodic solutions" {
  let cues = sample()
  let edge = estimate_delay(cues, synth(cues, -50), limit_ms=1000).unwrap()
  assert_true(!edge.reliable && edge.delta_ms == -1000)
  let pulse = timeline([
    (100, 125),
    (200, 225),
    (300, 325),
    (400, 425),
    (500, 525),
  ])
  let loops = Array::makei(800, i => if i % 100 < 25 { -16 } else { -60 })
  let e = estimate_delay(pulse, loops, limit_ms=3000).unwrap()
  assert_true(!e.reliable && e.separation == 0.0)
}

///|
test "duplicate overlaps do not give duplicate votes" {
  let c = sample()
  let copy = c.copy()
  copy.push(c[5])
  let e = estimate_delay(copy, synth(c, 30)).unwrap()
  assert_true(e.islands == 6 && e.delta_ms == 600 && e.reliable)
}
