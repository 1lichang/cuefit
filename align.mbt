///|
/// The activity score is a correlation, not a statistical probability.
/// Offset sign follows shift(): positive means show the text later.
#derive(ToJson)
pub(all) struct Estimate {
  delta_ms : Int32
  score : Double
  separation : Double
  threshold_db : Int32
  islands : Int32
  reliable : Bool
  reason : String
}

///|
const FRAME_MS : Int32 = 20

///|
fn quantile(hist : Array[Int32], index : Int32) -> Int32 {
  let mut total = 0
  for i, count in hist {
    total += count
    if total > index {
      return i - 100
    }
  }
  0
}

///|
/// Estimate global delay from consecutive 20 ms RMS frames, in integer dBFS
/// clamped to [-100, 0]. The final frame may be shorter. Supports up to 3 h.
/// A weak or ambiguous peak is returned with reliable=false for inspection.
/// Degenerate signals return an error instead of inventing a best shift.
pub fn estimate_delay(
  cues : Array[Cue],
  db : Array[Int32],
  limit_ms~ : Int32 = 10000,
) -> Result[Estimate, String] {
  let n = db.length()
  if limit_ms < 500 || limit_ms > 60000 {
    return Err("搜索范围应在 0.5–60 秒以内")
  }
  if n < 150 || n > 540000 {
    return Err("音频需在 3 秒到 3 小时之间")
  }
  let radius = limit_ms / FRAME_MS
  let hist = Array::make(101, 0)
  for level in db {
    if level < -100 || level > 0 {
      return Err("音量超出 -100 至 0 dBFS 范围")
    }
    hist[level + 100] += 1
  }
  let noise = quantile(hist, n * 12 / 100)
  let loud = quantile(hist, n * 95 / 100)
  if loud < -70 || loud - noise < 8 {
    return Err(
      "音频接近静音或缺少明显强弱变化，请改用手动校时",
    )
  }
  let threshold = loud - (loud - noise) * 2 / 5
  // Bridge gaps of up to 100 ms within syllables. Never fill leading/trailing silence.
  let active = Array::make(n, 0)
  let mut last_on = -10
  for i, v in db {
    if v >= threshold {
      if i - last_on <= 6 {
        for j in (last_on + 1)..<i {
          active[j] = 1
        }
      }
      active[i] = 1
      last_on = i
    }
  }
  let prefix = Array::make(n + 1, 0)
  for i, x in active {
    prefix[i + 1] = prefix[i] + x
  }
  let audio_on = prefix[n]
  if audio_on < 30 || n - audio_on < 20 {
    return Err("缺少可辨别的对白或停顿")
  }
  // Merge adjacent/overlapping intervals once. Search costs O(islands * offsets).
  let intervals : Array[(Int32, Int32)] = []
  let mut last_start = -1
  for c in cues {
    if c.start_ms < 0 ||
      c.end_ms <= c.start_ms ||
      c.end_ms > MAX_MS ||
      c.start_ms < last_start {
      return Err("字幕时间不合法")
    }
    last_start = c.start_ms
    let a = (c.start_ms + 10) / FRAME_MS
    let b = (c.end_ms + 10) / FRAME_MS
    if a == b {
      continue
    }
    if intervals.last() is Some((start, stop)) && a <= stop {
      if b > stop {
        intervals[intervals.length() - 1] = (start, b)
      }
    } else {
      intervals.push((a, b))
    }
  }
  if intervals.length() < 3 {
    return Err("至少需要三个被停顿隔开的字幕段")
  }
  if intervals.length() * (radius * 2 + 1) > 40000000 {
    return Err("搜索量过大，请缩小搜索范围或分段处理")
  }
  let mut caption_on = 0
  for (a, b) in intervals {
    caption_on += b - a
  }
  if caption_on < 30 || caption_on >= n - 10 {
    return Err("字幕覆盖率不适合自动校正")
  }
  let nf = n.to_double()
  let x = caption_on.to_double()
  let y = audio_on.to_double()
  let denom = (x * (nf - x) * y * (nf - y)).sqrt()
  let scores : Array[Double] = []
  let mut best = -2.0
  let mut at = 0
  let mut retained = 0
  for k in 0..<(radius * 2 + 1) {
    let d = k - radius
    let mut hit = 0
    let mut kept = 0
    for (a, b) in intervals {
      let lo = if a + d < 0 { 0 } else { a + d }
      let hi = if b + d > n { n } else { b + d }
      if hi > lo {
        hit += prefix[hi] - prefix[lo]
        kept += hi - lo
      }
    }
    // Fixed marginal counts charge out-of-window frames as missed matches.
    let score = (nf * hit.to_double() - x * y) / denom
    scores.push(score)
    if score > best || (score == best && d.abs() < at.abs()) {
      best = score
      at = d
      retained = kept
    }
  }
  let mut rival = -2.0
  for i, s in scores {
    if (i - radius - at).abs() >= 22 && s > rival {
      rival = s
    }
  }
  let separation = best - rival
  let reason = if retained * 10 < caption_on * 9 {
    "音频与字幕覆盖范围不一致"
  } else if at.abs() == radius {
    "最佳值落在搜索边界，请扩大范围"
  } else if best < 0.25 {
    "对白与字幕的相关性偏低"
  } else if separation < 0.045 {
    "存在相近的候选，可能是重复节奏"
  } else {
    ""
  }
  Ok({
    delta_ms: at * FRAME_MS,
    score: best,
    separation,
    threshold_db: threshold,
    islands: intervals.length(),
    reliable: reason == "",
    reason,
  })
}
