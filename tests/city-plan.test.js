import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import test from 'node:test'
import { compileFunction } from 'node:vm'
import { Resvg } from '@resvg/resvg-js'
import { transformSync } from 'esbuild'
import postcss from 'postcss'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const require = createRequire(import.meta.url)
const source = readFileSync(new URL('../src/CityGrove.jsx', import.meta.url), 'utf8')
const css = readFileSync(new URL('../src/cityGrove.css', import.meta.url), 'utf8')
const component = { exports: {} }
const { code } = transformSync(source, { loader: 'jsx', format: 'cjs' })
compileFunction(code, ['module', 'require'])(component, (id) => (id.endsWith('.css') ? {} : require(id)))

function markup(props) {
  return renderToStaticMarkup(createElement(component.exports.CityGrove, { motion: false, ...props }))
}

function render(props) {
  const svg = markup(props)
    .replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
    .replace('</svg>', '<style>' + css + '</style></svg>')
  return new Resvg(svg, { font: { loadSystemFonts: false } }).render()
}

function differences(before, after, x, y, width, height) {
  const a = before.pixels
  const b = after.pixels
  let count = 0
  for (let row = y; row < y + height; row++) {
    for (let col = x; col < x + width; col++) {
      const i = (row * before.width + col) * 4
      if (a.readUInt32LE(i) !== b.readUInt32LE(i)) count++
    }
  }
  return count
}

test('地铁线由三个连续笔段组成，开启线路只改变剖面', () => {
  const town = { subject: 'town' }
  const route = { ...town, route: true }
  const delays = [...markup(route).matchAll(/class="cg-tunnel" style="--cg-at:(\d+)ms"/g)]
  assert.deepEqual(
    delays.map((m) => Number(m[1])),
    [0, 330, 660],
  )
  const before = render(town)
  const after = render(route)
  assert.equal(differences(before, after, 0, 0, 480, 180), 0)
  for (const x of [30, 165, 305]) assert.ok(differences(before, after, x, 180, 130, 90) > 100)
})

test('风险与保留标记使用同一对完好房屋，保留时改成实线', () => {
  const props = { subject: 'town', route: true }
  const risk = markup({ ...props, protection: 'risk' })
  assert.equal((risk.match(/class="cg-boundary"/g) || []).length, 2)
  assert.equal(risk.replace(' data-protection="risk"', ''), markup(props))
  const before = render(props)
  const dashed = render({ ...props, protection: 'risk' })
  const kept = render({ ...props, protection: 'keep' })
  for (const [x, width] of [
    [65, 185],
    [260, 150],
  ]) {
    assert.ok(differences(before, dashed, x, 40, width, 170) > 150)
    assert.ok(differences(before, kept, x, 40, width, 170) > differences(before, dashed, x, 40, width, 170))
  }
  assert.equal(differences(dashed, kept, 0, 211, 480, 77), 0)
})

test('树木风险只添一处提醒笔迹，显式受损阶段仍沿用原动画', () => {
  const grove = { subject: 'grove' }
  const before = render(grove)
  const after = render({ ...grove, signal: 'risk' })
  const mark = differences(before, after, 265, 200, 45, 18)
  assert.ok(mark > 50)
  assert.equal(differences(before, after, 0, 0, 480, 288), mark)
  for (const phase of ['damaged', 'repairing']) {
    assert.equal(markup({ ...grove, phase, signal: 'risk' }), markup({ ...grove, phase }))
    assert.equal(markup({ subject: 'town', phase, protection: 'keep' }), markup({ subject: 'town', phase }))
  }
  assert.equal(markup({ ...grove, route: true, protection: 'risk' }), markup(grove))
  assert.equal(markup({ subject: 'town', signal: 'risk' }), markup({ subject: 'town' }))
})

test('线路裁切和标注过渡仅在允许动态时生效，静态导出直接取完成态', () => {
  const rules = postcss.parse(css)
  let reveal = false
  rules.walkRules((rule) => {
    if (!/\.cg-(tunnel|boundary|tree-risk|survey)\b/.test(rule.selector)) return
    for (const declaration of rule.nodes) {
      if (!['clip-path', 'transition', 'animation'].includes(declaration.prop)) continue
      assert.match(rule.selector, /\[data-scene-motion='true'\]/)
      const media = rule.parent.name === 'starting-style' ? rule.parent.parent : rule.parent
      assert.equal(media.params, '(prefers-reduced-motion: no-preference)')
      if (declaration.prop === 'transition' && declaration.value.includes('clip-path')) reveal = true
    }
  })
  assert.ok(reveal)
})
