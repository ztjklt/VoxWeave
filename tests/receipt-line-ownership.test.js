import test from 'node:test'
import assert from 'node:assert/strict'
import { directSpeech } from '../src/motion/director.js'
import { receiptDisclosure } from '../src/motion/partScore.js'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField } from '../src/fieldLayout.js'

const start = ['这张收据合计64元。', '查到两笔交易，第一笔32元。']
const direct = (...next) => directSpeech([...start, ...next].map((text, i) => ({ id:'s'+i, text })))
const priced = shots => shots.at(-1).items.map(({value}) => value)
const verbatim = (sentences) => {
  const stream = streamProjector('whisper-speakers')
  return sentences.map((final, i) => {
    const { graph } = stream.advance({ id:'in'+i, speaker:1, at:i*3, to:i*3+2, time:i*3000+2100, final })
    const map = layoutField(graph, { simpleMotion:false })
    const receipts = map.nodes.map(n => n.performance).filter(s => s?.kind === 'receipt')
    const visible = graph.branches.flatMap(b => b.groups.flatMap(g => g.items.map(p => p.text)))
    return { receipts, visible }
  })
}

test('a price mentioned after the time or recipient of a line has no implicit ordinal', () => {
  for (const group of [
    ['第二笔在下午三点。一个32元的收纳盒。'],
    ['第二笔下午3:05。标价32元。'],
    ['第二笔的收款人是她。一张32元的票。'],
    ['第二笔上午九点整，一个32元的邮包。'],
    ['第二笔是九点。', '32元。'],
    ['第二笔九点半。', '一双32元的手套。'],
    ['第二笔的时间是9:30。', '一杯32元的茶。'],
    ['第二笔的收款方是物业。', '32元。'],
    ['第二笔周五。32元。'],
    ['第二笔在下午三点。后来又买了一个32元的水壶。'],
    ['第二笔发生在周末。标价32元的笔袋。'],
  ]) {
    const shots = direct(...group, '一个32元的靠垫。')
    assert.deepEqual(priced(shots), ['32'], group.join(' / '))
    assert.equal(shots.at(-1).items[0].label, undefined, group.join(' / '))
  }
})

test('an explicit purchase or a named amount can have a time and the same price', () => {
  for (const group of [
    ['第二笔在九点付了32元。'], ['第二笔九点半，金额32元。'],
    ['第二笔。金额32元。'], ['第二笔：32元。'], ['第二笔', '就是32元。'],
    ['我又买了一幅32元的版画。'], ['还有一笔32元的运费。'],
    ['另有一笔32元的安装费。'], ['第二笔我在早上八点购买了一把32元的雨伞。'],
    ['第二笔是一个32元的面包。'], ['第二笔', '金额为32元。'],
  ]) {
    const shots = direct(...group)
    assert.deepEqual(priced(shots), ['32','32'], group.join(' / '))
    assert.equal(receiptDisclosure(shots.at(-1)).title, '交易明细')
  }
})

test('a later mention of one item never silently changes another label or item count', () => {
  const prior = '第一笔32元的是书包。'
  const known = '第一笔是32元的书包。'
  const named = direct(known)
  assert.equal(named.at(-1).items[0].label, '书包')
  assert.deepEqual(priced(direct(prior)), ['32'])
  for (const extra of ['一个32元的花盆。','第一笔是32元的花盆。']) {
    const shots = direct(known, extra)
    assert.deepEqual(shots.at(-1).items, named.at(-1).items, extra)
  }
  const both = direct(known, '第二笔32元的花盆。', '第一笔更正为35元。')
  assert.deepEqual(priced(both), ['35','32'])
  assert.equal(both.at(-1).items[1].label,'花盆')
})

test('live map keeps the sentence but never makes a third purchase from an uncertain second line', () => {
  const frames = verbatim([...start,'第二笔上午9点15分。一个32元的靠垫。','一件32元的雨衣。'])
  for (const frame of frames.slice(2)) {
    assert.ok(frame.receipts.length)
    assert.ok(frame.receipts.every(s => s.items.length<=1))
    assert.ok(frame.visible.some(s => s.includes('靠垫')))
  }
  assert.ok(frames.at(-1).visible.some(s => s.includes('雨衣')))
})

test('named amounts still work after a pause and after a direct revision', () => {
  const shots = direct('第二笔为32元。','第二笔改成35元。')
  assert.deepEqual(priced(shots),['32','35'])
  assert.deepEqual(priced(shots.slice(0,-1)),['32','32'])
  assert.equal(shots.at(-1).action,'revise')
  assert.equal(receiptDisclosure(shots.at(-1)).warning,true)
})
