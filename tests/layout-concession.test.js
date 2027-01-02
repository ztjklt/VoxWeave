import assert from 'node:assert/strict'
import test from 'node:test'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { independentAlternative } from '../src/motion/introContext.js'
import { sketchablePlate } from '../src/motion/plateInk.js'

const sample = '不管有用没用，带来的相机我都收藏好了。门也锁了。'
const source = graph => graph.branches[0].groups[0].items.at(-1)
const panel = (g, simpleMotion) =>
  layoutField(stabilizeField(g), { simpleMotion }).byId.get(g.activeId)
function speech(final = sample) {
  const stream = streamProjector('whisper-speakers')
  assert.equal(stream.advance({ partial: final.slice(0, 5), time: 900 }), undefined)
  return stream.advance({ final, time: 4200, speaker: 1, at: 0, to: 4 }).graph
}

test('让步短句里的正反两种可能不应否定后面的主体，保留已有构图且不改摘录', () => {
  const g = speech()
  const before = structuredClone(g)
  const item = source(g)
  assert.equal(item.text, '带来的相机我都收藏好了')
  assert.equal(item.performance.picture, 'camera')
  assert.ok(independentAlternative(item.text, item.detail, item.performance.word))
  for (const simple of [true, false]) {
    const n = panel(g, simple)
    assert.equal(n.performance?.picture, 'camera')
    assert.equal(n.performance?.word, '相机')
    assert.equal(n.performance?.source, item.text)
    if (simple) assert.ok(sketchablePlate(n.performance))
  }
  assert.deepEqual(g, before)
})

test('同一个词在不同话题里的含义依上下文和重复结构判断，不直接消去否定词', () => {
  const text = '这些包裹我都寄出去了'
  for (const lead of ['我没用', '我没去', '不管有用没去', '我也没用过', '他说不管有用没用',
    '不管授没授权', '无论有许可没许可', '不管够没够', '不管有没有批准', '我不确定有没有用'])
    assert.equal(independentAlternative(text, lead + '，' + text + '。', '包裹'), false, lead)
  for (const body of ['我都没寄过包裹', '我说包裹都到了', '包裹我也许会退回', '包裹我们都不想收了',
    '包裹我们都在讨论是否公开', '包裹我都想退回', '退回的包裹', '这些包裹他都退回了',
    '这些包裹我全都想退回', '这些包裹我全都应该扔了', '包裹我们全都要退回'])
    assert.equal(independentAlternative(body, '无论去没去，' + body + '。', '包裹'), false, body)
  for (const tail of ['撤回上一句。', '更正刚才的说法。', '先别展示。', '我没寄。', '不对。', '这是玩笑。',
    '不许公开。', '只看原图。', '等我确认。', '不能展示。', '不过刚才那句不是真的。', text + '。',
    '没有同意。', '暂未寄出。', '收回这句。'])
    assert.equal(independentAlternative(text, '甭管去没去，' + text + '。' + tail, '包裹'), false, tail)
})

test('不为私密、手选、断句、改写、过时的图或用户关闭的画面另选新图', () => {
  const g = speech()
  const prior = source(g).performance
  for (const changes of [{ private: true }, { withdrawn: true }, { edited: true }, { manual: true },
    { paperQuiet: true }, { paperProof: true }, { paperSober: true }, { captionCheck: true }, { partial: true },
    { artSlot: { state: 'pending' } }, { performance: undefined },
    { performance: { ...prior, owner: 'old' } }, { performance: { ...prior, source: '旧物件' } },
    { detail: sample + '我没用过它。' }, { detail: sample.replace('不管有用没用', '我没用过那台相机') }]) {
    const copy = structuredClone(g)
    Object.assign(source(copy), changes)
    for (const simple of [true, false]) {
      const n = panel(copy, simple)
      if (changes.artSlot) assert.deepEqual(n.artSlot, changes.artSlot)
      else assert.notEqual(n.performance?.picture, 'camera', JSON.stringify(changes) + simple)
    }
  }
  for (const state of [{ reactions: false }, { speakerReactions: false }]) {
    for (const simple of [true, false])
      assert.notEqual(panel({ ...g, ...state }, simple).performance?.picture, 'camera', JSON.stringify(state)+simple)
  }
})
