import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { compileFunction } from 'node:vm'
import { Resvg } from '@resvg/resvg-js'
import { transformSync } from 'esbuild'
import postcss from 'postcss'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as motifs from '../src/fieldIllustrations.js'

const require = createRequire(import.meta.url)
const source = readFileSync(new URL('../src/FieldIllustration.jsx', import.meta.url), 'utf8')
const css = readFileSync(new URL('../src/fieldIllustration.css', import.meta.url), 'utf8')
const { code } = transformSync(source, { loader: 'jsx', format: 'cjs' })
const component = { exports: {} }
compileFunction(code, ['module', 'require'])(component, (id) =>
  id.endsWith('.css') ? {} : id === './fieldIllustrations.js' ? motifs : require(id),
)

function svg(illustration) {
  const html = renderToStaticMarkup(createElement(component.exports.FieldIllustration, { illustration }))
  const picture = html.match(/<svg .*<\/svg>/s)[0]
  return picture.replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
}

function thumbnail(props) {
  return new Resvg(svg(props), {
    fitTo: { mode: 'width', value: 56 },
    font: { loadSystemFonts: false },
  }).render().pixels
}

test('小图静帧无需外部图层，缩到 56 像素仍完整可见', () => {
  for (const kind of ['book', 'hall', 'seat', 'route', 'gate', 'calendar']) {
    const props = { kind, cancelled: kind === 'calendar' }
    const drawing = svg(props)
    assert.doesNotMatch(drawing, /(?:href=|<image|<animate|url\(| id=)/)
    assert.match(drawing, /class="field-contour" style="--pen-at:0ms/)
    const pixels = thumbnail(props)
    let visible = 0
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 127) visible++
    assert.ok(visible > 800, kind)
  }
})

test('两馆缩成单色仍有不同屋顶，可用座位与容量条互不混淆', () => {
  const a = thumbnail({ kind: 'hall', ratio: 1 })
  const b = thumbnail({ kind: 'hall', ratio: 1, cool: true })
  let silhouette = 0
  for (let i = 3; i < 56 * 18 * 4; i += 4) if (Math.abs(a[i] - b[i]) > 95) silhouette++
  assert.ok(silhouette > 10)
  assert.match(svg({ kind: 'hall', ratio: 0.5 }), /class="field-capacity-bar"[^>]*width="56"/)
  assert.doesNotMatch(svg({ kind: 'seat' }), /field-capacity-bar/)
})

test('仅明确取消才盖印，静态与减少动态效果始终显示完成态', () => {
  const card = (label) =>
    svg(motifs.fieldIllustrations([{ id: 'e', panel: true, w: 480, label, kind: 'note' }]).get('e'))
  assert.match(card('周末活动已取消'), /field-cancel-seal/)
  assert.doesNotMatch(card('周末活动尚未取消'), /field-cancel-seal/)
  const animated = new Set()
  postcss.parse(css).walkDecls('animation', (d) => {
    if (d.value === 'none') return
    assert.match(d.parent.parent.params, /prefers-reduced-motion: no-preference/)
    assert.match(d.parent.selector, /data-motion='true'.*data-drawing='play'/s)
    assert.doesNotMatch(d.value, /infinite/)
    animated.add(d.value.split(' ')[0])
  })
  assert.ok(animated.has('field-seal-press') && animated.has('field-cushion-settle'))
})
