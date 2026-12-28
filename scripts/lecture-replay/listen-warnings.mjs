import assert from 'node:assert/strict'

const plain = (text) => String(text || '').replace(/[\p{P}\s]/gu, '').toLowerCase()

// Quarantining a spurious credit is a review event. Keep the footage
// and record the affected interval, but fail on any ordinary warning,
// leaked review, recognition failure or missing evidence of quarantine.
export function checkWarnings(run) {
  const reviews = []
  for (const { item, ms } of run.packets) {
    assert.ok(!item.error, '本机识别错误')
    if (!item.warning && !item.captionCheck) continue
    assert.equal(item.warning, '发现疑似无关字幕，已单独保留在「长段复听」，未送入画布。')
    assert.ok(item.captionCheck && !item.final && !item.partial)
    assert.ok(Number.isFinite(item.at) && Number.isFinite(item.to) && item.at < item.to)
    const held = plain(item.review)
    assert.ok(held && run.samples.length && Array.isArray(run.points))
    const clean = (s) => !plain(s).includes(held)
    assert.ok(run.points.every(clean), '复核内容进入了公开要点')
    assert.ok(run.samples.every((s) => ['audience', 'presenter'].every((side) => {
      const frame = s[side]
      return clean(frame.captionWithCarry) && clean(frame.caption) && clean(frame.point) &&
        frame.items.every(([, label]) => clean(label))
    })), '复核内容出现在字幕或图示上')
    assert.ok(run.packets.every(({ item: p }) => clean(p.final) && clean(p.partial)), '复核内容曾作为听写发送')
    reviews.push({ arrivalMs: ms, capturedFrom: item.at, capturedTo: item.to })
  }
  return reviews
}
