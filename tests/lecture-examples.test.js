import assert from 'node:assert/strict'
import test from 'node:test'
import { lectureExample, lectureExamples } from '../src/lectureExamples.js'
import { captionChannel } from '../src/fieldVoice.js'
import { publicRevision, withLectureTerms } from '../scripts/lecture-replay/terms.mjs'

test('「河涌」只校对这场录音的显示用字，保留听写原文、返回时刻与节点身份', () => {
  const raw = { at: 2400, event: { id: 0, final: '保留三条河冲。' } }
  const row = withLectureTerms(raw)
  assert.deepEqual(row, { at: 2400, event: { id: 0, final: '保留三条河涌。', heard: '保留三条河冲。' } })
  assert.equal(raw.event.final, row.event.heard)
  const partial = withLectureTerms({ at: 800, event: { id: 0, partial: '三条河冲' } })
  assert.equal(partial.event.partial, '三条河涌')
  assert.deepEqual(withLectureTerms({ at: 10, event: { elapsed: 1 } }), { at: 10, event: { elapsed: 1 } })
  const point = { id: 'a', text: '五条河冲基本被填埋', detail: '是河冲' }
  const groups = [{ label: '河冲填埋', items: [point] }]
  const revision = publicRevision({
    at: 1200,
    graph: {
      activeId: 'a',
      branches: [
        { label: '滨海湿地案例', groups },
        { label: '其他案例', groups: structuredClone(groups) },
      ],
    },
  })
  assert.equal(revision.at, 1200)
  assert.equal(revision.graph.activeId, 'a')
  assert.equal(revision.graph.branches[0].groups[0].label, '河涌填埋')
  assert.deepEqual(revision.graph.branches[0].groups[0].items[0], {
    id: 'a',
    text: '五条河涌基本被填埋',
    detail: '是河涌',
  })
  assert.deepEqual(revision.graph.branches[1].groups, groups)
  assert.equal(point.detail, '是河冲')
})

test('中文发言后第一包的短英文猜测不闪到台上，仍显示缩写、英语连续发言和定稿', () => {
  const seen = []
  const host = captionChannel()
  host.configure('本场', true)
  host.subscribe((event) => seen.push(event.text))
  host.text('Wait', false, {})
  host.text('在历史街区。', true, {})
  const next = {}
  host.text('Wait', false, next)
  host.text('我们', false, next, 'Wait')
  host.text('AI', false, {})
  host.text('Wait', false, {}, 'Wa')
  host.text('Wait', true, {})
  host.text('Then', false, {})
  assert.deepEqual(seen, ['Wait', '在历史街区。', '我们', 'AI', 'Wait', 'Wait', 'Then'])
})

test('普通启动没有本机原声片段，试用片段按历史公开时刻选择画布', () => {
  assert.equal(lectureExamples.size, 0)
  const maps = [
    { at: 0, graph: { activeId: '原貌' } },
    { at: 6570, graph: { activeId: '保留' } },
    { at: 24261, graph: { activeId: '补种承诺' } },
  ]
  const timeline = [
    { at: 4200, item: { id: 0, partial: '有承诺', replace: true } },
    { at: 19047, item: { id: 0, final: '答应重建以后补种' } },
  ]
  const example = lectureExample({ kind: 'promise', timeline, maps, duration: 20200 })
  assert.deepEqual(
    example.timeline.map((e) => e.at),
    [4200, 6570, 19047],
  )
  assert.deepEqual(example.build(15000).records, [])
  assert.deepEqual(example.build(19047).records, [{ text: '答应重建以后补种' }])
  assert.equal(example.graphAt(6569).activeId, '原貌')
  assert.equal(example.graphAt(6570).activeId, '保留')
  assert.equal(example.graphAt(example.overview).activeId, '保留')
  assert.equal(example.after, 24261)
  assert.equal(example.graphAt(example.after).activeId, '补种承诺')
  assert.equal(example.build(0).saving, false)
  assert.deepEqual(example.build(0).records, [])
  assert.equal(timeline.length, 2)
  assert.equal(timeline[1].step, undefined)
})

test('暂停期间只续期当前一行，不重发内容，不把已经过期的听写带到新投影', () => {
  let t = 1000
  const projector = captionChannel(
    () => {},
    () => t,
  )
  const received = []
  projector.subscribe((event) => received.push(event))
  const host = captionChannel(
    (e) => projector.receive(e),
    () => t,
  )
  host.configure('A', true)
  host.connect(true)
  assert.equal(host.hold(), false)
  host.text('答应保留河涌', false, {})
  assert.equal(received.length, 1)
  const serial = received[0].serial
  t += 2200
  assert.equal(host.hold(), true)
  assert.deepEqual(received[1], { serial, hold: true, expires: t + 4200 })
  host.connect(false)
  host.connect(true)
  t += 1400
  assert.equal(host.hold(), true)
  assert.equal(received.length, 2)
  t += 4201
  assert.equal(host.hold(), false)
  host.text('新的句子', false, {})
  host.configure('A', false)
  assert.deepEqual(received.at(-1), { clear: true })
  assert.equal(host.hold(), false)
  projector.receive({ hold: true, serial, expires: t + 5001 })
  assert.deepEqual(received.at(-1), { clear: true })
})
