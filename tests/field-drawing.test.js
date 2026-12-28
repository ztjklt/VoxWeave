import test from 'node:test'
import assert from 'node:assert/strict'
import { observeDrawing } from '../src/fieldDrawing.js'
import { fieldIllustrations } from '../src/fieldIllustrations.js'

test('新图等镜头停稳，优先画焦点，改道可以打断排队，字幕更新和回访均不重画', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const media = new EventTarget()
  const oldMedia = globalThis.matchMedia
  globalThis.matchMedia = () => media
  t.after(() => {
    if (oldMedia) globalThis.matchMedia = oldMedia
    else delete globalThis.matchMedia
  })
  const make = (id) => {
    const art = {
      dataset: { motif: 'book' },
      getAttribute: () => null,
      querySelectorAll: () => [],
      getClientRects: () => [{}],
      removeEventListener() {},
    }
    return {
      art,
      dataset: { id },
      isConnected: true,
      querySelector: (selector) => (selector === '.field-art' ? null : art),
    }
  }
  const nodes = [make('near'), make('focus'), make('far')]
  const [near, focus, far] = nodes
  const layer = { contains: (el) => nodes.includes(el), querySelectorAll: () => nodes }
  const root = { dataset: { motion: 'true' } }
  const controller = observeDrawing(root, layer)
  const tick = (ms) => t.mock.timers.tick(ms)
  const byId = new Map(
    nodes.map(({ dataset: { id } }, i) => [id, { id, x: [176, 0, 1200][i], y: 0, w: 120, h: 140 }]),
  )
  function frame(x, settled = true, mode = null) {
    controller.camera({
      world: { byId, activeId: 'focus' },
      width: 600,
      height: 500,
      view: { x, y: 0 },
      scale: 1,
      settled,
      mode,
    })
  }
  const stages = () => nodes.map((n) => n.dataset.drawing)
  frame(0, false)
  tick(500)
  assert.deepEqual(stages(), ['wait', 'wait', 'wait'])
  frame(0)
  tick(70)
  assert.deepEqual(stages(), ['queued', 'play', 'wait'])
  frame(580, false)
  tick(310)
  assert.deepEqual(stages(), ['wait', 'play', 'wait'])
  frame(1200)
  tick(70)
  assert.equal(far.dataset.drawing, 'play')
  tick(2500)
  frame(0)
  tick(70)
  assert.deepEqual(stages(), ['play', undefined, undefined])
  frame(0)
  tick(2460)
  frame(0)
  assert.deepEqual(stages(), [undefined, undefined, undefined])
  focus.art.dataset.motif = 'hall'
  frame(0)
  tick(50)
  assert.equal(focus.dataset.drawing, 'play')
  frame(0, false, { x: 0, y: 0, k: 1 })
  assert.equal(focus.dataset.drawing, undefined)
  near.art.dataset.motif = 'calendar'
  frame(0)
  media.matches = true
  media.dispatchEvent(new Event('change'))
  tick(400)
  assert.equal(near.dataset.drawing, undefined)
  media.matches = false
  root.dataset.motion = 'false'
  far.art.dataset.motif = 'route'
  frame(1200)
  assert.equal(far.dataset.drawing, undefined)
  controller.stop()
})

test('场景小画只用于有空间的明确公开主题，同组不堆图，保留数字、原图、问题与分条', () => {
  const note = { kind: 'note', panel: true, w: 520, owner: 'main', inside: 'one' }
  const captions = [
    '公众参与',
    '听证会',
    '地铁',
    '湿地',
    '湿地不存在',
    '湿地占80%',
    '要保护湿地吗',
    '老街',
    '校园',
    '森林',
  ]
  const nodes = captions.map((label, i) => ({
    ...note,
    label,
    id: String(i),
    inside: i < 2 ? 'same' : String(i),
  }))
  nodes[3].image = 'existing.png'
  nodes[7].listPart = true
  nodes[8].mark = { type: 'bar' }
  nodes[9].w = 410
  assert.deepEqual(
    [...fieldIllustrations(nodes)],
    [
      ['0', { landscape: 'meeting' }],
      ['2', { landscape: 'travel' }],
    ],
  )
})
