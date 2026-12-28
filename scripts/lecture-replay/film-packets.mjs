import assert from 'node:assert/strict'

// A demuxer yields decoding order. B frames can precede the reference
// picture on screen even when the reference packet is decoded first.
export function filmPackets(packets, start, duration, standalone = false) {
  const frames = Math.round(duration * 30)
  const ordered = []
  let dts = -Infinity
  for (const packet of packets) {
    const pts = Number(packet.pts_time)
    assert.ok(Number.isFinite(pts), '视频帧缺少显示时间')
    const position = (pts - start) * 30
    const frame = Math.round(position)
    if (!standalone && (frame < 0 || frame >= frames)) continue
    assert.ok(frame >= 0 && frame < frames, '片段含额外视频帧或片头预卷')
    assert.ok(Math.abs(position - frame) < 0.001, '显示时间偏离 30 帧时间线')
    assert.ok(Number(packet.dts_time) > dts, '解码顺序不连续')
    dts = Number(packet.dts_time)
    assert.match(packet.data_hash, /^SHA256:[a-f\d]{64}$/iu)
    assert.ok(!/[DC]/u.test(packet.flags), '含弃用或已损坏的帧')
    if (!ordered.length) {
      assert.equal(frame, 0, '片头的首帧无法独立显示')
      assert.ok(packet.flags.includes('K'), '切点不在关键帧')
    }
    ordered.push([frame, packet.data_hash])
  }
  assert.equal(ordered.length, frames, '视频帧数不匹配')
  return ordered.sort((a, b) => a[0] - b[0]).map(([frame, hash], i) => {
    assert.equal(frame, i, '显示时间有重帧或缺帧')
    return hash
  })
}
