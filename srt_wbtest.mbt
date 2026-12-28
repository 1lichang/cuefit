///|
fn fixture() -> Array[Cue] {
  parse_srt(
    "\u{feff}007\r\n00:00:01.000 --> 00:00:02,500\r\n  字幕 🎞\r\n<b>B</b>\r\n\r\n00:00:02,400 --> 00:00:04,000\r\n再见",
  ).unwrap()
}

///|
test "preserve UTF-8, tags, original number and multi-line spacing" {
  let a = fixture()
  assert_true(a[0].id == "007" && a[0].text == "  字幕 🎞\n<b>B</b>")
  assert_true(a == parse_srt(encode_srt(a)).unwrap())
}

///|
test "SRT rejects typos, invalid minutes and overlapping blocks without a blank line" {
  for
    bad in [
      "", "12\nx --> y\nabc", "00:60:00,000 --> 01:01:00,000\nABC", "00:00:00,000 --> 00:00:01,000\nX\n2\n00:00:03,000 --> 00:00:04,000\nY",
      "00:00:02,000 --> 00:00:01,000\nX", "00:00:00,000 --> 00:00:01,000\n",
    ] {
    assert_true(parse_srt(bad) is Err(_))
  }
}

///|
test "millisecond boundary round trips" {
  for i in [0, 1, 10, 99, 100, 1001, 59999, 60000, 3599999, 3600000, 359999999] {
    assert_true(parse_time(format_time(i)) == Some(i))
  }
  for i in 0..<1000 {
    let t = i * 355987
    assert_true(parse_time(format_time(t)) == Some(t))
  }
}

///|
test "shift is non destructive and optionally trims overlaps" {
  let c = fixture()
  let first = shift(c, 251).unwrap()
  assert_true(first.overlaps == 1 && first.cues[0].start_ms == 1251)
  let cut = shift(c, -1300, trim_overlap=true).unwrap()
  assert_true(
    cut.trimmed == 1 &&
    cut.clipped == 1 &&
    cut.cues[0].end_ms == 1100 &&
    cut.cues[0].start_ms == 0,
  )
  assert_true(c[0].start_ms == 1000 && c[0].end_ms == 2500)
  assert_true(shift(c, -2500) is Err(_))
  assert_true(shift(c, 359999999) is Err(_))
}

///|
test "two clock anchors map exactly and linearly interpolate" {
  let c = fixture()
  let q = align_two(c, 1000, 2000, 4000, 5150).unwrap().cues
  assert_true(
    q[0].start_ms == 2000 && q[1].end_ms == 5150 && q[1].start_ms == 3470,
  )
  assert_true(align_two(c, 1000, 1, 1000, 2) is Err(_))
  assert_true(align_two(c, 1000, 3, 2000, 2) is Err(_))
}

///|
test "nested overlaps are cut without cascading delay" {
  let c = fixture()
  let same = [c[0], { ..c[1], start_ms: 1000, }]
  assert_true(shift(same, 0, trim_overlap=true) is Err(_))
  let nest = [{ ..c[0], end_ms: 9999, }, c[1], { ..c[1], start_ms: 3200, }]
  let q = shift(nest, 0, trim_overlap=true).unwrap()
  assert_true(
    q.trimmed == 2 && q.cues[1].end_ms == 3200 && q.cues[0].end_ms == 2400,
  )
}
