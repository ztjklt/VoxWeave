import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { judgeTurn, liveBatchCount } from '../src/engine/liveTurns.js'
import { analysisInput } from '../src/meetingGraph.js'
import { group2 } from '../src/modelGroup.js'

const lines = ['花园已经开放', '花园新增长椅', '花园增设步道', '花园扩大了面积']
function fixture(texts = lines, patch = {}) {
  const records = texts.map((text, i) => ({
    recorded: true, speaker: '', text, begin: 3 * i, end: 3 * i + 2, ...(i === 1 && patch),
  }))
  const live = { id: 'mic', title: '现场', speech: 'aliyun', writer: group2, records, outline: [], sources: {} }
  const shadow = createShadow(live.id)
  shadow.sync(records)
  const queue = records.map((_, i) => [i])
  return { live, queue, shadow }
}

test('只合并已排队的相邻百炼短定稿，保留原批次以便失败后原序重试', () => {
  const { live, queue, shadow } = fixture()
  const original = queue.slice()
  assert.equal(liveBatchCount(live, [[0]], shadow, 0), 1)
  const count = liveBatchCount(live, queue, shadow, 0)
  assert.equal(count, 3)
  const batch = queue.splice(0, count)
  assert.deepEqual(queue, [[3]])
  queue.unshift(...batch)
  assert.deepEqual(queue, original)
  assert.ok(queue.every((v, i) => v === original[i]))
  assert.equal(liveBatchCount(live, [[0, 1], [2], [3]], shadow, 0), 2)
  assert.equal(liveBatchCount(live, [[0, 1], [2, 3]], shadow, 0), 1)
  assert.equal(liveBatchCount(live, [[0], [2]], shadow, 0), 1)
  assert.equal(liveBatchCount(live, queue, shadow, 1), 1)
  assert.equal(liveBatchCount(live, queue, shadow, Infinity), 1)
  for (const patch of [{ speech: 'whisper' }, { writer: 'deepseek' }, { needsReview: true }])
    assert.equal(liveBatchCount({ ...live, ...patch }, queue, shadow, 0), 1)
  const long = fixture([lines[0], lines[1], '花园' + '长'.repeat(90)])
  assert.equal(liveBatchCount(long.live, long.queue, long.shadow, 0), 2)
  for (const size of [100, 101]) {
    const edge = fixture([lines[0], '花园' + '长'.repeat(size - lines[0].length - 3)])
    assert.equal(liveBatchCount(edge.live, edge.queue, edge.shadow, 0), size === 100 ? 2 : 1)
  }
})

test('换题、换人、回访、撤回和非公开发言不能跨批合并', () => {
  for (const patch of [
    { speaker: '乙' }, { speakerReview: 'uncertain' }, { private: true }, { withdrawn: true },
    { partial: true }, { final: false }, { provisional: true }, { draft: true }, { imported: true },
    { recorded: false }, { begin: 10 }, ...['请保密花园面积', '撤回花园的提议', '回到花园', '换个话题谈花园',
      '但是花园需要整修', '更正花园的面积', '火车开始售票', '花园开放吗？'].map(text => ({ text })),
  ]) {
    const { live, queue, shadow } = fixture(lines, patch)
    assert.equal(liveBatchCount(live, queue, shadow, 0), 1, JSON.stringify(patch))
  }
  const { live, shadow } = fixture([lines[0], lines[1], '这段保密'])
  assert.equal(liveBatchCount(live, [[0], [1, 2]], shadow, 0), 1)
})

test('合批每条证据和视觉指令仍对应原始定稿，修订任一来源都会令整批失效', () => {
  const { live, queue, shadow } = fixture()
  const refs = queue.splice(0, liveBatchCount(live, queue, shadow, 0)).flat()
  const ticket = shadow.batch(refs)
  const context = analysisInput(live, refs)
  const points = context.turns.map(t => t.text)
  const result = {
    outline: [{ label: '花园', points }],
    audit: { accepted: refs.map(ref => ({ ref, start: 0, end: points[ref].length })), rejected: [], coverage: [] },
    visualCues: refs.map(index => ({ index, picture: 'garden', start: 0, end: 2 })),
  }
  const inspect = () => judgeTurn({ live, refs, shadow, ticket, context, result, previous: [] })
  const turn = inspect()
  assert.deepEqual(turn.change.outline[0].pointSources, refs)
  for (const i of refs)
    assert.equal(turn.extras.motionCues.get(shadow.rows[i]).get(points[i]).direction.picture, 'garden')
  shadow.sync(live.records.map((r, i) => i === 1 ? { ...r, withdrawn: true } : r))
  assert.equal(inspect().stale, true)
})
