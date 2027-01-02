// 非真人合成。检查产品投影与重开，独立于原 126 项，不改任何评分器。
import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { stagePerformances } from '../src/motion/score.js'

function fields(graph) {
  return graph.branches.flatMap(b => b.groups.flatMap(g => g.items.map(item => {
    const result = { id: item.id }
    if (Object.hasOwn(item, 'performance')) {
      const shot = item.performance
      if (shot === null || shot === undefined) result.performance = shot
      else {
        assert.equal(typeof shot, 'object')
        assert.ok(!Array.isArray(shot))
        result.performance = {}
        for (const key of ['id', 'owner', 'kind', 'action', 'accent'])
          if (Object.hasOwn(shot, key)) result.performance[key] = shot[key]
      }
    }
    return result
  })))
}

test('普通引文的显式空串经重建与落盘仍是自有空串', () => {
  const raw = {
    engineVersion: 2, theme: 'ink', narrated: true, sceneMode: 'auto', activeId: 'p',
    branches: [{ label: '片段 1', groups: [{ label: '', items: [
      { id: 'p', role: 'claim', text: '彼此各有侧重' },
    ] }] }],
  }
  const first = structuredClone(raw)
  stagePerformances(first, ['p'])
  const shot = first.branches[0].groups[0].items[0].performance
  assert.equal(shot?.picture, 'verse')
  assert.ok(Object.hasOwn(shot, 'accent'))
  assert.equal(shot.accent, '')
  const reopened = JSON.parse(JSON.stringify(raw))
  stagePerformances(reopened, ['p'])
  assert.deepStrictEqual(fields(reopened), fields(first))
  assert.deepStrictEqual(fields(JSON.parse(JSON.stringify(first))), fields(first))
})

test('在每次有效定稿后核对全部条目的动作归属和原始 accent。无演出条目也保留', () => {
  const stream = streamProjector('whisper')
  const turns = ['我核对这张收据，装框费17元。', '另外一笔是运费8元。', '双方各有侧重。']
  let seen = false
  for (const [i, final] of turns.entries()) {
    const t = i * 1000
    assert.equal(stream.advance({ time: t + 100, partial: final.slice(0, 3), replace: true }), undefined)
    const { graph } = stream.advance({ time: t + 700, at: i, to: i + 0.6, final })
    const first = fields(graph)
    assert.ok(first.length)
    seen ||= first.some(p => typeof p.performance?.accent === 'string' && p.performance.accent.length > 0)
    assert.deepStrictEqual(fields(stream.opening()), first, '重开差异，包 ' + i)
    assert.deepStrictEqual(fields(JSON.parse(JSON.stringify(graph))), first, '序列化差异，包 ' + i)
  }
  assert.ok(seen, '至少一个公开动作需要有非空重点词')
})
