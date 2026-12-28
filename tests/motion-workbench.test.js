import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvas } from '@napi-rs/canvas'
import { drawWorkbench } from '../src/motion/workbench.js'

const kinds = ['software', 'media', 'document']
const actions = ['inspect', 'focus', 'revise', 'expand']
test('工具物件的定格可复现，各动作改变主体，绘制不污染调用方画笔', () => {
  const canvas = createCanvas(368, 406)
  const g = canvas.getContext('2d')
  g.translate(184, 203)
  g.fillStyle = '#123456'
  const snapshot = (state) => {
    g.clearRect(-184, -203, 368, 406)
    drawWorkbench(g, state)
    assert.equal(g.fillStyle, '#123456')
    assert.equal(g.getTransform().e, 184)
    return Buffer.from(canvas.data())
  }
  const blank = snapshot({ kind: 'unknown' })
  for (const kind of kinds) {
    const frozen = snapshot({ kind })
    assert.notDeepEqual(frozen, blank)
    assert.deepEqual(snapshot({ kind, open: 0 }), blank)
    for (const action of actions) {
      const state = { kind, action, priorCount: 1, count: 2 }
      const start = snapshot({ ...state, age: 0 })
      assert.notDeepEqual(snapshot({ ...state, age: 0.8 }), start)
      assert.deepEqual(snapshot({ ...state, age: 8, time: 0 }), snapshot({ ...state, age: 20, time: 0 }))
    }
    assert.deepEqual(snapshot({ kind }), frozen)
  }
})

test('引入、折页、拆解、扫描和修订的投影均在 330 × 366 之内', () => {
  const c = createCanvas(380, 416)
  const g = c.getContext('2d')
  g.translate(190, 208)
  for (const kind of kinds)
    for (const action of actions) {
      g.clearRect(-190, -208, 380, 416)
      for (let i = 0; i <= 26; i++) {
        drawWorkbench(g, {
          kind,
          action,
          open: Math.min(1, 0.125 * i),
          age: 0.7,
          time: i * 0.331,
          level: 1,
          count: 3,
        })
      }
      g.clearRect(-165, -183, 330, 366)
      assert(!c.data().some(Boolean), kind + ' ' + action)
    }
})
