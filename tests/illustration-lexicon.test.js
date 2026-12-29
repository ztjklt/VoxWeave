import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire } from 'node:module'
import { compileFunction } from 'node:vm'
import { readFileSync } from 'node:fs'
import { Resvg } from '@resvg/resvg-js'
import { transformSync } from 'esbuild'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as art from '../src/fieldIllustrations.js'
import { illustrationLexicon } from '../src/illustrationLexicon.js'

const note = (label, id = 'a', extra = {}) => ({
  kind: 'note',
  id,
  label,
  owner: 'section',
  w: 560,
  panel: true,
  ...extra,
})
const find = (label, extra) => art.fieldIllustrations([note(label, 'a', extra)]).get('a')?.kind

test('每条公开表达都能独立命中目标小画，文档和词表一致', () => {
  const words = illustrationLexicon.flatMap((entry) => entry.words)
  assert.equal(words.length, 160)
  assert.equal(new Set(words).size, words.length)
  const table = readFileSync(new URL('../docs/视觉引擎/28-通用贴图词库.md', import.meta.url), 'utf8')
  for (const { kind, title, words } of illustrationLexicon) {
    assert.ok(table.includes(title + ' | ' + words.join('、')), title)
    for (const label of words) assert.equal(find(label), kind, label)
  }
})

test('歧义、假设、未授权、第三方预留位及重复物件保留空位', () => {
  for (const label of [
    '用投影矩阵变换向量',
    '医生说明种植牙的事项',
    '反馈回路',
    '取样率',
    '不要展示录音',
    '假设采集语音',
    '收到了反馈吗',
    '这是保密的会议',
    '没有开会',
    '说错了，是投影',
    '稍后再放录音',
  ])
    assert.equal(find(label), undefined, label)
  for (const key of [
    'image',
    'artSlot',
    'partial',
    'withdrawn',
    'private',
    'provisional',
    'draft',
    'speakerReview',
    'mark',
    'formula',
    'listPart',
  ])
    assert.equal(find('会议', { [key]: true }), undefined, key)
  assert.equal(find('周末活动', { artSlot: true }), undefined)
  assert.equal(find('会议', { w: 479 }), undefined)
  assert.equal(find('会议', { detail: '尚未确定' }), undefined)
  const cards = [
    note('研究生完成田间取样', 'a'),
    note('试管里有溶液', 'b'),
    note('准备好试管', 'c'),
    note('发放问卷', 'd'),
    note('化验', 'e', { owner: 'elsewhere' }),
  ]
  assert.deepEqual(
    [...art.fieldIllustrations(cards)].map(([id, art]) => [id, art.kind]),
    [
      ['a', 'lab'],
      ['d', 'checklist'],
      ['e', 'lab'],
    ],
  )
})

test('二十张画各有轮廓与落笔，缩到 56 像素时独立可渲染', () => {
  const require = createRequire(import.meta.url)
  const source = readFileSync(new URL('../src/FieldIllustration.jsx', import.meta.url), 'utf8')
  const { code } = transformSync(source, { loader: 'jsx', format: 'cjs' })
  const component = { exports: {} }
  compileFunction(code, ['module', 'require'])(component, (id) =>
    id.endsWith('.css') ? {} : id === './fieldIllustrations.js' ? art : require(id),
  )
  const images = new Set()
  for (const { kind } of illustrationLexicon) {
    const html = renderToStaticMarkup(
      createElement(component.exports.FieldIllustration, { illustration: { kind } }),
    )
    const svg = html.match(/<svg .*<\/svg>/s)[0].replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
    assert.doesNotMatch(svg, /(?:href=|<image|<animate|url\(| id=|NaN|undefined)/)
    assert.match(svg, /class="field-(?:contour|pen)" style="--pen-at:0ms/)
    const { pixels } = new Resvg(svg, {
      fitTo: { mode: 'width', value: 56 },
      font: { loadSystemFonts: false },
    }).render()
    let dense = 0
    for (let i = 3; i < pixels.length; i += 4) if (pixels[i] > 127) dense++
    assert.ok(dense > 420, kind + ' ' + dense)
    images.add(pixels.toString('base64'))
  }
  assert.equal(images.size, 20)
})
