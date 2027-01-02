import assert from 'node:assert/strict'
import test from 'node:test'
import { createCanvas } from '@napi-rs/canvas'
import { paintPerformance } from '../src/motion/painting.js'
import { strokeMillis } from '../src/pen/drawing.js'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { landscapeVisitor, spreadDrawing } from '../src/pen/library.js'

function speech(final) {
  const p = streamProjector('whisper-speakers')
  assert.equal(p.advance({ time: 1200, partial: final.slice(0,3) }), undefined)
  return p.advance({ time: 4400, at: 0, to: 4, final, speaker: 1 }).graph
}
const source = g => g.branches[0].groups[0].items.at(-1)
function read(g) {
  const prior = structuredClone(g)
  const [map, full] = [true, false].map(simpleMotion =>
    layoutField(stabilizeField(g), { simpleMotion }).byId.get(g.activeId))
  const visit = landscapeVisitor(full?.performance)
  assert.deepEqual(g, prior)
  return { map, full, visitor: visit?.visitor || visit?.hand?.[0],
    drawing: map?.penKey || spreadDrawing(map?.performance)?.[0] }
}
test('场景保留地点和线索，只将原句里明确出现的动物交给同一张画', () => {
  for (const [final, picture, id, word] of [
    ['一只蜜蜂停在花蕊上。','garden','bee','蜜蜂'],
    ['一朵花上停着凤蝶。','garden','swallowtail','凤蝶'],
    ['花瓣上落着一只蝴蝶。','garden','swallowtail','蝴蝶'],
    ['一朵花上停着中华蜜蜂。','garden','bee','中华蜜蜂'],
    ['蜜蜂在花朵旁停留。','garden','bee','蜜蜂'],
    ['小蜜蜂停在花蕊上。','garden','bee','蜜蜂'],
    ['蜜蜂飞到花蕊上。','garden','bee','蜜蜂'],
    ['蜜蜂在花蕊上采蜜。','garden','bee','蜜蜂'],
    ['丹顶鹤站在水面上。','river','craneBird','丹顶鹤'],
    ['湖面上站着一只丹顶鹤。','river','craneBird','丹顶鹤'],
    ['一只丹顶鹤在湖水里觅食。','river','craneBird','丹顶鹤'],
    ['水面上浮着一只海龟。','river','seaTurtle','海龟'],
    ['海龟浮在水面上。','river','seaTurtle','海龟'],
    ['海龟在水面上换气。','river','seaTurtle','海龟'],
  ]) {
    const g = speech(final), item = source(g)
    const { map, full, visitor, drawing } = read(g)
    for (const n of [map, full]) {
      assert.equal(n.performance?.owner, item.id, final)
      assert.equal(n.performance?.picture, picture, final)
      assert.equal(n.performance?.source, item.text, final)
      assert.equal(n.performance?.word, word, final)
    }
    assert.equal(drawing, id, final)
    assert.equal(visitor, id === 'swallowtail' ? 'butterfly' : id, final)
  }
})
test('讲者否定、并列或提到其他昆虫时不默认飞出蝴蝶，也不为水面配上被否认的鹤', () => {
  for (const [final, deny] of [
    ['一只蜜蜂没停在花蕊上。','bee'], ['一朵花上没有蝴蝶。','swallowtail'],
    ['丹顶鹤没站在湖面上。','craneBird'], ['花瓣上不是蝴蝶，是蜜蜂。','swallowtail'],
    ['一朵花上停着一只蝴蝶和蜜蜂。','swallowtail'], ['一只蜻蜓停在花蕊上。','swallowtail'],
  ]) {
    const { visitor, drawing } = read(speech(final))
    assert.ok(!visitor || visitor === 'none', final)
    assert.notEqual(drawing, deny, final)
  }
})
test('大画面沿笔顺写出水面主体，静止或回看时直接显示完成画面', () => {
  for (const line of ['丹顶鹤站在水面上。', '海龟浮在水面上。']) {
    const { full } = read(speech(line)), shot = full.performance
    const panel = createCanvas(800, 424).getContext('2d')
    const marks = (p, still = false) => {
      const age = p * strokeMillis / 1000
      paintPerformance(panel, shot, { age, time: age, pictureTime: age, still, level: 0 })
      const pixels = panel.getImageData(shot.artSide === 'left' ? 0 : 440, 0, 360, 424).data
      let n = 0
      for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 20) n++
      return n
    }
    const empty = marks(0), middle = marks(0.43), done = marks(1)
    assert.ok(empty < middle && middle < done, [line, empty, middle, done].join(' '))
    assert.equal(marks(0, true), done)
    assert.equal(marks(4), done)
  }
})
test('新增的动物不能接管手工、停画、被占用或已变更的场景', () => {
  const g = speech('一只蜜蜂停在花蕊上。')
  const prior = source(g).performance
  for (const changes of [{ paperQuiet: true }, { paperSober: true }, { holdPenSubject: true },
    { artSlot: { state:'pending' } }, { edited: true }, { private: true }, { withdrawn: true },
    { performance:{ ...prior, owner:'other' } }, { performance:{ ...prior, source:'已改动' } },
    { performance:{ ...prior, manual:true } }, { detail:'一只蜜蜂停在花蕊上。讲者随后撤回了说法。' }]) {
    const copy = structuredClone(g)
    Object.assign(source(copy), changes)
    const { visitor, drawing } = read(copy)
    assert.notEqual(visitor, 'bee', JSON.stringify(changes))
    assert.notEqual(drawing, 'bee', JSON.stringify(changes))
  }
})
