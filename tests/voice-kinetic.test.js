import test from 'node:test'
import assert from 'node:assert/strict'
import { voiceBeats, voiceLines, voiceMotionChange } from '../src/fieldVoice.js'

function render(text, prior, options = {}, columns = 22) {
  const event = { serial: 1, text, ...options }
  const change = voiceMotionChange(prior && { serial: 1, text: prior }, event)
  return voiceBeats(voiceLines(text, columns), change, event.final).flat()
}
const words = (letters) => letters.map((part) => part.glyph).join('')
const fresh = (letters) => letters.filter((part) => part.motion)

test('连续中文按词组成拍，长包仍在 128 毫秒内全部开始入场', () => {
  const text = '展厅开放，接下来请各位来看看楼上的艺术品，最里边是壁画。'
  const line = render(text)
  assert.equal(words(line), text)
  assert.ok(line.every((part) => part.delay >= 0 && part.delay <= 128))
  assert.ok(line.at(-1).delay > line.at(-6).delay)
  assert.ok(line[1].delay > 0)
  // 开放 is always one protected term. ICU versions may disagree on 展厅.
  assert.ok(line[2].delay - line[1].delay > line[3].delay - line[2].delay)
  assert.equal(words(line.filter((p) => p.recent)), '壁画')
})

test('增量补充、跨行和定稿不会让已显示的字重复入场', () => {
  const text = '最早出发时间是九点整，报名人数已达700'
  for (const width of [10, 17, 22]) {
    assert.equal(words(fresh(render(text + '人', text, {}, width))), '人')
    assert.equal(fresh(render(text, text, { final: true }, width)).length, 0)
  }
  assert.equal(words(fresh(render('你好', '你好', { serial: 2 }))), '你好')
})

test('开头纠错同时追加下句，固定中间内容。定稿不做分拍延迟', () => {
  const old = '现在来到星光厂馆的第二展厅'
  const next = '现在来到星光场馆的第二展厅，稍后揭幕。'
  const line = render(next, old)
  assert.equal(words(fresh(line)), '场，稍后揭幕。')
  assert.equal(fresh(line)[0].motion, 'correct')
  assert.equal(fresh(line)[0].delay, 0)
  assert.ok(fresh(line).at(-1).delay > 0)
  const final = render(next, old, { final: true })
  assert.ok(final.every((g) => !g.delay && !g.recent))
  assert.equal(words(fresh(final)), '场，稍后揭幕。')
})

test('正负单位与否定同步，重点只着墨一处。更正不能把半个数字先亮出来', () => {
  const input = render('不是25元，实收−32.5元')
  const accent = input.filter((g) => g.emphasis)
  assert.equal(words(accent), '−32.5元')
  assert.ok(accent.every((g) => g.motion === 'amount' && g.delay === accent[0].delay))
  assert.equal(accent[0].edge, 'first')
  assert.equal(accent.at(-1).edge, 'last')
  assert.ok(input.slice(0, 5).every((g) => g.delay === 0))
  const revision = render('今天的活动并未取消')
  assert.equal(words(revision.filter((g) => g.motion === 'revision')), '并未取消')
})

test('组合字符保持同一字形，后续汉字偏移按原码位计数', () => {
  const old = '我们👨‍👩‍👧‍👧'
  const line = render(old + '一起出发', old)
  assert.ok(line.some((g) => g.glyph === '👨‍👩‍👧‍👧'))
  assert.equal(words(fresh(line)), '一起出发')
  assert.equal(fresh(line)[0].offset, Array.from(old).length)
})
