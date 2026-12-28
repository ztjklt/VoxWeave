import test from 'node:test'
import assert from 'node:assert/strict'
import { cadence, accentByVoice } from '../src/motion/cadence.js'
test('平稳语音、上扬、快速连读与停顿响应各自的节拍', () => {
  const c = cadence()
  c.packet(0, 0, true)
  for (let i = 0; i < 5; i++) c.level(0.34, i * 50)
  const flat = c.packet(215, 1)
  assert.equal(flat.stress, 0)
  c.level(0.88, 254)
  const rise = c.packet(271, 3)
  assert.ok(rise.stress > 0.5 && rise.pace < flat.pace)
  assert.equal(c.packet(310, 1).stress, 0)
  c.level(0.87, 400)
  assert.deepEqual(c.packet(1340, 2), { stress: 0, pace: 1 })
  c.level(1, 1400)
  assert.deepEqual(c.packet(1401, 1, true), { stress: 0, pace: 1 })
})
test('音量只能调整新词着墨，不能盖过原句的更正、金额、否定或改写旧词', () => {
  const tail = { word: '晚霞', offset: 8 }
  const append = { append: true, from: 8 }
  for (const word of ['不会', '尚未', '35元', '更正', '取消', '撤回']) {
    const s = { accent: { word }, tail }
    assert.equal(accentByVoice(s, append, 0.9), s)
  }
  const s = { accent: { word: '颜色' }, tail }
  assert.equal(accentByVoice(s, append, 0.9).accent, tail)
  assert.equal(accentByVoice(s, append, 0), s)
  assert.equal(accentByVoice(s, { ...append, append: false }, 0.9), s)
})
