import assert from 'node:assert/strict'
import test from 'node:test'
import { organizeMaterials } from '../src/materialIntake.js'
import { preparePresentation } from '../src/presentationMaterials.js'
import { importNotices, currentNotices } from '../src/materialIssues.js'

const input = (name, data) => new File([data], name)
const src = 'data:image/png;base64,YWJj'
const readImage = async file => {
  if (file.name === 'broken.png') throw Error('无法读图')
  return src
}

test('重选原图时误选空文件不会用无关联的失败项替换原来的单项入口', async () => {
  const issues = []
  const result = await organizeMaterials(preparePresentation({}), [
    input('材料.md', '# 棱线\n![折痕位置](broken.png)'), input('broken.png', 'bad'), input('说明.txt', '另一章'),
  ], { readImage, onIssue: item => issues.push(item) })
  const { doc, warnings } = result
  const report = { after: doc, notices: importNotices(warnings, issues) }
  const [notice] = currentNotices(report, doc)
  const { link } = notice
  assert.equal(link.sectionId, doc.sections[0].id)
  for (const f of [input('空文件.txt', ''), input('其他.bin', 'refused'), input('普通.txt', '不是图片')])
    await assert.rejects(organizeMaterials(doc, [f], { readImage, link }))
  const fixed = await organizeMaterials(doc, [input('新名字.png', 'new')], { readImage, link })
  assert.deepEqual(fixed.doc.sections, doc.sections)
  assert.equal(fixed.doc.cards.length, 1)
  assert.equal(fixed.doc.cards[0].title, '折痕位置')
  assert.equal(fixed.doc.cards[0].sectionId, doc.sections[0].id)
  assert.equal(fixed.doc.cards[0].visibility, 'private')
  const changed = { ...doc, sections: doc.sections.map(s => ({ ...s, title: '另一章' })) }
  const [stale] = currentNotices(report, changed)
  assert.equal(stale.link, undefined)
  assert.equal(stale.retry, undefined)
})

test('重选为其他章节已有的同一原图应留在原恢复入口，不复制也不重挂', async () => {
  const base = preparePresentation({ outline: '版式检查。\n# 拼图\n对照样张。' })
  base.cards = [{ id: 'first', sectionId: base.sections[0].id, visibility: 'manual', title: '版式图', src, keywords: '' }]
  const saved = structuredClone(base)
  const link = { sectionId: base.sections[1].id, title: '拼图示意' }
  const issues = []
  const result = await organizeMaterials(base, [input('同一幅.png', 'old')], {
    readImage, link, onIssue: item => issues.push(item),
  })
  const [notice] = importNotices(result.warnings, issues)
  assert.match(notice.text, /重复图片/u)
  assert.deepEqual(notice.link, link)
  assert.equal(result.doc, base)
  assert.deepEqual(base, saved)
})

test('手动选页确认后保留坏件的单项重试，只为已选章保留原图入口', async () => {
  const base = preparePresentation({})
  const failed = input('坏件.txt', '')
  const first = await organizeMaterials(base, [
    failed, input('对照.md', '# 上半页\n![同名图注](absent.png)\n# 下半页\n![同名图注](other.png)'),
  ], { preview: true })
  const batch = first.preview
  const issues = []
  const done = await organizeMaterials(base, [], {
    batch, selection: [batch.sections[1]], onIssue: item => issues.push(item),
  })
  const [bad, skipped, selected] = importNotices(done.warnings, issues)
  assert.equal(bad.retry, failed)
  assert.equal(skipped.link, undefined)
  assert.equal(skipped.label, undefined)
  assert.equal(selected.link.sectionId, done.doc.sections[0].id)
  assert.equal(selected.label, '同名图注')
  assert.equal(done.doc.sections[0].title, '下半页')
  assert.equal(JSON.stringify(done.doc).includes('坏件.txt'), false)
  assert.equal('issues' in done.doc, false)
})

test('按页读取没有可选章节也保留失败原件，且不丢先前内容', async () => {
  const base = preparePresentation({ outline: '背景' })
  const inputFile = input('空件.txt', '')
  const issues = []
  const done = await organizeMaterials(base, [inputFile], { preview: true, onIssue: item => issues.push(item) })
  assert.equal(done.doc, base)
  assert.equal(importNotices(done.warnings, issues)[0].retry, inputFile)
})
