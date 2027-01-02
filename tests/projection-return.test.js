import assert from 'node:assert/strict'
import test from 'node:test'
import { projectionReturn } from '../src/projectionReturn.js'

function trial(reloading = false) {
  let active = false
  const trace = []
  const root = {
    setAttribute(name) { assert.equal(name, 'data-page-return'); active = true },
    removeAttribute(name) { assert.equal(name, 'data-page-return'); active = false },
    querySelector(selector) {
      assert.equal(selector, '.board, .focus-sheet')
      return {
        getAnimations({ subtree }) {
          assert.equal(subtree, true)
          return [Infinity, 320, 470].map(endTime => ({
            effect: { getComputedTiming: () => ({ endTime }) },
            finish() { trace.push(endTime) },
          }))
        },
      }
    },
  }
  const project = projectionReturn(reloading)
  const show = data => project(root, data, () => trace.push(active ? 'immediate' : 'ordinary'))
  return { active: () => active, root, show, trace, project }
}

test('投影恢复 · 仅已展示过的页在清黑后第一次重新挂载时跳过入场，后续照常', () => {
  const r = trial()
  for (const frame of [{ blackout: true }, {}, { blackout: true }, { blackout: true }, {}, {}]) r.show(frame)
  assert.deepEqual(r.trace, ['ordinary', 'ordinary', 'ordinary', 'ordinary', 'immediate', 320, 470, 'ordinary'])
  assert.equal(r.active(), false)
})

test('投影恢复 · 首次连接、画布和引文照常，切场不会继承上一页', () => {
  for (const next of [{ infinite: {} }, { quote: {} }]) {
    const r = trial()
    for (const frame of [{}, { blackout: true }, next, { blackout: true }, {}]) r.show(frame)
    assert.deepEqual(r.trace, Array(5).fill('ordinary'))
  }
})

test('投影恢复 · 挂载失败不留标记，视口尚未出现时仍执行原有挂载', () => {
  const r = trial()
  r.show({})
  r.show({ blackout: true })
  assert.throws(() => r.project(r.root, {}, () => { throw Error('failed') }), /failed/u)
  assert.equal(r.active(), false)
  assert.equal(r.project(null, { blackout: true }, () => true), true)
  assert.equal(r.project(null, {}, () => 'ok'), 'ok')
})

test('投影恢复 · 重载接收端必须先清黑，第一张授权页才跳过入场，直接进入仍照常', () => {
  const r = trial(true)
  r.show({ blackout: true })
  r.show({})
  r.show({})
  assert.deepEqual(r.trace, ['ordinary', 'immediate', 320, 470, 'ordinary'])
  const initial = trial(true)
  initial.show({})
  assert.deepEqual(initial.trace, ['ordinary'])
})
