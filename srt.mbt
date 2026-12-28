///|
/// Milliseconds from the start of the media. The end is exclusive.
#derive(Eq, ToJson)
pub(all) struct Cue {
  id : String
  start_ms : Int32
  end_ms : Int32
  text : String
}

///|
const MAX_MS : Int32 = 359999999

///|
fn natural(s : String) -> Int32? {
  if s.length() == 0 || s.length() > 9 {
    return None
  }
  let mut v = 0
  for c in s {
    if c < '0' || c > '9' {
      return None
    }
    v = v * 10 + c.to_int() - 48
  }
  Some(v)
}

///|
/// Accept hh:mm:ss,mmm or hh:mm:ss.mmm. Do not guess missing digits.
pub fn parse_time(s : String) -> Int32? {
  let fields = s.replace_all(old=".", new=",").split(":").to_array()
  guard fields.length() == 3 &&
    fields[0].length() == 2 &&
    fields[1].length() == 2 else {
    return None
  }
  guard fields[2].split_once(",") is Some((ss, ms)) else { return None }
  if ss.length() != 2 || ms.length() != 3 {
    return None
  }
  guard natural(fields[0].to_owned()) is Some(h) else { return None }
  guard natural(fields[1].to_owned()) is Some(m) else { return None }
  guard natural(ss.to_owned()) is Some(sec) else { return None }
  guard natural(ms.to_owned()) is Some(milli) else { return None }
  guard m < 60 && sec < 60 else { return None }
  Some(((h * 60 + m) * 60 + sec) * 1000 + milli)
}

///|
fn pad(n : Int32, width : Int32) -> String {
  let s = n.to_string()
  if s.length() == width {
    s
  } else if width == 3 && n < 10 {
    "00" + s
  } else {
    "0" + s
  }
}

///|
/// Format a validated timestamp from 0 to 99:59:59,999.
pub fn format_time(ms : Int32) -> String {
  let h = pad(ms / 3600000, 2)
  let m = pad(ms / 60000 % 60, 2)
  let s = pad(ms / 1000 % 60, 2)
  let f = pad(ms % 1000, 3)
  "\{h}:\{m}:\{s},\{f}"
}

///|
/// Parse numbered or unnumbered SRT. Reject malformed cues with source line numbers.
pub fn parse_srt(raw : String) -> Result[Array[Cue], String] {
  let src = raw
    .trim_start(chars="\u{feff}")
    .to_owned()
    .replace_all(old="\r\n", new="\n")
    .replace_all(old="\r", new="\n")
  let lines = src.split("\n").to_array()
  let cues : Array[Cue] = []
  let mut i = 0
  while i < lines.length() {
    if lines[i].trim().length() == 0 {
      i += 1
      continue
    }
    let first = lines[i].trim().to_owned()
    let mut id = (cues.length() + 1).to_string()
    if natural(first) is Some(_) {
      id = first
      i += 1
    }
    let row = i + 1
    guard i < lines.length() else {
      return Err("第 \{row} 行缺少时间轴")
    }
    guard lines[i].split_once("-->") is Some((a, b)) else {
      return Err("第 \{row} 行缺少 -->，请使用 SRT 文件")
    }
    guard parse_time(a.trim().to_owned()) is Some(start_ms) else {
      return Err("第 \{row} 行开始时间格式错误")
    }
    guard parse_time(b.trim().to_owned()) is Some(end_ms) else {
      return Err("第 \{row} 行结束时间格式错误或含额外参数")
    }
    if end_ms <= start_ms {
      return Err("第 \{row} 行结束时间必须晚于开始时间")
    }
    if cues.last() is Some(prev) && prev.start_ms > start_ms {
      return Err("第 \{row} 行时间顺序颠倒")
    }
    i += 1
    let message = StringBuilder()
    while i < lines.length() && lines[i].trim().length() > 0 {
      if lines[i].split_once("-->") is Some((a, _)) &&
        parse_time(a.trim().to_owned()) is Some(_) {
        return Err("第 \{i+1} 行之前缺少空行")
      }
      if !message.is_empty() {
        message.write_string("\n")
      }
      message.write_string(lines[i].to_owned())
      i += 1
    }
    if message.is_empty() {
      return Err("第 \{row} 行的字幕没有正文")
    }
    cues.push({ id, start_ms, end_ms, text: message.to_string(), })
  }
  if cues.is_empty() {
    return Err("没有找到 SRT 字幕")
  }
  Ok(cues)
}

///|
/// Serialize validated cues, retaining the original numbering and multiline text.
pub fn encode_srt(cues : Array[Cue]) -> String {
  let buf = StringBuilder()
  for c in cues {
    buf.write_string(
      "\{c.id}\n\{format_time(c.start_ms)} --> \{format_time(c.end_ms)}\n\{c.text}\n\n",
    )
  }
  buf.to_string()
}
