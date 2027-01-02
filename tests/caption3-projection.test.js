import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { continuousScale, zoomContinuous } from '../src/continuousCanvas.js'
import {
  captionChannel, projectedMeasure, previousLine, voiceLines,
  voiceOutlet, voiceOverlap, voicePosition,
} from '../src/fieldVoice.js'
import { drafts } from '../src/listen.js'

// Use the actual declarations, not a second copy of the lane formula.
// This small reader only accepts the units and numeric functions used here.
function declaration(path, selector, property) {
  const css = readFileSync(new URL('../src/' + path, import.meta.url), 'utf8')
  const rule = ('\n' + css).split('\n' + selector + ' {')[1]?.split('}')[0]
  const value = rule?.split(property + ':')[1]?.split(';')[0].trim()
  assert.ok(value, selector + ' / ' + property)
  return value
}
const strip = declaration('storyScene.css', '.field-root[data-caption-space] .field-camera-window', 'bottom')
const heading = declaration('fieldOrientation.css', '.field-orientation', '--orientation-h')
const limit = declaration('fieldOrientation.css', '  .field-orientation', '--orientation-limit')
const page = declaration('engine/sessionAtlas.css', '.atlas-voice-lane', 'flex').replace(/^0 0 /, '')
function px(value, width, height, screen = height, indexHeight = 0) {
  // On desktop, resolve the same optional index reservation as the board.
  // Without an index the whole height is available. Preserve the narrow
  // layout's fallback as written in CSS. Reject every unknown variable.
  value = value.replace(/var\(--orientation-limit,\s*([\d.]+%)\)/g, (_, fallback) =>
    width >= 720 ? limit.replace(/100% - var\(--index-fit-height,\s*([\d.]+)px\)/g,
      (_, zero) => String(height - (indexHeight || Number(zero)))) : fallback)
  const unit = { px: 1, '%': height / 100, cqw: width / 100, vh: screen / 100 }
  const op = { min: Math.min, max: Math.max, clamp: (a, b, c) => Math.max(a, Math.min(b, c)) }
  let expr = value.replace(/([\d.]+)(cqw|px|vh|%)/g, (_, n, u) => Number(n) * unit[u])
  while (expr.includes('(')) {
    const next = expr.replace(/(min|max|clamp)\(([-\d.,\s]+)\)/g, (_, name, args) =>
      op[name](...args.split(',').map(Number)))
    assert.notEqual(next, expr, 'unknown CSS expression')
    expr = next
  }
  assert.ok(Number.isFinite(Number(expr)))
  return Number(expr)
}
function frame(width, screen, overview = false) {
  const full = screen - (overview ? px(heading, width, screen) : 0)
  const height = Math.round(full - px(strip, width, full, screen))
  const captionHeight = Math.round(full) - height
  const view = Object.freeze({ x: 0, y: 0, k: 1 })
  const node = Object.freeze({ id: 'focus', x: 0, y: 0, w: 280, h: 128 })
  return { width, height, captionHeight, view, settled: true, scale: continuousScale(view, width, height),
    mode: overview ? { fit: true } : null,
    world: { activeId: node.id, nodes: [node], wires: [] } }
}
function inside(f, box, extras = []) {
  assert.ok(box && Number.isFinite(box.font) && box.font >= 16 && box.columns >= 6)
  assert.ok(box.w >= (box.columns + 2.5) * box.font - 0.01)
  assert.ok(box.h >= (box.lines === 2 ? 3.56 : 1.7) * box.font)
  assert.ok(box.x - box.w / 2 >= 8 && box.x + box.w / 2 <= f.width - 8)
  assert.ok(box.y - box.h / 2 >= (box.docked ? f.height : 0))
  assert.ok(box.y + box.h / 2 <= f.height + f.captionHeight)
  assert.equal(voiceOverlap(f, box), false)
  for (const o of extras) assert.ok(
    Math.abs(box.x - o.x) * 2 >= box.w + o.w + 8 - 0.01 ||
    Math.abs(box.y - o.y) * 2 >= box.h + o.h + 8 - 0.01)
}

test('07a · 字幕用本屏实际高度，常规贴点、移动停靠与全图保留栏同口径', () => {
  for (const [w, h, expected] of [
    [1280, 720, 24], [1366, 768, 26], [1920, 1080, 32], [2560, 1440, 43],
    [3840, 2160, 64], [1024, 768, 20], [1440, 1080, 28], [390, 844, 16],
  ]) {
    const normal = frame(w, h)
    const close = voicePosition(normal)
    inside(normal, close)
    assert.equal(close.side, 'below')
    assert.equal(close.font, expected)
    for (const mode of [{ fit: true }, { anchor: {} }, { region: {} }]) {
      const f = { ...normal, mode }
      const dock = voicePosition(f)
      inside(f, dock)
      assert.ok(dock.docked && dock.lines === 2)
      assert.equal(dock.font, expected)
    }
    const moving = { ...normal, settled: false }
    const dock = voicePosition(moving)
    inside(moving, dock)
    assert.ok(dock.docked && dock.font === expected)
    assert.deepEqual(voicePosition(normal), close)
  }
})

test('目录占位只在桌面生效，正文和定位栏按实际可用高度分配', () => {
  assert.equal(px(heading, 719, 900, 900, 871), 81)
  assert.equal(px(heading, 1280, 900, 900, 0), 81)
  assert.equal(px(heading, 1280, 900, 900, 824), 76)
  assert.equal(px(heading, 1280, 900, 900, 880), 68)
  assert.equal(px(heading, 1280, 900, 900, 1000), 68)
  assert.ok(Math.abs(px(heading, 1512, 982, 982, 950) - 75.6) < 1e-9)
})

test('07a · 真实保留高度只扣一次，4K 有效区至少容纳 1080p 两倍的正文画幅', () => {
  for (const overview of [false, true]) {
    const hd = frame(1920, 1080, overview)
    const uhd = frame(3840, 2160, overview)
    assert.ok(uhd.height >= hd.height * 2)
    assert.ok(uhd.scale >= hd.scale * 2)
    for (const f of [hd, uhd]) {
      const b = voicePosition({ ...f, covered: true })
      inside(f, b)
      assert.equal(b.font / f.width, 32 / 1920)
      assert.ok(f.captionHeight >= b.h + 4)
      assert.ok(f.captionHeight <= (f.height + f.captionHeight) * .13 + 1)
    }
  }
  assert.equal(frame(1920, 1080).height, 944)
  assert.equal(frame(1280, 720).height, 626)
  const smaller = frame(1280, 720)
  const stale = { ...smaller, height: 650, captionHeight: 70, covered: true }
  const b = voicePosition(stale)
  inside(stale, b)
  assert.ok(b.font < 24 && b.lines === 2)
})

test('03b · 手动缩放只改变主图，自由变焦不改字幕位置、字号或列数', () => {
  const f = frame(1920, 1080)
  const expected = voicePosition({ ...f, covered: true })
  for (const k of [.01, .5, 1, 2, 9]) {
    const view = Object.freeze(zoomContinuous(f.view, f.width, f.height, { x: 360, y: 187 }, k))
    const moved = { ...f, view, mode: view, scale: continuousScale(view, f.width, f.height) }
    assert.deepEqual(voicePosition(moved), expected)
    assert.equal(view.k, k)
  }
})

test('03b · 镜头掠过无标签线、标签或场景边界时，旧框不再安全', () => {
  const f = frame(1920, 1080)
  const b = voicePosition(f)
  const x = (b.x - f.width / 2) / f.scale
  const y = (b.y - f.height / 2) / f.scale
  for (const wire of [
    { points: [{ x, y: y - 100 }, { x, y: y + 100 }] },
    { points: [{ x: x - 600, y }, { x: x + 600, y }] },
    { caption: { x, y, w: 28, h: 24 } },
  ]) {
    const next = { ...f, world: { ...f.world, wires: [wire] } }
    assert.equal(voiceOverlap(next, b), true)
    const moved = voicePosition(next)
    inside(next, moved)
    assert.notEqual(moved.side, b.side)
  }
  const scene = { gutter: { ...b }, reading: { bounds: { x: 500, y: 340, w: 440, h: 182 } } }
  assert.equal(voiceOverlap({ ...f, scene }, b), true)
  inside({ ...f, scene }, voicePosition({ ...f, scene }))
})

test('03b · 二维码、转写和讲者工具同时占位时，先找两侧都不靠边的空档', () => {
  const f = { ...frame(1920, 1080), covered: true }
  const y = f.height + f.captionHeight / 2
  const extras = [{ x: 162, y, w: 324, h: 140 }, { x: 1436, y, w: 968, h: 180 }]
  const gap = voicePosition(f, extras)
  inside(f, gap, extras)
  assert.equal(gap.font, 32)
  assert.equal(gap.lines, 2)
  assert.ok(gap.x < f.width / 2 && gap.x - gap.w / 2 > 324)
  const controls = [{ x: 960, y: f.height + 103, w: 1920, h: 66 }]
  const single = voicePosition(f, controls)
  inside(f, single, controls)
  assert.equal(single.lines, 1)
  const full = [{ x: 960, y, w: 1920, h: f.captionHeight }]
  assert.equal(voicePosition(f, full), null)
  assert.deepEqual(voicePosition(f, extras), gap)
  const slim = { ...frame(320, 210), settled: false }
  const short = voicePosition(slim)
  inside(slim, short)
  assert.equal(short.lines, 1)
  assert.equal(short.font, 16)
})

test('07a · 独立目录在二维码让位后仍按实际可见区域放下完整两行', () => {
  for (const [w, h, expected] of [[1280, 720, 24], [1920, 1080, 32], [3840, 2160, 64]]) {
    const panel = { width: w, height: h }
    const lane = px(page, w, h - w * .02 - 78, h)
    for (const outlet of [w * .93, w * .72, w * .38]) {
      const b = voiceOutlet(panel, outlet, lane)
      assert.equal(b.font, expected)
      assert.equal(b.x, outlet / 2)
      assert.equal(b.y, lane / 2)
      assert.ok(b.w <= outlet && b.h <= lane && b.lines === 2)
      assert.equal(b.w, (b.columns + 2.5) * b.font)
    }
  }
  const f = { width: 1920, height: 1080 }
  assert.equal(voiceOutlet(f, 280, 62).font, 16)
  assert.equal(voiceOutlet(f, 280, 50), null)
  assert.equal(voiceOutlet(f, 90, 124), null)
})

test('07a · 逐字追加、宽字母、组合字、纠正和回带都不超出同一栏', () => {
  const alphabet = []
  const measure = projectedMeasure(c => {
    alphabet.push(c)
    return /[mwMW]/.test(c) ? 1.06 : .7
  })
  const f = frame(1920, 1080)
  const box = voicePosition(f)
  const text = 'mWwM'.repeat(9) + '，树冠 e\u0301 和路标，距离改为 26 米。'
  const prefix = Array.from(text)
  for (const reserve of [0, 3, 5]) {
    const columns = box.columns - reserve
    for (let i = 1; i <= prefix.length; i++) {
      const part = prefix.slice(0, i).join('')
      const change = { append: true, from: i - 1, until: i }
      const { visible } = voiceLines(part, columns, box.lines, change, measure)
      assert.ok(visible.length >= 1 && visible.length <= 2)
      for (const line of visible) {
        const row = line.map(p => p.word).join('')
        assert.ok(measure(row) <= columns + 1e-6)
      }
      assert.deepEqual(voicePosition(f), box)
    }
    assert.ok(measure(previousLine(text, columns, measure)) <= columns - 1 + 1e-6)
  }
  assert.deepEqual(alphabet, Array.from({ length: 95 }, (_, i) => String.fromCharCode(32 + i)))
  assert.ok(projectedMeasure()('mw') >= 2)
  assert.ok(voiceLines(text, box.columns, 2, undefined, measure).visible.flat()
    .map(p => p.word).join('').endsWith('26 米。'))
})

test('03b · 变换视图时讲者暂隐不会补送，已过期包不会因新布局而重现', () => {
  let now = 500
  const wire = [], shown = []
  const host = captionChannel(p => wire.push(p), () => now)
  const guest = captionChannel(null, () => now)
  guest.subscribe(e => shown.push(e))
  const notices = []
  const end = host.notice.subscribe(() => notices.push(host.notice.getSnapshot()))
  host.configure('trial', true)
  host.connect(true)
  const state = { records: [], outline: [] }
  const listen = drafts(host, () => state)
  listen({ id: 'first', partial: '甲乙丙', private: true })
  assert.equal(host.notice.getSnapshot(), true)
  for (const w of [1280, 1920, 3840]) voicePosition(frame(w, w * 9 / 16))
  listen({ id: 'first', final: '甲乙丙丁。' })
  assert.equal(wire.length, 0)
  listen({ id: 'next', partial: '观察远处的山坡。' })
  assert.equal(host.notice.getSnapshot(), false)
  assert.equal(wire.length, 1)
  guest.receive(wire[0])
  assert.equal(shown.length, 1)
  now = wire[0].expires
  voicePosition(frame(1920, 1080, true))
  guest.receive(wire[0])
  assert.equal(shown.length, 1)
  assert.equal(wire.length, 1)
  assert.deepEqual(notices, [true, false])
  end()
})

test('07a · 由实际样式核对声条和附图首字的起点及行宽预算', () => {
  const css = 'voiceCaption.css'
  const em = value => {
    assert.match(value, /^[\d.]+em$/)
    return Number(value.slice(0, -2))
  }
  const pad = declaration(css, '.voice-phrase', 'padding').split(/\s+/).map(em)
  const gap = em(declaration(css, '.voice-phrase', 'gap'))
  const signal = em(declaration(css, '.voice-signal', 'width'))
  const origin = em(declaration(css,
    '.voice-phrase > :is(.voice-expression, .voice-picture) + .voice-lines', 'margin-inline-start'))
  const row = em(declaration(css, '.voice-caption .voice-phrase:has(> :is(.voice-expression, .voice-picture))', 'height'))
  assert.equal(declaration(css, '.voice-caption', 'justify-items'), 'start')
  assert.equal(declaration('engine/sessionAtlas.css', '.atlas-voice-lane .voice-phrase', 'text-align'), 'left')
  assert.ok(Math.abs(origin - gap - signal) < .001)
  assert.ok(row >= 2 * 1.5 + pad[0] * 2 && row <= 3.6)
  assert.ok(2 * pad[1] + origin <= 2.5)
  for (const [sheet, selector, reserve] of [
    [css, '.voice-caption .voice-expression', 3],
    ['motion/performance.css', '.voice-caption .voice-picture', 5],
  ]) {
    const width = em(declaration(sheet, selector, 'width'))
    assert.ok(2 * pad[1] + origin + gap + width <= 2.5 + reserve)
    assert.ok(em(declaration(sheet, selector, 'height')) <= row)
  }
})
