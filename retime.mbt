///|
/// Audit counters for a proposed edit. No source cue is modified or dropped.
#derive(ToJson)
pub(all) struct Edit {
  cues : Array[Cue]
  overlaps : Int32
  trimmed : Int32
  clipped : Int32
  short_count : Int32
}

///|
/// Move all cues by a fixed amount. A positive value delays subtitles.
pub fn shift(
  cues : Array[Cue],
  delta_ms : Int32,
  trim_overlap~ : Bool = false,
) -> Result[Edit, String] {
  apply_mapping(cues, 0, delta_ms, 1.0, trim_overlap)
}

///|
/// Fit one continuous affine map through two (caption, media) pairs.
pub fn align_two(
  cues : Array[Cue],
  x1 : Int32,
  y1 : Int32,
  x2 : Int32,
  y2 : Int32,
  trim_overlap~ : Bool = false,
) -> Result[Edit, String] {
  if x1 < 0 || x2 <= x1 || y1 < 0 || y2 <= y1 || x2 > MAX_MS || y2 > MAX_MS {
    return Err(
      "第二个同步点必须晚于第一个，各时刻需在 0 至 100 小时内",
    )
  }
  let scale = (y2 - y1).to_double() / (x2 - x1).to_double()
  apply_mapping(cues, x1, y1, scale, trim_overlap)
}

///|
fn apply_mapping(
  cues : Array[Cue],
  origin : Int32,
  dest : Int32,
  scale : Double,
  trim_overlap : Bool,
) -> Result[Edit, String] {
  if cues.is_empty() {
    return Err("字幕为空")
  }
  let output : Array[Cue] = []
  let mut clipped = 0
  let mut trimmed = 0
  let mut overlaps = 0
  let mut short_count = 0
  for i, c in cues {
    if c.start_ms < 0 ||
      c.end_ms <= c.start_ms ||
      c.end_ms > MAX_MS ||
      (i > 0 && c.start_ms < cues[i - 1].start_ms) {
      return Err("第 \{i+1} 条字幕的时间或顺序无效")
    }
    let a = ((c.start_ms - origin).to_double() * scale + dest.to_double()).round()
    let b = ((c.end_ms - origin).to_double() * scale + dest.to_double()).round()
    if b <= 0.0 {
      return Err(
        "第 \{i+1} 条会被移到零点之前。请减小提前量或移除该条。",
      )
    }
    if b > MAX_MS.to_double() || b <= a {
      return Err("第 \{i+1} 条超出时间范围或时长不足 1 毫秒")
    }
    if a < 0.0 {
      clipped += 1
    }
    let start_ms = if a < 0.0 { 0 } else { a.to_int() }
    let end_ms = b.to_int()
    if output.last() is Some(prev) && prev.end_ms > start_ms {
      if trim_overlap {
        if prev.start_ms == start_ms {
          return Err(
            "第 \{i}、\{i+1} 条同时开始，无法裁短，请取消修剪",
          )
        }
        output[i - 1] = { ..prev, end_ms: start_ms, }
        trimmed += 1
      } else {
        overlaps += 1
      }
    }
    output.push({ ..c, start_ms, end_ms, })
  }
  for c in output {
    if c.end_ms - c.start_ms < 300 {
      short_count += 1
    }
  }
  Ok({ cues: output, overlaps, trimmed, clipped, short_count, })
}
