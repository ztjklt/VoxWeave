import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { compileFunction } from 'node:vm'
import { readFileSync } from 'node:fs'
import { Resvg } from '@resvg/resvg-js'
import { transformSync } from 'esbuild'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import * as art from '../src/fieldIllustrations.js'

const examples = [
  ['移动端可以切换深色模式', 'mobile', 'field-mobile-note'],
  ['智能手表记录静息心率', 'pulse', 'field-watch-wave'],
  ['哑铃训练以小重量开始', 'training', 'field-weight-lift'],
  ['制作短片需要剪辑', 'film', 'field-reel'],
  ['演示齿轮如何传动', 'mechanism', 'field-gear-idler'],
  ['记录每场演讲的时长', 'timer', 'field-timer-hand'],
  ['设置电子钱包', 'wallet', 'field-wallet-card'],
  ['查账发现一笔退款', 'receipt', 'field-receipt-coin'],
  ['上传文件夹里的数据', 'workspace', 'field-workspace-file'],
]
const note = (label, id = 'n', extra) => ({
  kind: 'note',
  id,
  label,
  owner: 't',
  w: 500,
  panel: true,
  ...extra,
})

test('同组不重复盖相同图案，保留有证据的金额、原图和图表空间', () => {
  const nodes = [
    note('移动端可以切换深色模式', 'a'),
    note('手机端可以阅读文章', 'b'),
    note('电子钱包', 'c', { image: 'local' }),
    note('时长', 'd', { mark: { type: 'bar' } }),
    note('付款22元', 'e'),
    note('付款36元', 'f'),
    note('有使用过平板电脑吗？', 'g'),
    note('讲解流程', 'h', { detail: '接下来介绍智能手表' }),
    note('原理', 'i'),
  ]
  const found = art.fieldIllustrations(nodes)
  assert.deepEqual([...found.keys()], ['a', 'e', 'f'])
  assert.deepEqual(found.get('e').money, [{ start: 2, text: '22元' }])
  assert.deepEqual(found.get('f').money, [{ start: 2, text: '36元' }])
  assert.equal(art.objectArt(note('账单上大约是15元')).money, undefined)
  assert.equal(art.objectArt(note('银行卡账单有一笔支付记录')).kind, 'receipt')
  assert.equal(art.objectArt(note('手机支付')).kind, 'wallet')
})

test('九个分层物件独立静态渲染，56px 缩略图保留完整轮廓', () => {
  const source = readFileSync(new URL('../src/FieldIllustration.jsx', import.meta.url), 'utf8')
  const css = readFileSync(new URL('../src/fieldIllustration.css', import.meta.url), 'utf8')
  const require = createRequire(import.meta.url)
  const { code } = transformSync(source, { loader: 'jsx', format: 'cjs' })
  const component = { exports: {} }
  compileFunction(code, ['module', 'require'])(component, (id) =>
    id.endsWith('.css') ? {} : id === './fieldIllustrations.js' ? art : require(id),
  )
  for (const [label, kind, layer] of examples) {
    const illustration = art.fieldIllustrations([note(label)]).get('n')
    assert.equal(illustration?.kind, kind, label)
    const html = renderToStaticMarkup(createElement(component.exports.FieldIllustration, { illustration }))
    const svg = html.match(/<svg .*<\/svg>/s)[0].replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" ')
    assert.match(svg, /viewBox="0 0 132 132"/)
    assert.ok(svg.includes(layer) && css.includes('.' + layer), layer)
    assert.match(svg, /field-contour/)
    assert.match(svg, /field-wash/)
    assert.doesNotMatch(svg, /(?:href=|<image|<animate|url\(| id=|NaN|undefined)/)
    const pixels = new Resvg(svg, {
      fitTo: { mode: 'width', value: 56 },
      font: { loadSystemFonts: false },
    }).render().pixels
    let covered = 0,
      boundary = 0
    for (let index = 0; index < 56 * 56; index++) {
      if (pixels[4 * index + 3] < 128) continue
      covered++
      if (index % 56 === 0 || index % 56 === 55 || index < 56 || index >= 55 * 56) boundary++
    }
    assert.ok(covered > 600, kind + ' too sparse')
    assert.equal(boundary, 0, kind + ' clipped')
  }
})
