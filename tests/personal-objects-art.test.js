import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createPenCatalog } from '../src/pen/catalog.js'
import { drawPen, penDrawing, stampDrawing } from '../src/pen/drawing.js'
import atHome from '../src/pen/library/atHome.js'
import carriers from '../src/pen/library/carriers.js'
import crossroads from '../src/pen/library/crossroads.js'
import everyday from '../src/pen/library/everyday.js'
import layers from '../src/pen/library/layers.js'
import social from '../src/pen/library/social.js'
import well from '../src/pen/library/well.js'
import objects from '../src/pen/library/personalObjects.js'

// Keep this fixture local so the drawings can be tested before shelf registration.
const prior = [...atHome, ...carriers, ...crossroads, ...everyday, ...layers, ...social, ...well]
const catalog = createPenCatalog([['已有实物', prior], ['随身物件', objects]])

test('每张图有独立的名称、实物词和笔稿，原有包裹仍归原图', () => {
  assert.ok(objects.length >= 8 && objects.length <= 12)
  const identity = ([id, title, tags, marks]) => [id, title, ...tags.split(' '), marks.join('\n')]
  const used = new Set(prior.flatMap(identity))
  for (const row of objects) {
    const [id, title, tags] = row
    assert.match(id, /^[a-z][a-zA-Z]{1,25}$/u)
    for (const key of identity(row)) {
      assert.ok(key && !used.has(key), id)
      used.add(key)
    }
    const words = tags.split(' ')
    assert.deepEqual(catalog.spokenFor(id), words)
    assert.equal(catalog.search(title)[0].entry, row)
    for (const word of words) {
      assert.equal(catalog.search(word)[0].entry, row, word)
      assert.ok(catalog.permits(id, '桌上放着' + word + '。', word), word)
    }
  }
  for (const word of ['包裹', '快递', '快递箱']) {
    assert.equal(catalog.search(word)[0].entry[0], 'parcel', word)
  }
})

test('只在完整配件词里避开父物体，独立提及仍可用，纸杯电话也不被拆开', () => {
  const pairs = [
    ['吉他包', 'guitarBag', '吉他', 'guitar'],
    ['吉它包', 'guitarBag', '吉它', 'guitar'],
    ['手机保护壳', 'phoneCase', '手机', 'phone'],
    ['电脑包', 'laptopBag', '电脑', 'laptop'],
    ['笔记本电脑包', 'laptopBag', '笔记本电脑', 'laptop'],
    ['耳机充电盒', 'earbudCase', '耳机', 'headphones'],
    ['手机充电头', 'wallCharger', '手机', 'phone'],
    ['镜头盖', 'lensCap', '镜头', 'camera'],
    ['行李箱吊牌', 'luggageTag', '行李箱', 'travel'],
    ['车钥匙', 'carKey', '钥匙', 'key'],
    ['快递袋', 'shippingBag', '快递', 'parcel'],
    ['纸质水杯', 'paperCup', '水杯', 'glassWater'],
    ['纸杯电话', 'cupTelephone', '纸杯', 'paperCup'],
  ]
  for (const [full, owner, part, parent] of pairs) {
    const text = '先拿起' + full + '，再拿起' + part + '。'
    assert.equal(catalog.search(full)[0].entry[0], owner)
    assert.ok(catalog.permits(owner, text, full), full)
    assert.equal(catalog.permits(parent, text, part), false, full)
    assert.ok(catalog.permits(parent, text, part, text.lastIndexOf(part)), part)
  }
  const words = new Set(objects.flatMap(([id]) => catalog.spokenFor(id)))
  for (const word of ['眼镜盒', '手机壳', '纸杯', '耳机充电仓', '表带']) assert.ok(words.has(word), word)
  for (const word of ['眼镜', '琴包', '拉链', '充电器', '充电盒', '保护壳', '带盖', '软包']) {
    assert.ok(!words.has(word), word)
  }
})

test('每次落笔都能解析，着色轮廓闭合，印章与现场笔迹一致且留有页边', () => {
  for (const row of objects) {
    const [id, , , marks] = row
    for (const mark of marks) assert.match(mark, /^[bpshtrow_][wajycpmnksl]? [MO]/u, id)
    const stamp = stampDrawing(structuredClone(row)).strokes
    const { strokes } = penDrawing(row)
    assert.equal(strokes.length, marks.join('').match(/[MO]/gu).length, id)
    assert.equal(stamp.length, strokes.length, id)
    let end = 0
    for (const [i, { line, at, span, len, size, color, fill, d, ribbon }] of strokes.entries()) {
      assert.ok(at >= end && span > 0 && len > 0 && (size && color || fill), id)
      assert.equal(stamp[i].d, d, id)
      assert.equal(stamp[i].ribbon, ribbon, id)
      if (fill) {
        assert.equal(line[0].x, line.at(-1).x, id)
        assert.equal(line[0].y, line.at(-1).y, id)
      }
      for (const { x, y, u, v } of line) {
        assert.ok(Math.min(x, 240 - x) > Math.abs(u) + size, id)
        assert.ok(Math.min(y, 220 - y) > Math.abs(v) + size, id)
      }
      end = at + span
    }
    assert.ok(end > .9 && end <= 1, id)
  }
})

// Count just nib contacts, excluding the wash and pressure ribbon fills.
function contacts(row, stage) {
  let start
  const points = []
  drawPen({
    save() {}, restore() {}, beginPath() {}, closePath() {}, lineTo() {}, arc() {}, fill() {},
    moveTo(x, y) { start = [x, y] },
    stroke() { points.push(start) },
  }, row, stage)
  return points
}

test('主体先成形，最后的动作线在回放抵达前不抢先出现', () => {
  for (const row of objects) {
    const { id, strokes } = penDrawing(row)
    const final = strokes.at(-1)
    assert.ok(final.size && final.color && !final.fill, id)
    const lines = strokes.filter(s => s.size)
    // At half time only closed, inked forms count. A broad shadow or
    // a late accent cannot make a tiny subject pass the size check.
    const body = lines.filter(s => s.fill && s.at + s.span <= .5).flatMap(s => s.line)
    for (const [axis, extent] of [['x', 240], ['y', 220]]) {
      const coords = body.map(point => point[axis])
      assert.ok(Math.max(...coords) - Math.min(...coords) >= extent / 2, id)
    }
    const start = s => [s.line[0].x, s.line[0].y]
    assert.deepEqual(contacts(row, 0), [], id)
    assert.deepEqual(contacts(row, .5), lines.filter(s => s.at < .5).map(start), id)
    assert.deepEqual(contacts(row, final.at), lines.slice(0, -1).map(start), id)
    assert.deepEqual(contacts(row, 1), lines.map(start), id)
  }
})
