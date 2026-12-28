import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { withBrush } from '../src/motion/brush.js'
import { drawPrint } from '../src/motion/print.js'
import { drawReceipt } from '../src/motion/receipt.js'
import { drawWorkbench } from '../src/motion/workbench.js'
import { paintPerformance } from '../src/motion/painting.js'

function sample(draw) {
  const ctx = createCanvas(360, 400).getContext('2d')
  ctx.translate(180, 200)
  withBrush(ctx, draw)
  return ctx.getImageData(0, 0, 360, 400).data
}
function coverage(pixels) {
  let n = 0
  for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 100) n++
  return n
}

test('画笔只调用一次绘制，保留文字、布局变换和裁切范围，异常也会还原状态', () => {
  const ctx = createCanvas(240, 160).getContext('2d')
  ctx.translate(17, 23)
  ctx.font = '27px serif'
  ctx.lineWidth = 5
  const width = ctx.measureText('6.70元').width
  let n = 0
  withBrush(ctx, (g) => {
    n++
    g.beginPath()
    g.roundRect(0, 0, 156, 88, 10)
    const wash = g.createLinearGradient(0, 0, 100, 100)
    wash.addColorStop(0, '#87e2c7')
    wash.addColorStop(1, '#007e73')
    g.fillStyle = wash
    g.fill()
    g.clip()
    g.fillStyle = '#112f34'
    g.fillRect(-15, -20, 210, 150)
    assert.equal(g.measureText('6.70元').width, width)
    g.fillText('6.70元', 10, 37)
  })
  assert.equal(n, 1)
  assert.equal(ctx.getImageData(197, 44, 1, 1).data[3], 0)
  assert.ok(ctx.getImageData(51, 62, 1, 1).data[3] > 0)
  assert.throws(
    () =>
      withBrush(ctx, (g) => {
        g.save()
        g.translate(33, 44)
        g.globalAlpha = 0.3
        g.lineWidth = 11
        throw Error('stop')
      }),
    /stop/,
  )
  assert.equal(ctx.getTransform().e, 17)
  assert.equal(ctx.getTransform().f, 23)
  assert.equal(ctx.globalAlpha, 1)
  assert.equal(ctx.lineWidth, 5)
})

test('长线有墨色和压力变化，同一姿态逐像素一致且没有越出局部画布', () => {
  const line = (g) => {
    g.strokeStyle = '#007e73'
    g.lineWidth = 1.5
    g.beginPath()
    g.moveTo(-143, 0)
    g.lineTo(143, 0)
    g.stroke()
  }
  const p = sample(line)
  assert.deepEqual(sample(line), p)
  const widths = new Set()
  for (let x = 45; x < 315; x++) {
    let width = 0
    for (let y = 192; y <= 208; y++) if (p[(y * 360 + x) * 4 + 3] > 25) width++
    widths.add(width)
  }
  assert.ok(widths.size >= 3)
  assert.equal(
    coverage(
      sample((g) => {
        g.globalAlpha = 0
        line(g)
      }),
    ),
    0,
  )
})

test('卷纸、分层和翻面、软件窗口、胶片、翻页都保留原先动画', () => {
  const bill = (open) =>
    sample((g) => drawReceipt(g, { open, label: '票据', main: '26.70', unit: '元', mainIn: 1 }))
  assert.ok(coverage(bill(1)) > coverage(bill(0.35)) * 1.6)
  const card = (flip, split = 0) => sample((g) => drawPrint(g, { open: 1, flip, split, level: 0.3, time: 1 }))
  const front = card(0)
  assert.ok(coverage(front) > coverage(card(0.44)) * 3)
  assert.notDeepEqual(front, card(1))
  assert.notDeepEqual(front, card(0, 0.7))
  assert.deepEqual(front, card(0))
  for (const kind of ['software', 'media', 'document']) {
    const frame = (age) => sample((g) => drawWorkbench(g, { kind, age, time: 1, open: 1, action: 'expand' }))
    const first = frame(0.05)
    assert.ok(coverage(first) > 17000)
    assert.notDeepEqual(first, frame(0.94))
    assert.deepEqual(first, frame(0.05))
  }
})

test('山水模式的观点可重复绘制，原话按原字形落笔', () => {
  const label = '留白之美'
  function render(age) {
    const ctx = createCanvas(800, 424).getContext('2d')
    const words = []
    const fill = ctx.fillText.bind(ctx)
    ctx.fillText = (word, ...args) => {
      words.push(word)
      fill(word, ...args)
    }
    paintPerformance(
      ctx,
      { kind: 'idea', action: 'introduce', label, phrase: label },
      { age, time: 1, landscape: true },
    )
    assert.ok(words.includes(label))
    return ctx.getImageData(0, 0, 372, 424).data
  }
  const final = render(2)
  assert.notDeepEqual(final, render(0.09))
  assert.deepEqual(final, render(2))
})
