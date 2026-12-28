import { createCanvas, GlobalFonts } from '@napi-rs/canvas'
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createLandscape } from '../../src/ridges.js'
import { paintPerformance, W, H } from '../../src/motion/painting.js'
import { stageView } from '../../src/editorial.js'
import { createShadow } from '../../src/engine/adapters.js'
import { projectStage } from '../../src/engine/project.js'
import { printPractice, voiceRehearsal } from '../../src/voiceRehearsal.js'
import assert from 'node:assert/strict'
const font = fileURLToPath(new URL('../../src/fonts/FormaSketch.woff2', import.meta.url))
if (!GlobalFonts.registerFromPath(font, 'Forma Sketch')) throw Error('缺少本地手写字体')
const lesson = voiceRehearsal('press')
let prior
const adapter = createShadow('proof', () => 0)
const shots = new Map()
for (const [i, row] of lesson.lines.entries()) {
  const live = { ...printPractice(i + 1), id: 'proof' }
  adapter.sync(
    live.records,
    live.outline.map((b) => ({ label: b.label })),
  )
  prior = projectStage(stageView(live), adapter, { playable: () => false }, prior)
  const { graph: g } = prior
  const shot = g.branches
    .flatMap((b) => b.groups.flatMap((g) => g.items))
    .find((p) => p.id === g.activeId)?.performance
  assert.ok(shot, row[2])
  assert.equal(shot.phrase, row[3])
  shots.set(row[2], { shot, at: row[0] / 1000 })
}
assert.equal(shots.get('回访').shot.owner, shots.get('账单').shot.owner)
assert.equal(new Set(Array.from(shots.values(), ({ shot }) => shot.owner)).size, 7)
const picks = [
  ['开场', 1.02],
  ['查询', 2.04],
  ['线稿', 0.96],
  ['修改', 0.91],
  ['预览', 1.12],
  ['回访', 1.21],
]
const scale = 2,
  width = 1776,
  head = 150,
  stride = 492,
  height = head + stride * 3 + 120
const canvas = createCanvas(width * scale, height * scale),
  g = canvas.getContext('2d')
g.scale(scale, scale)
g.fillStyle = '#f6efe5'
g.fillRect(0, 0, width, height)
const light = g.createRadialGradient(789, 500, 18, 789, 500, 1310)
light.addColorStop(0, '#fffcf4ba')
light.addColorStop(1, '#f6efe500')
g.fillStyle = light
g.fillRect(0, 0, width, height)
let seed = 1347
function rand() {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}
for (let i = 0; i < 73000; i++) {
  g.fillStyle = i % 2 ? '#fef8d976' : '#765d3810'
  g.fillRect(rand() * width, rand() * height, 0.7 + rand() * 3, 0.5 + rand())
}
for (let i = 0; i < 1500; i++) {
  const x = rand() * width,
    y = rand() * height
  g.strokeStyle = '#a7835716'
  g.lineWidth = 0.83
  g.beginPath()
  g.moveTo(x, y)
  g.quadraticCurveTo(x + 4, y - 3, x + 13 * rand(), y + 10 * rand() - 6)
  g.stroke()
}
// A single scroll. The landscape runs behind each pair without a frame
// around individual objects or labels over the original spoken text.
function landscape(h, y, time, sun, opacity) {
  const land = createCanvas(width * scale, h * scale)
  createLandscape(land.getContext('2d'), width, h, scale, { rise: 1, sun })(time, {
    x: 0,
    y: 0,
    strength: 0.1,
  })
  g.save()
  g.globalAlpha = opacity
  g.drawImage(land, 0, y - h, width, h)
  g.restore()
}
for (let i = 0; i < 3; i++) {
  const last = i === 2
  landscape(
    last ? 265 : 172,
    last ? height : head + (i + 1) * stride - 16,
    3.1 + i * 6,
    last ? 1 : 0,
    last ? 0.87 : 0.46,
  )
}
g.save()
g.translate(100, 84)
g.rotate(-0.062)
g.fillStyle = '#bb472a'
g.beginPath()
g.roundRect(-24, -39, 48, 78, 6)
g.fill()
g.strokeStyle = '#f6efe5'
g.lineWidth = 1.1
g.strokeRect(-20, -35, 40, 70)
g.fillStyle = '#fffae8'
g.font = '500 34px "Forma Sketch"'
g.textAlign = 'center'
g.fillText('织', 0, -4)
g.fillText('语', 0, 29)
g.restore()
g.font = '500 58px "Forma Sketch"'
g.fillStyle = '#192e26'
g.fillText('山水手绘画布', 158, 106)
g.font = '500 31px "Forma Sketch"'
g.fillStyle = '#446052'
g.textAlign = 'right'
g.fillText('试讲选帧', width - 79, 101)
const layer = createCanvas(W * scale, H * scale),
  ctx = layer.getContext('2d')
ctx.scale(scale, scale)
for (const [i, [chapter, age]] of picks.entries()) {
  const { shot, at } = shots.get(chapter)
  const x = 60 + (i % 2) * (width - W - 120),
    y = head + stride * Math.floor(i / 2)
  paintPerformance(ctx, shot, { landscape: true, age, time: at + age, level: 0.25 })
  g.drawImage(layer, x, y, W, H)
}
const directory = new URL('../../release/山水手绘/', import.meta.url)
mkdirSync(directory, { recursive: true })
writeFileSync(new URL('山水手绘画布.jpg', directory), canvas.toBuffer('image/jpeg', 95))
