import test from 'node:test'
import assert from 'node:assert/strict'
import { strToU8, zipSync } from 'fflate'
import { currentNotices, noticeTarget } from '../src/materialIssues.js'
import { finishImport, readMaterials, undoReceipt } from '../src/materialReceipt.js'
import { indexMaterials, indexOffice } from '../src/presentationImport.js'
import { preparePresentation } from '../src/presentationMaterials.js'

const empty = () => preparePresentation({})
const file = (name, data = 'bad') => new File([data], name)
const word = xml => zipSync({ 'word/document.xml': strToU8(xml) })
const paragraph = word('<document><p><t>修复后的说明</t></p></document>')
const diagnostic = '模拟内部异常 /example/directory/detail.xml mock@invalid.test'
const badReader = async () => { throw Error(diagnostic) }
const hidden = /invalid zip|mismatch|MOCK|模拟内部|example|directory|detail\.xml|invalid\.test|资料目录|[\u202e\\]/iu

function display(report, item) {
  const pos = report.files.length > 1 && report.files.findIndex(f => f.slot === item.slot) + 1
  return noticeTarget(item, pos, report.after.sections)
}

test('坏 DOCX 在预览、确认和重试时均有本地说明，保留文件与问题编号，修复可以撤销', async () => {
  const doc = empty(), bad = file('不能展开.docx'), good = file('说明.txt', '背景说明段')
  const { preview } = await readMaterials(doc, [bad, good], { preview: true })
  assert.match(preview.warnings[0], /DOCX.*副本|重新选择.*DOCX/u)
  assert.doesNotMatch(preview.warnings[0], hidden)
  const result = await readMaterials(doc, [], { batch: preview, selection: [preview.sections[0]] })
  const report = finishImport(null, doc, [result])
  const [item] = report.notices
  assert.equal(item.text, preview.warnings[0])
  assert.equal(item.retry, bad)
  assert.equal(display(report, item).label, '不能展开.docx，文件 1 · 问题 1')
  const retry = await readMaterials(result.doc, [item.retry], {})
  const again = finishImport(report, result.doc, [retry], item)
  assert.equal(again.after, result.doc)
  assert.equal(again.notices[0].slot, item.slot)
  assert.deepEqual(display(again, again.notices[0]), display(report, item))
  const fixed = await readMaterials(again.after, [file('不能展开.docx', paragraph)], {})
  const done = finishImport(again, again.after, [fixed], again.notices[0])
  assert.deepEqual(done.after.sections.map(s => s.text), ['背景说明段', '修复后的说明'])
  assert.ok(done.files[0].repaired && !done.files[1].repaired)
  assert.equal(done.notices.length, 0)
  assert.doesNotMatch(JSON.stringify(done.after), /不能展开|重新选择/u)
  const back = undoReceipt(done, done.after)
  assert.equal(back.notices[0].retry, bad)
  assert.equal(back.notices[0].serial, item.serial)
})

test('同名坏件不泄露包内目录，仍逐个恢复到原位置，替换不能绕过限用', async () => {
  const bad = strToU8('bad')
  const archive = file('合集.zip', zipSync({
    '内部资料/重名.docx': bad, '资料目录/重名.docx': bad,
  }))
  const doc = empty()
  const result = await readMaterials(doc, [archive, file('重名.docx')], {})
  const report = finishImport(null, doc, [result])
  const [one, two, three] = report.notices
  assert.deepEqual(report.notices.map(n => display(report, n).label), [
    '重名.docx，文件 1 · 问题 1', '重名.docx，文件 1 · 问题 2', '重名.docx，文件 2 · 问题 3',
  ])
  assert.ok(report.notices.every(n => n.text === one.text && !/目录|内部|[/\\]/u.test(n.text)))
  assert.notEqual(one.retry, two.retry)
  assert.notEqual(two.retry, three.retry)
  assert.ok(one.link.limited && !two.link?.limited)
  const fixed = await readMaterials(doc, [file('重名.docx', paragraph)], { link: one.link })
  const after = finishImport(report, doc, [fixed], one)
  assert.deepEqual(after.notices, [two, three])
  assert.equal(after.after.sections[0].manualOnly, true)
  assert.equal(after.after.sections[0].share, false)
})

test('只展示本地规则的格式和处置建议，解析器、系统和中文异常均不直接展示', async () => {
  const broken = word('<document><MOCK_TAG></document>')
  const denied = file('不可读.docx')
  denied.arrayBuffer = badReader
  const unreadable = file('无返回.txt')
  unreadable.arrayBuffer = async () => { throw null }
  const inputs = [file('正文.docx', broken), file('投影.PPTX'), file('数据.xlsx'),
    file('布局.pdf'), denied, unreadable, file('照片.png'), file('内容.txt', '可用文字')]
  const report = await readMaterials(empty(), inputs, { pdf: badReader, readImage: badReader })
  assert.deepEqual(report.doc.sections.map(s => s.text), ['可用文字'])
  const expected = [/DOCX/u, /PPTX/u, /XLSX/u, /PDF/u, /有权读取/u, /有权读取/u, /图片/u]
  assert.equal(report.notices.length, expected.length)
  for (const [i, item] of report.notices.entries()) {
    assert.match(item.text, expected[i])
    assert.match(item.text, /重新选择/u)
    assert.doesNotMatch(item.text, hidden)
    assert.equal(item.retry.name, inputs[i].name)
  }
  assert.throws(() => indexOffice(broken, 'docx'), e => /DOCX/u.test(e.message) && !hidden.test(e.message))
  const blocked = await indexMaterials([file('声明.docx', word('<!DOCTYPE x><x/>')), file('空.txt', '')])
  assert.match(blocked.warnings[0], /外部声明/u)
  assert.match(blocked.warnings[1], /可用文字/u)
})

test('正文首句不作为失败提示或按钮名，PDF 页码和原章节的补图权限仍可用', async () => {
  const title = 'MOCKBODY 不应复制到按钮'
  const pdf = async () => ({
    sections: [{ id: 'p1', page: 1, title, text: title, share: false, images: [{ title, render: badReader }] }],
    warnings: [diagnostic, '第 1 页文字层读取失败。'],
  })
  const doc = empty()
  const result = await readMaterials(doc, [file('预览.pdf')], { pdf })
  const report = finishImport(null, doc, [result])
  const failed = report.notices.find(n => n.link)
  assert.equal(failed.retry, undefined)
  assert.match(display(report, failed).label, /第 1 页.*问题/u)
  assert.doesNotMatch(JSON.stringify(report.notices.map(n => [n.text, display(report, n)])), hidden)
  const wrong = await readMaterials(report.after, [file('误选.docx')], { link: failed.link })
  const retained = finishImport(report, report.after, [wrong], failed)
  assert.equal(retained.after, report.after)
  const sameSlot = retained.notices[report.notices.indexOf(failed)]
  assert.equal(sameSlot.serial, failed.serial)
  assert.match(sameSlot.detail, /原章节/u)
  assert.equal(sameSlot.link, failed.link)
  const corrected = await readMaterials(report.after, [file('原图.png')], {
    link: failed.link, readImage: async () => 'data:image/png;base64,YWJj',
  })
  assert.equal(corrected.doc.cards[0].sectionId, 'p1')
  assert.equal(corrected.doc.cards[0].title, title)
  assert.equal(corrected.doc.cards[0].visibility, 'private')
  const edited = { ...report.after, sections: [{ ...report.after.sections[0], text: '另一次修改' }] }
  assert.ok(currentNotices(report, edited).every(n => !n.link))
})

test('识别到敏感文件名或方向控制符时保护显示，仍能按原文件重试', async () => {
  const doc = empty()
  const files = ['资料目录/说明.docx', 'mock@invalid.test.docx', '模拟\u202e文本.docx'].map(n => file(n))
  const report = finishImport(null, doc, [await readMaterials(doc, files, {})])
  for (const [i, n] of report.notices.entries()) {
    assert.doesNotMatch(JSON.stringify([report.files[i].name, n.text, display(report, n)]), hidden)
    assert.equal(n.retry, files[i])
  }
  assert.equal(report.notices[0].label, '说明.docx')
})

test('取消保留 AbortError，其他整批异常和错误的补图选择只提示安全下一步', async () => {
  const doc = empty(), files = [file('文档.txt', '正文')]
  const signal = AbortSignal.abort()
  await assert.rejects(readMaterials(doc, files, { signal }), { name: 'AbortError' })
  const progress = () => { throw { get message() { throw Error(diagnostic) } } }
  await assert.rejects(readMaterials(doc, files, { progress }), /分批添加/u)
  const result = await readMaterials(doc, files, { progress, link: { sectionId: 'missing' } })
  assert.equal(result.doc, doc)
  assert.match(result.notices[0].text, /分批添加/u)
  assert.doesNotMatch(result.notices[0].text, hidden)
})

test('文档配图缺失、解码失败或未能核查时，不把正文首句抄到提示，保留明确的安全图注', async () => {
  const title = 'MOCKBODY 正文首句'
  const docx = attached => file('讲稿.docx', zipSync({
    'word/document.xml': strToU8('<document xmlns:r="urn:r"><p><t>' + title + '</t><blip r:embed="a"/></p></document>'),
    'word/_rels/document.xml.rels': strToU8('<Relationships><Relationship Id="a" Target="media/a.png"/></Relationships>'),
    ...(attached ? { 'word/media/a.png': strToU8('picture') } : {}),
  }))
  const doc = empty()
  for (const [attached, readImage] of [[false, badReader], [true, badReader], [true, async () => 'data:image/png;base64,YWJj']]) {
    const result = await readMaterials(doc, [docx(attached)], { readImage, recognize: badReader })
    const report = finishImport(null, doc, [result])
    assert.equal(report.after.sections[0].text, title)
    assert.ok(report.notices.length)
    for (const n of report.notices) assert.doesNotMatch(JSON.stringify([n.text, display(report, n)]), hidden)
  }
  const result = await readMaterials(doc, [file('提纲.md', '# 概述\n![大厅平面图](absent.png)')], {})
  const report = finishImport(null, doc, [result])
  assert.equal(display(report, report.notices[0]).label, '大厅平面图，问题 1')
})
