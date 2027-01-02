import test from 'node:test'
import assert from 'node:assert/strict'
import { rankNodes, sameRankProtection } from '../src/engine/rank.js'

// Synthetic independent topics. The first one goes quiet before the second.
// No transcript, audio, external service or rendering clock enters this test.
function rankScene({ size = 4, tail = 10, duration = 15000, elapsed = 45000, evidence = false,
  activeId = 'other', pin = false, explicit = false } = {}, selected = [], prior) {
  const nodes = new Map(), rows = [], signals = []
  const publicIds = new Map([['old','v3'], ['series','v1'], ['other','v2']])
  const aliases = { old: 'series' }
  for (const [id, label, n] of [['series', '植物栽培', size], ['other', '手工装订', tail]]) {
    const refs = []
    nodes.set(id, { id, label, refs, status: 'confirmed', role: 'topic' })
    for (let i = 0; i < n; i++) {
      const sourceId = 'r' + (rows.length + 1)
      const point = label + '实验记录' + i
      refs.push({ sourceId })
      const beginMs = rows.at(-1)?.endMs || 0
      rows.push({ sourceId, beginMs, endMs: beginMs + (id === 'series' ? duration : elapsed / tail), text: point })
      if (id === 'series' && explicit) signals.push({ id, sourceId, explicit: true })
      if (evidence) {
        const key = 'p' + sourceId
        publicIds.set(key, 'v' + (publicIds.size + 1))
        nodes.set(key, { id: key, owner: id, label: point, refs: [{ sourceId }], role: 'claim', status: 'confirmed' })
      }
    }
  }
  const protectedIds = new Set([activeId])
  for (const [id, key] of publicIds) if (selected.includes(key)) protectedIds.add(aliases[id] || id)
  const now = rows[size - 1].endMs + elapsed
  const rank = rankNodes({ nodes, rows, edges: [], signals, now, pins: new Set(pin ? ['series'] : []), protectedIds }, prior)
  return {
    nodes, rank,
    canReuse: next => sameRankProtection(rank, { activeId, aliases }, publicIds, next),
  }
}

test('同一批内容的普通卡片、全图和跟随可复用排名，私有保护位不进入卡片', () => {
  const a = rankScene({ evidence: true, tail: 1, elapsed: 15000 })
  assert.equal(a.canReuse(['v4']), true)
  assert.equal(a.canReuse(['v2']), true)
  assert.equal(a.canReuse([]), true)
  assert.equal(JSON.stringify([...a.nodes]).includes('guarded'), false)
  assert.equal(sameRankProtection(undefined, {}, new Map(), []), false)
})

test('临时强调到期时，点击和离开核心都须重新计算。别名和正在发言的点按同一目标识别', () => {
  const options = { size: 5, explicit: true }
  const idle = rankScene(options)
  const held = rankScene(options, ['v1'], idle.rank)
  assert.equal(idle.nodes.get('series').core, false)
  assert.equal(held.nodes.get('series').core, true)
  assert.equal(idle.canReuse(['v1']), false)
  assert.equal(held.canReuse([]), false)
  assert.equal(held.canReuse(['v3', 'v2']), true)
  assert.equal(rankScene({ ...options, elapsed: 14999 }).canReuse(['v1']), true)
  assert.equal(rankScene({ ...options, elapsed: 15000 }).canReuse(['v1']), false)
  assert.equal(rankScene({ ...options, activeId: 'series' }).canReuse(['v1']), true)
})

test('长解释和近期多项说明转安静后，选择与释放同样会影响排名', () => {
  for (const size of [4, 6]) {
    const opts = { evidence: true, size }
    const cold = rankScene(opts)
    const held = rankScene(opts, ['v1'])
    assert.ok(cold.nodes.get('series').coverage)
    assert.equal(cold.nodes.get('series').core, false)
    assert.equal(held.nodes.get('series').core, true)
    assert.equal(cold.canReuse(['v1']), false)
    assert.equal(held.canReuse([]), false)
  }
})

test('对照完整重算。允许复用时，每个节点的角色、权重、核心和覆盖都相同', () => {
  const views = [[], ['v2'], ['v1'], ['v3','v4'], ['v9','v2']]
  for (const opts of [{}, {size: 5, explicit: true}, {size: 5, evidence: true}, {size: 4, evidence: true},
    {size: 2, evidence: true}, {tail: 1, elapsed: 5000, explicit: true}, {pin: true, explicit: true}]) {
    const fresh = views.map(v => rankScene(opts, v))
    for (const a of fresh) for (const [i, next] of views.entries()) {
      if (a.canReuse(next)) assert.deepEqual(a.nodes, fresh[i].nodes)
    }
  }
})
