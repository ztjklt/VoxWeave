// CDP can send a frame rendered at the previous window size while the
// device metrics override takes effect. Check the JPEG's frame header,
// since deviceWidth/deviceHeight can already reflect the new size.
export function nativeFrame(bytes, width, height = 900) {
  if (bytes.length < 11 || bytes.readUInt16BE(0) !== 0xffd8) return false
  for (let offset = 2; offset + 9 <= bytes.length; ) {
    if (bytes[offset] !== 0xff) return false
    const marker = bytes[offset + 1]
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2)
      return bytes.readUInt16BE(offset + 5) === height && bytes.readUInt16BE(offset + 7) === width
    if (marker === 0xda || marker === 0xd9) return false
    const length = bytes.readUInt16BE(offset + 2)
    if (length < 2) return false
    offset += 2 + length
  }
  return false
}
