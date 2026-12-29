import assert from 'node:assert/strict'
import test from 'node:test'
import { planField } from '../src/engine/plan.js'
import { editingText, followShortcut } from '../src/fieldCamera.js'

function graph() {
  const branches = ['东岸', '西岸'].map((label, i) => ({
    label, id: 'b' + i, groups: [{
      id: 'g' + i, label: '', items: [{ id: 'p' + i, text: label + '的步道已经恢复通行' }],
    }],
  }))
  return { engineVersion: 2, revision: 4, activeId: 'p0', branches }
}
const viewport = { graphRevision: 4, focusId: 'p0', visibleIds: ['p0'], width: 1280 }
const advance = (g, previous, opts = {}) =>
  planField(g, previous, viewport, { sessionId: 'current', ...opts }, 2500)

test('跟随键只在手动视角生效，在记录、搜索、输入法和快捷键组合中让给编辑器', () => {
  const event = { key: 'g', target: { closest: () => null } }
  const view = { focusId: 'p0' }
  assert.equal(editingText(event), false)
  assert.equal(followShortcut({ key: 'G' }, view), false)
  assert.equal(followShortcut(event, view), true)
  assert.equal(followShortcut(event, null), false)
  assert.equal(followShortcut({ ...event, key: '0' }, view), false)
  for (const modifier of ['ctrlKey', 'altKey', 'metaKey', 'shiftKey', 'repeat', 'isComposing', 'defaultPrevented'])
    assert.equal(followShortcut({ ...event, [modifier]: true }, view), false, modifier)
  assert.equal(followShortcut({ ...event, target: { isContentEditable: true } }, view), false)
  for (const type of ['input', 'select', 'textarea', 'contenteditable', 'textbox', 'combobox', 'searchbox']) {
    const target = { closest: (selector) => selector.includes(type) ? {} : null }
    assert.equal(editingText({ key: '?', target }), true)
    assert.equal(followShortcut({ ...event, target }, view), false)
  }
})

test('只切视角沿用同一公开图，手动、暂停与黑屏仍停止画面检索', () => {
  const g = graph()
  const initial = advance(g)
  assert.equal(initial.effects.art.candidates[0].pointId, 'p0')
  for (const policy of ['manual', 'blackout', 'held', 'paused']) {
    const locked = advance(g, initial, { [policy]: true })
    assert.equal(locked.locked, true)
    assert.equal(locked.effects.art, null)
    assert.equal(locked.graph, initial.graph)
    const released = advance(g, locked)
    assert.equal(released.locked, false)
    assert.equal(released.graph, initial.graph)
    assert.deepEqual(released.effects.art, initial.effects.art)
  }
})

test('同屏桥接是公开内容变化，手动接管、恢复时都要重算', () => {
  const g = graph()
  g.bridge = { focus: 'p0', from: 'b0', to: 'b1', verified: true }
  const initial = advance(g)
  assert.equal(initial.graph.bridge, g.bridge)
  const locked = advance(g, initial, { manual: true })
  assert.notEqual(locked.graph, initial.graph)
  assert.equal(locked.graph.bridge, undefined)
  const restored = advance(g, locked)
  assert.equal(restored.graph.bridge, g.bridge)
  assert.notEqual(restored.graph, locked.graph)
})

test('同名编号的新来源、修订、撤下、换场均不复用旧的公开内容', () => {
  const g = graph()
  const initial = advance(g)
  const held = advance(g, initial, { manual: true })
  const changed = graph()
  changed.branches[0].groups[0].items[0].text = '刚刚暂停通行'
  const amended = advance(changed, held, { manual: true })
  assert.notEqual(amended.graph, initial.graph)
  assert.equal(amended.graph.branches[0].groups[0].items[0].text, '刚刚暂停通行')
  const remove = { ...changed, branches: changed.branches.slice(1), activeId: 'p1' }
  const revoked = advance(remove, amended, { manual: true })
  assert.ok(!JSON.stringify(revoked.graph).includes('暂停通行'))
  assert.equal(advance(remove, revoked).targetId, 'p1')
  assert.notEqual(advance(g, initial, { sessionId: 'elsewhere' }).graph, initial.graph)
})

test('历史段保留自己的焦点，跨段共享的公开点不能夺走镜头或继承检索权限', () => {
  const first = { ...graph(), sessionSection: 0 }
  const old = advance(first)
  const second = { ...first, sessionSection: 1, activeId: 'p1' }
  const split = advance(second, old)
  assert.equal(split.targetId, 'p1')
  assert.equal(split.pending, null)
  const held = advance(first, split, { manual: true })
  assert.equal(held.targetId, 'p0')
  assert.equal(held.effects.art, null)
  const next = { ...first, activeId: 'p1' }
  assert.equal(advance(next, held, { manual: true }).targetId, 'p0')
  const resumed = advance(second, held)
  assert.equal(resumed.targetId, 'p1')
  const settled = planField(second, resumed, { ...viewport, focusId: 'p1', visibleIds: ['p1'] },
    { sessionId: 'current' }, 3200)
  assert.equal(settled.effects.art.sessionId, 'current')
  assert.equal(settled.effects.art.candidates[0].pointId, 'p1')
})
