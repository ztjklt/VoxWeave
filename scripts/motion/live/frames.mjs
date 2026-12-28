import { deliveryDir } from './delivery.mjs'
// Contact sheet from frames of the completed stream. These timings are
// editor-selected *after* capture and never enter the app or recognizer.
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const [dir, ...picked] = process.argv.slice(2)
const seconds = picked.map(Number)
assert.ok(seconds.length === 12 && seconds.every((s, i) => s >= 0 && (!i || s > seconds[i - 1])))
const stamps = readdirSync(dir)
  .filter((n) => n.endsWith('.jpg'))
  .map((n) => parseInt(n))
  .sort((a, b) => a - b)
assert.ok(seconds.at(-1) * 30 <= stamps.at(-1))
const w = 640,
  h = 400,
  margin = 30,
  space = 16
const sheet = createCanvas(w * 3 + 2 * space + 2 * margin, 4 * (h + 54) + margin * 2 + 82)
const g = sheet.getContext('2d')
g.fillStyle = '#eeeade'
g.fillRect(0, 0, sheet.width, sheet.height)
g.fillStyle = '#143f36'
g.font = '600 42px "Songti SC",serif'
g.fillText('织语  ·  随讲成画', margin, 65)
g.textAlign = 'right'
g.font = '500 23px "PingFang SC", sans-serif'
g.fillText('林亦原声    /    本机听写与实时画布    /    连续实录选帧', sheet.width - margin, 61)
for (const [i, t] of seconds.entries()) {
  const k = stamps.findLast((n) => n <= t * 30)
  const frame = await loadImage(readFileSync(join(dir, String(k).padStart(5, '0') + '.jpg')))
  const x = margin + (w + space) * (i % 3),
    y = margin + 65 + Math.floor(i / 3) * (h + 54)
  g.drawImage(frame, x, y, w, h)
  g.fillStyle = '#b0472d'
  g.fillRect(x, y + h + 21, 27, 4)
  g.textAlign = 'left'
  g.fillStyle = '#2d5046'
  const label = [Math.floor(t / 60), Math.floor(t % 60)].map((v) => String(v).padStart(2, '0')).join(':')
  g.font = '500 22px Menlo,monospace'
  g.fillText(label, x + 40, y + h + 31)
}
writeFileSync(join(deliveryDir(), '全程十二帧.jpg'), sheet.toBuffer('image/jpeg', 94))
