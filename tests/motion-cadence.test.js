import test from 'node:test'
import assert from 'node:assert/strict'
import { cadence, accentByVoice } from '../src/motion/cadence.js'
import { voiceBeats, voiceLines, voiceMotionChange } from '../src/fieldVoice.js'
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

function between(levels, until = 420) {
  const meter = cadence()
  meter.packet(20, 2, true)
  for (const [i, value] of levels.entries()) meter.level(value, 70 + i * 55)
  return meter.packet(until, 2)
}

test('首包后第一组声强有效，稀疏、静音、越界和过期信号不判为平稳续词', () => {
  const level = between([.26,.26,.26,.26,.26,.26])
  assert.equal(level.sampled, true)
  assert.equal(level.stress, 0)
  assert.ok(between([.26,.26,.26,.26,.26,.89]).stress > .5)
  for (const beat of [
    between([]), between([0,0,0,0,0]), between([.31,.31], 154),
    between([.3,.3,.3,.9], 505), between([.3,.3,.3,.9], 205),
  ]) {
    assert.equal(beat.stress, 0)
    assert.ok(!beat.sampled)
  }
  const meter = cadence()
  meter.packet(0, 1, true)
  for (const t of [22,84,150,220]) meter.level(.2, t)
  assert.equal(meter.packet(226, 1).sampled, true)
  assert.ok(!meter.packet(299, 1).sampled)
  meter.level(1, 120)
  assert.equal(meter.packet(315, 1).stress, 0)
  meter.clear()
  meter.level(.91, 372)
  assert.equal(meter.packet(401, 1).stress, 0)
})

function beats(before, text, beat) {
  const change = voiceMotionChange(before && { text:before, serial:5 }, { text, serial:5 })
  const lines = voiceLines(text, 22, 2, change)
  return voiceBeats(accentByVoice(lines, change, beat.stress, beat.sampled), change, false).flat()
}
const pressed = (row) => row.filter(p=>p.motion==='word').map(p=>p.glyph).join('')
test('连续短词用同轮新声强决定落笔，原字保留，旧字不会重演', () => {
  const flat = between([.23,.23,.23,.23,.23,.23])
  const rise = between([.23,.23,.23,.23,.23,.91])
  for (const [a,b] of [['礼堂','花园'],['晚风','晴空'],['岫川','榆沼']]) {
    assert.equal(pressed(beats('', a, flat)), a)
    const quiet = beats(a, a+b, flat)
    assert.equal(quiet.map(v=>v.glyph).join(''), a+b)
    assert.ok(quiet.slice(0,a.length).every(v=>!v.motion))
    assert.equal(pressed(quiet), '')
    assert.equal(pressed(beats(a, a+b, rise)), b)
    assert.equal(pressed(beats(a, a+b, between([]))), b)
  }
})

test('完整替换不是追加，两类声强下都不能把更正重放为新词', () => {
  const seen = beats('橙色', '紫罗兰', {stress:.94,sampled:true})
  assert.ok(seen.every(v=>v.motion==='correct' && v.delay===0))
  for (const word of ['-12元', '并非', '未能', '没有', '撤回', '不应']) {
    const state = { accent:{ word, offset:0 }, tail:{ word:'书店', offset:word.length } }
    assert.equal(accentByVoice(state, { append:true, from:word.length }, .99, true), state)
  }
})

test('真实分词保留否定、撤回及条件，再响的追加也不夺走原限定', () => {
  for (const leading of ['尚未','并未','暂不','还没','撤回','更正','否认','说错','除非','只有','如果','不是25元']) {
    for (const stress of [0,.94]) {
      const text = leading+'开放会场'
      const row = beats(leading, text, { stress, sampled:true })
      assert.equal(row.map(v=>v.glyph).join(''), text)
      assert.ok(!row.some(g=>g.motion==='word' && g.offset >= leading.length+2))
      assert.ok(row.slice(0,leading.length).every(g=>!g.motion))
    }
  }
})
