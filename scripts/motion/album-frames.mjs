import { createCanvas, GlobalFonts } from '@napi-rs/canvas'
import { writeFileSync, mkdirSync } from 'node:fs'
import { paintPerformance, W, H } from '../../src/motion/painting.js'
import { stageView } from '../../src/editorial.js'
import { createShadow } from '../../src/engine/adapters.js'
import { projectStage } from '../../src/engine/project.js'
import { layoutField } from '../../src/fieldLayout.js'
import { albumPractice, voiceRehearsal } from '../../src/voiceRehearsal.js'
import { createLandscape } from '../../src/ridges.js'
import assert from 'node:assert/strict'

assert.ok(GlobalFonts.registerFromPath('src/fonts/FormaSketch.woff2', 'Forma Sketch'))
const adapter = createShadow('album', () => 0)
const steps = voiceRehearsal('album').lines
let prior
const shots = []
for (let i = 0; i <= steps.length; i++) {
  const live = { id: 'album', ...albumPractice(i) }
  adapter.sync(
    live.records,
    live.outline.map((b) => ({ label: b.label })),
  )
  prior = projectStage(stageView(live), adapter, { playable: () => false }, prior)
  const world = layoutField(prior.graph)
  const shot = world.byId.get(world.activeId)?.performance || (!i && world.nodes[0].performance)
  assert.ok(shot, 'no shot ' + i)
  assert.equal(shot.phrase, i ? steps[i - 1][3] : live.title)
  shots.push(shot)
}
const size = 2,
  w = 850,
  h = 490
const grid = createCanvas(w * 2 * size, h * 3 * size)
const ctx = grid.getContext('2d')
ctx.scale(size, size)
const pic = createCanvas(W * size, H * size),
  pg = pic.getContext('2d')
pg.scale(size, size)
const bg = createCanvas(w * size, 116 * size)
const landscape = createLandscape(bg.getContext('2d'), w, 116, size, { rise: 0.5, sun: 0.1 })
const picks = [
  [1, 3.68],
  [2, 2.96],
  [5, 1.4],
  [6, 3.12],
  [7, 3.9],
  [4, 2.5],
]
for (const [i, [j, t]] of picks.entries()) {
  const x = (i % 2) * w,
    y = Math.floor(i / 2) * h
  const shot = shots[j]
  const grd = ctx.createLinearGradient(x, y, x + w, y + h)
  grd.addColorStop(0, '#fffdf4')
  grd.addColorStop(1, '#f6efe2')
  ctx.fillStyle = grd
  ctx.fillRect(x, y, w, h)
  landscape(t, { x: 0, y: 0, strength: 0 }, [])
  ctx.drawImage(bg, x, y + h - 116, w, 116)
  paintPerformance(pg, shot, { landscape: true, age: t, time: t, level: 0.08, pictureTime: t })
  ctx.drawImage(pic, x + 25, y + 8, W, H)
}
mkdirSync('release/画中有声', { recursive: true })
writeFileSync('release/画中有声/动态画页选帧.jpg', grid.toBuffer('image/jpeg', 93))
