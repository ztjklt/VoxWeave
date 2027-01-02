// Synthetic, offline. Test the production word references, not a reconstructed JSON accent.
import assert from 'node:assert/strict'
import test from 'node:test'
import { voiceLines, voiceMotionChange, voiceBeats } from '../src/fieldVoice.js'
import { accentByVoice } from '../src/motion/cadence.js'
import { suppressAccent } from '../src/motion/visualAccent.js'
import { disputed } from '../src/statementChecks.js'
import { captionTakesInk, voicePhrase } from '../src/voicePhrase.js'
import { motionPoint } from '../src/motionScore.js'

function probe(text, { width = 32, limit = 2, stress = 1, previous, final = false, clipped = false } = {}) {
  const event = { text, final, clipped, serial: 7 }
  const prior = previous === undefined ? null : { text: previous, final: false, serial: 7 }
  const change = voiceMotionChange(prior, event)
  const packet = !clipped && !final
  const base = voiceLines(text, width, limit, packet ? change : undefined)
  const words = accentByVoice(base, change, packet ? stress : 0, packet, clipped)
  const cells = voiceBeats(words, change, final).flat()
  assert.equal(words.visible, base.visible)
  for (const w of [base, words]) {
    assert(Object.hasOwn(w, 'accent'))
    if (w.accent) assert(w.visible.flat().includes(w.accent))
  }
  if (width >= 32) assert.equal(cells.map(c => c.glyph).join(''), text)
  const marked = cells.filter(c => c.emphasis).map(c => c.glyph).join('')
  const arrived = cells.filter(c => ['revision', 'word', 'amount'].includes(c.motion)).map(c => c.glyph).join('')
  return { raw: base.accent?.word, marked, arrived, ink: captionTakesInk(event), phrase: voicePhrase(prior, event, change) }
}

test('逐项独立观察原排版状态和数量，避免断言提前退出', t => {
  const states = ['并非取消', '没有取消', '暂不拆迁', '还没确定', '未能通过']
  const cases = states.map(word => ['刚收到通知，' + word + '。', 9, word])
  cases.push(['可用座位只有 260 个。', 10, '260 个'])
  const misses = []
  for (const [i, [text, columns, word]] of cases.entries()) {
    const row = voiceLines(text, columns)
    const kept = row.visible.some(line => line.some(part => part.word === word))
    if (!kept || row.accent?.word !== word)
      misses.push({ i: i + 1, kept, suppressed: suppressAccent(text), disputed: disputed.test(text) })
  }
  t.diagnostic(JSON.stringify({ q2Placement: misses, count: cases.length }))
  assert.deepEqual(misses, [])
})

test('明确说明负向状态时只有完整谓语可占一拍，不把待定事项当成结论', t => {
  const misses = []
  const cases = [
    ['地点尚未确定。', '尚未确定'], ['到达顺序并未确定', '并未确定'], ['入口还没确定。', '还没确定'],
    ['日期没有确定。', '没有确定'], ['编号规则暂不公布', '暂不公布'], ['展场未能开放。', '未能开放'],
    ['车站并非取消。', '并非取消'], ['班次没有延期。', '没有延期'], ['演练不要取消。', '不要取消'],
  ]
  for (const [i, [text, expected]] of cases.entries()) {
    for (const stress of [0, 1]) {
      const p = probe(text, { width: 8, stress })
      if (p.raw !== expected || p.marked !== expected || p.arrived !== expected) misses.push([i + 1, stress])
    }
    const f = probe(text, { final: true })
    assert(!f.ink && !f.phrase)
    const shot = motionPoint({ kind: 'note', panel: true, label: text }, { label: '安排' })
    assert.equal(shot.anchor, -1)
    assert.equal(shot.parts.join(''), text)
  }
  t.diagnostic(JSON.stringify({ q2Negative: misses, count: cases.length }))
  assert.deepEqual(misses, [])
})

test('完整状态遇到疑问、撤回、转述、竞争判断或尾随宾语不能解除否决', t => {
  const table = [
    '你还没确定吗', '难道日期尚未确定', '有没有确定', '能不能确定', '真的是没确定吗？',
    '地点还没确定？', '谁说入口还没确定', '估计这次还没确定', '也许顺序没有确定', '我不确定',
    '日期暂不确定', '暂未确认', '交接日期尚待确认', '初稿还没核实', '我没说地方没有确定',
    '她说好像还没确定', '同事说地点还没确定', '引用“还没确定”', '撤回刚才的话，顺序并未确定',
    '如果入口还没确定', '场馆还没确定开放时间', '还没确定，应该会延期', '日期没有确定，先不要公开',
    '现场还没核对，位置还没确定', '库存有48件，还没确定', '口误，时间并未确定', '这句话保密，日期还没确定',
  ]
  const misses = []
  for (const [i, text] of table.entries()) {
    for (const opts of [{}, { final: true }, { width: 6, limit: 1 }]) {
      const p = probe(text, opts)
      if (p.raw || p.marked || p.arrived || p.ink || p.phrase) { misses.push(i + 1); break }
    }
  }
  t.diagnostic(JSON.stringify({ q2Veto: misses, count: table.length }))
  assert.deepEqual(misses, [])
})

test('制止不能单挑被禁止的动作，明确改口仍跟随最后的数量和单位', t => {
  const misses = []
  const stops = ['请勿取消', '禁止开放', '先别取消', '别把第二项改成标题', '不要上屏', '不许拆迁']
  for (const [i, text] of stops.entries()) {
    const p = probe(text)
    if ([p.raw, p.marked, p.arrived].some(word => word && !/[勿禁别不]/u.test(word))) misses.push(i + 1)
  }
  t.diagnostic(JSON.stringify({ q2Stop: misses, count: stops.length }))
  for (const [text, right] of [['不是27个，而是39个', '39个'], ['并非11米，是13米', '13米'], ['可用时间只有 15 分钟。', '15 分钟']]) {
    for (const stress of [0, 1]) {
      const p = probe(text, { stress })
      assert.equal(p.raw, right)
      assert.equal(p.marked, right)
      assert.equal(p.arrived, right)
    }
  }
  assert.deepEqual(misses, [])
})

test('否定前缀已在场时只普通揭示新增的状态字，不把肯定后缀单独染色', () => {
  for (const [previous, action] of [['时间还没', '确定'], ['赛程尚未', '确定'], ['名额并未', '取消'], ['请不要', '取消']]) {
    const text = previous + action
    const p = probe(text, { previous })
    assert.equal(p.arrived, '')
    assert(!p.ink && !p.phrase)
    const later = probe(text + '吗？', { previous: text })
    assert(!later.raw && !later.marked && !later.arrived && !later.ink && !later.phrase)
  }
  const clipped = probe('位置还没确定。', { clipped: true })
  assert(!clipped.marked && !clipped.arrived)
})
