///|
fn main {
  let input =
    #|1
    #|00:00:01,000 --> 00:00:02,000
    #|第一句
    #|
    #|2
    #|00:00:03,000 --> 00:00:04,700
    #|第二句
    #|
    #|3
    #|00:00:05,500 --> 00:00:06,100
    #|第三句
  let cues = @fit.parse_srt(input).unwrap()
  let levels = Array::make(420, -60)
  for c in cues {
    for i in (c.start_ms / 20 + 36)..<(c.end_ms / 20 + 36) {
      levels[i] = -20
    }
  }
  let fit = @fit.estimate_delay(cues, levels, limit_ms=2000).unwrap()
  if fit.reliable {
    println("Delay: \{fit.delta_ms} ms")
    println(@fit.encode_srt(@fit.shift(cues, fit.delta_ms).unwrap().cues))
  } else {
    println(fit.reason)
  }
}
