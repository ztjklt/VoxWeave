// 合成非真人。只检查公开数据、克隆替换和异常边界，不证明实际像素。
import test from 'node:test'
import assert from 'node:assert/strict'
import { freezeObject, performanceText } from '../src/motion/performanceStill.js'
import { decodeForExport } from '../src/artFallback.js'

const shot = {
  id: 'new', owner: 'page', kind: 'receipt', action: 'inspect', label: '核对',
  main: '9', unit: '元', expected: 4, statedTotal: true, inspectIndex: 3,
  source: '不可回填原段', priorMain: '797', preview: '不可回填临时词',
  items: [0, 1, 2, 3].map((value, i) => ({ label: '工序' + i, value, unit: '元' })),
}
const node = { performance: shot, label: '公开要点' }
function surface() {
  let current
  const doc = {
    createElement(tag) {
      return Object.assign(new EventTarget(), {
        tag, ownerDocument: doc, children: [], dataset: {}, textContent: '',
        appendChild(child) { this.children.push(child) },
        replaceWith(other) { assert.equal(this, current); current = other },
        remove() { current = null },
        getAttribute(name) { return this[name] },
      })
    },
  }
  const canvas = doc.createElement('canvas')
  current = canvas
  canvas.className = 'motion-object'
  canvas.dataset.lookup = JSON.stringify({ focusId: 'page', partEvent: 'new', partIndex: 0 })
  canvas.getContext = () => ({ scale() {} })
  canvas.toDataURL = () => 'data:image/png;base64,AA=='
  return { canvas, output: () => current }
}
function caption(el) {
  assert.equal(el.className, 'motion-fallback')
  assert.equal(el.children[0].textContent, '明细待核对')
  assert.equal(el.children[1].textContent, '口述总额　9元')
  const rows = el.children.slice(2)
  assert.deepStrictEqual(rows.map(row => row.children[0].textContent), ['1　工序0', '2　工序1', '3　工序2'])
  assert.deepStrictEqual(rows.map(row => row.dataset.selected), ['true', undefined, undefined])
  assert.equal(rows[0].children[1].textContent, '0元')
  assert.equal(rows[0].children[1].dataset.amount, 'true')
}

test('上下文和编码分别失效。保留当页的核对状态、选项和零值，输入不变', () => {
  const original = structuredClone(node)
  for (const reason of ['null', 'throw', 'lost', 'during', 'paint', 'empty', 'encode']) {
    const { canvas, output } = surface()
    let lost = reason === 'lost'
    canvas.getContext = () => {
      if (reason === 'throw') throw Error()
      if (reason === 'null') return null
      return { scale() {}, isContextLost: () => lost }
    }
    if (reason === 'empty') canvas.toDataURL = () => 'data:,'
    if (reason === 'encode') canvas.toDataURL = () => { throw Error() }
    freezeObject(canvas, node, 800, 424, () => {
      if (reason === 'paint') throw Error()
      if (reason === 'during') lost = true
    })
    caption(output())
    assert.deepStrictEqual(node, original)
  }
})

test('静帧成功、解码失败和迟到错误分别处理。一次失败只能替换一次', async () => {
  for (const order of ['error-first', 'reject-first', 'ok']) {
    const { canvas, output } = surface()
    freezeObject(canvas, node, 800, 424, () => {})
    const poster = output()
    assert.equal(poster.tag, 'img')
    assert.equal(poster.className, 'motion-object')
    Object.assign(poster, { naturalWidth: 1600, naturalHeight: 848 })
    let finish
    poster.decode = () => new Promise((resolve, reject) => {
      finish = order === 'ok' ? resolve : () => reject(Error())
    })
    const pending = decodeForExport(poster)
    if (order === 'error-first') poster.dispatchEvent(new Event('error'))
    finish()
    await pending
    if (order === 'ok') assert.equal(output(), poster)
    else {
      poster.dispatchEvent(new Event('error'))
      caption(output())
    }
  }
})

test('文字只从当前公开动作取得。已有替代不重复，撤回后旧替代也要消失', () => {
  const line = { ...shot, kind: 'spread', phrase: '条件满足才移向右侧' }
  assert.deepStrictEqual(performanceText(line, '短标题'), {
    heading: line.phrase, phrase: null, main: null, rows: [],
  })
  const print = { kind: 'print', label: '外层', phrase: '外层翻向背面', items: [] }
  assert.equal(performanceText(print).phrase, print.phrase)
  for (const valid of [true, false]) {
    const { canvas, output } = surface()
    let removed = false
    canvas.nextElementSibling = {
      classList: { contains: name => name === 'motion-fallback' },
      remove() { removed = true },
    }
    freezeObject(canvas, valid ? node : undefined, 800, 424, () => assert.fail())
    assert.equal(output(), null)
    assert.equal(removed, !valid)
  }
})
