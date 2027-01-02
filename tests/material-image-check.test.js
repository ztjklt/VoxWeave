import assert from 'node:assert/strict'
import test from 'node:test'
import { preparePresentation } from '../src/presentationMaterials.js'
import { imageChecks } from '../src/imageReview.js'
import { finishImport, imageNoticeText, readMaterials, undoReceipt, warningImage } from '../src/materialReceipt.js'

const empty = () => preparePresentation({})
const photo = n => new File([String(n)], '同名.png', { type: 'image/png' })
const options = {
  readImage: async file => 'data:image/png;base64,' + btoa(await file.text()),
  recognize: async () => ({ text: '', confidence: 36, sensitive: true }),
}
const locate = (notice, doc) => warningImage(notice, doc, imageChecks(doc))

test('同名图和失败附件同时加入，核对入口跟随原图，点击不改变授权', async () => {
  const base = empty()
  const result = await readMaterials(base, [photo(1), new File(['bad'], '坏.docx'), photo(2)], options)
  const { notices, after } = finishImport(null, base, [result])
  const initial = JSON.stringify(after)
  assert.equal(notices.length, 3)
  assert.equal(after.cards.length, 2)
  assert.deepEqual(notices.filter(n => !n.label).map(n => locate(n, after)), [0, 1])
  assert.equal(locate(notices.find(n => n.label), after), undefined)
  for (const n of notices) {
    assert.doesNotMatch(JSON.stringify(n), /data:image/)
    assert.equal(imageNoticeText(n, locate(n, after)), n.text)
  }
  assert.equal(initial, JSON.stringify(after))
  assert.ok(after.cards.every(c => c.visibility === 'private'))
})

test('删除、换序、原位编辑、冒用同一编号或脱离原会话后不显示旧位置', async () => {
  const { notices, doc } = await readMaterials(empty(), [photo(1), photo(2)], options)
  const [a, b] = doc.cards
  const n = notices[0]
  assert.equal(locate(n, doc), 0)
  for (const cards of [[], [b], [b, a], [{ ...a }], [{ ...a, src: b.src }], [{ ...a, quickGranted: true }]]) {
    const index = locate(n, { ...doc, cards })
    assert.equal(index, undefined)
    assert.doesNotMatch(imageNoticeText(n, index), /同名|图片\s*1/)
  }
  assert.equal(locate({ ...n, imageIndex: 1 }, doc), undefined)
  assert.equal(locate(JSON.parse(JSON.stringify(n)), doc), undefined)
  assert.equal(warningImage(n, doc, new Map()), undefined)
})

test('分批新增和撤销保留先前未变的图片定位，撤掉的入口同时消失', async () => {
  const base = empty()
  const first = await readMaterials(base, [photo(1)], options)
  const second = await readMaterials(first.doc, [photo(2)], options)
  const report = finishImport(null, base, [first, second])
  assert.deepEqual(report.notices.map(n => locate(n, report.after)), [0, 1])
  const back = undoReceipt(report, report.after)
  assert.equal(back.notices.length, 1)
  assert.equal(locate(back.notices[0], back.after), 0)
})

test('图注和文件名提示不依赖识字，前插失败或重复诊断不会错指同一张图', async () => {
  const base = empty()
  const files = [new File(['bad'], '失败.docx'), photo(1), photo(1),
    new File(['2'], '内部资料.png', { type: 'image/png' })]
  const { notices, doc } = await readMaterials(base, files, { readImage: options.readImage })
  assert.equal(doc.cards.length, 2)
  assert.deepEqual(notices.map(n => locate(n, doc)), [undefined, undefined, 1])
  assert.match(notices[2].text, /文件名/)
  const restricted = new File(['# 展览\n![内部资料](同名.png)'], '图注.md')
  const result = await readMaterials(base, [restricted, photo(3)], { readImage: options.readImage })
  assert.equal(locate(result.notices.at(-1), result.doc), 0)
  assert.doesNotMatch(result.notices.at(-1).text, /内部资料/)
})

test('重导同图触发冲突时定位原有卡片，不能指向列表末尾', async () => {
  const { doc } = await readMaterials(empty(), [photo(1), photo(2)], { readImage: options.readImage })
  const files = [new File(['1'], '不对外公开.png', { type: 'image/png' })]
  const retry = await readMaterials(doc, files, { readImage: options.readImage })
  assert.equal(retry.doc.cards.length, 2)
  assert.equal(locate(retry.notices[0], retry.doc), 0)
  assert.equal(retry.doc.cards[0].visibility, 'private')
})
