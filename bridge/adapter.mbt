///|
fn failure(msg : String) -> String {
  Json::object({ "error": Json::string(msg) }).stringify()
}

///|
/// Take a Uint8Array on JS targets. No filesystem or browser API required.
#export_name("wav")
pub fn wav(raw : Bytes) -> String {
  match @fit.wav_energy(raw) {
    Err(e) => failure(e)
    Ok(value) => @json.ToJson::to_json(value).stringify()
  }
}

///|
/// The JS adapter takes primitives and returns JSON so that the host has
/// no dependency on the internal memory layout of MoonBit arrays.
#export_name("edit")
pub fn edit(
  raw : String,
  anchor : Bool,
  x1 : Int32,
  y1 : Int32,
  x2 : Int32,
  y2 : Int32,
  trim : Bool,
) -> String {
  let cues = match @fit.parse_srt(raw) {
    Ok(c) => c
    Err(e) => return failure(e)
  }
  let result = if anchor {
    @fit.align_two(cues, x1, y1, x2, y2, trim_overlap=trim)
  } else {
    @fit.shift(cues, y1, trim_overlap=trim)
  }
  match result {
    Err(e) => failure(e)
    Ok(value) =>
      Json::object({
        "result": @json.ToJson::to_json(value),
        "srt": Json::string(@fit.encode_srt(value.cues)),
      }).stringify()
  }
}

///|
/// Each code unit stores one signed dBFS reading biased by 133.
#export_name("estimate")
pub fn estimate(raw : String, levels : String, radius : Int32) -> String {
  let cues = match @fit.parse_srt(raw) {
    Ok(c) => c
    Err(e) => return failure(e)
  }
  let db = levels.to_array().map(c => c.to_int() - 133)
  match @fit.estimate_delay(cues, db, limit_ms=radius) {
    Err(e) => failure(e)
    Ok(value) => @json.ToJson::to_json(value).stringify()
  }
}
