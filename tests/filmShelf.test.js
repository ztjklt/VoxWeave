import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvas } from '@napi-rs/canvas'
import { drawFilmShelf, drawCamera, drawCut } from '../src/motion/filmShelf.js'

function render(draw, time, still = false, level = 0) {
  const g = createCanvas(488, 408).getContext('2d')
  g.translate(4, 4)
  g.setLineDash([1, 3])
  g.globalAlpha = 0.8
  const transform = g.getTransform()
  const alpha = g.globalAlpha
  draw(g, { time, still, level })
  assert.deepEqual(g.getTransform(), transform)
  assert.deepEqual(g.getLineDash(), [1, 3])
  assert.equal(g.globalAlpha, alpha)
  for (const bounds of [
    [0, 0, 488, 4],
    [0, 404, 488, 4],
    [0, 0, 4, 408],
    [484, 0, 4, 408],
    [4, 4, 35, 35],
  ])
    assert.ok(!g.getImageData(...bounds).data.some(Boolean))
  return g.getImageData(4, 4, 480, 400).data
}

for (const [draw, subject, t, bounds] of [
  [drawFilmShelf, '电影海报抽出', 2, [141, 10, 187, 174]],
  [drawCamera, '相机出片', 3, [155, 265, 184, 110]],
  [drawCamera, '镜头合焦', 1, [181, 104, 114, 111]],
  [drawCut, '剪刀合拢', 2, [164, 65, 153, 262]],
  [drawCut, '片段分开', 3, [134, 45, 202, 140]],
])
  test(subject + '时主体内像素变化且可重复绘制', () => {
    const first = render(draw, 0)
    const later = render(draw, t)
    const [x, y, w, h] = bounds
    let n = 0
    for (let j = y; j < y + h; j++)
      for (let i = x; i < x + w; i++) {
        const p = 4 * (j * 480 + i)
        if (Math.abs(first[p] - later[p]) > 35) n++
      }
    assert.ok(n > w * h * 0.15, `${n} changed pixels`)
    assert.deepEqual(later, render(draw, t + 6000))
    assert.deepEqual(render(draw, 2, true), render(draw, 4, true, 1))
  })
