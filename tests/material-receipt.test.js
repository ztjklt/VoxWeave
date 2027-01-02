import test from 'node:test'
import assert from 'node:assert/strict'
import { strToU8, zipSync } from 'fflate'
import { preparePresentation } from '../src/presentationMaterials.js'
import { safePresentation } from '../src/presentation.js'
import { manualCard } from '../src/presentationGrant.js'
import { currentNotices } from '../src/materialIssues.js'
import { fileOutcome, finishImport, readMaterials, undoReceipt } from '../src/materialReceipt.js'

const empty = () => preparePresentation({})
const file = (name, data) => new File([data], name)
const png = value => new File([value], '同名.png', { type: 'image/png' })
const readImage = async f => {
  const data = await f.text()
  if (data.startsWith('broken')) throw Error('不能解码')
  return 'data:image/png;base64,' + btoa(data)
}
const read = (doc, files, options) => readMaterials(doc, files, { readImage, ...options })

test('文件按实际输入计数。分章、另选配图、包内配图、同名文件及重复项各有去向', async () => {
  const zip = file('两章.zip', zipSync({
    '页/正文.md': strToU8('# 第一节\n![内部图注](pic.png)\n# 第二节\n正文'),
    '页/pic.png': strToU8('inside'),
    '页/坏件.bin': strToU8('unused'),
  }))
  const result = await read(empty(), [
    file('同名.md', '# 海岸\n![平面图](同名.png)'), png('loose'), zip,
    file('同名.md', '# 山川\n有另一段文字。'), file('同名.md', '# 山川\n有另一段文字。'),
  ])
  assert.deepEqual(result.files.map(fileOutcome), ['1 节', '1 张图', '2 节 · 1 张图', '1 节', '1 项已存在'])
  assert.equal(result.notices.filter(n => n.label).length, 1)
  assert.equal(result.doc.cards[0].sectionId, result.doc.sections[0].id)
  assert.equal(result.doc.cards[1].sectionId, result.doc.sections[1].id)
  assert.ok(result.doc.cards.every(c => c.visibility === 'private' && !c.quickGranted))
  assert.ok(result.doc.sections.every(s => !s.share))
  assert.doesNotMatch(JSON.stringify(safePresentation(result.doc)), /同名\.md|两章\.zip|坏件|receipt|serial|retry/u)
})

test('两条完全相同的失败说明仍按原文件重试，失败和重复都不吞掉撤销，补成后可原位恢复', async () => {
  const raw = empty(), first = png('broken-a'), second = png('broken-b'), ok = png('ok')
  const mixed = await read(raw, [ok, first, second])
  let report = finishImport(null, raw, [mixed])
  const [left, right] = report.notices
  assert.equal(left.text, right.text)
  assert.notEqual(left.serial, right.serial)
  for (const again of [first, ok]) {
    const attempt = await read(report.after, [again])
    report = finishImport(report, report.after, [attempt], report.notices[0])
    assert.deepEqual(report.notices.map(n => n.retry), [first, second])
    assert.equal(report.notices[1], right)
    assert.equal(report.after.cards.length, 1)
    assert.equal(undoReceipt(report, report.after).after, raw)
  }
  const fixed = await read(report.after, [png('new')])
  const final = finishImport(report, report.after, [fixed], report.notices[0])
  assert.deepEqual(final.notices, [right])
  assert.equal(final.after.cards.length, 2)
  assert.deepEqual(final.files.map(fileOutcome), ['1 张图', '1 张图 · 已补入', '未导入'])
  assert.equal(final.files[2].slot, right.slot)
  const restored = undoReceipt(final, final.after)
  assert.equal(restored.after, mixed.doc)
  assert.deepEqual(restored.notices.map(n => n.retry), [first, second])
  assert.equal(undoReceipt(restored, { ...mixed.doc }), undefined)
})

test('无效补图和排队的独立追加分别结算，不借后者报成功，不改变原章节或限制', async () => {
  const base = empty()
  const indexed = await read(base, [file('说明.md', '# 路线\n![折线区](请勿外传/遗漏.png)')])
  const initial = finishImport(null, base, [indexed])
  const [missing] = initial.notices
  assert.ok(missing.link.limited)
  const rejected = await read(indexed.doc, [file('另章.txt', '不能当图片')], { link: missing.link })
  const queued = await read(rejected.doc, [file('说明.md', '# 路线\n独立追加')])
  const combined = finishImport(initial, indexed.doc, [rejected, queued], missing)
  assert.deepEqual([rejected.added, queued.added], [false, true])
  assert.equal(combined.after.sections.length, 2)
  assert.equal(combined.after.cards.length, 0)
  const [remaining] = combined.notices
  assert.deepEqual(remaining.link, missing.link)
  const recovered = await read(combined.after, [png('fresh')], { link: remaining.link })
  const [image] = recovered.doc.cards
  assert.equal(image.sectionId, indexed.doc.sections[0].id)
  assert.equal(image.title, '折线区')
  assert.equal(image.reviewReason, 'sensitive')
  assert.equal(image.visibility, 'private')
  const renamed = { ...combined.after, sections: combined.after.sections.map(s => ({ ...s, title: '新章' })) }
  assert.equal(currentNotices(combined, renamed)[0].link, undefined)
})

test('按页只结算勾选项，撤回后保留讲者手选和后到的独立失败项', async () => {
  const before = (await read(empty(), [png('prior')])).doc
  before.cards[0] = manualCard(before.cards[0], 'manual')
  const { preview } = await read(before, [file('对照.md', '# 甲方\n甲。\n# 乙方\n乙。')], { preview: true })
  const chosen = await read(before, [], { batch: preview, selection: [preview.sections[1]] })
  assert.equal(fileOutcome(chosen.files[0]), '1 节 · 1 项未选')
  const draft = '原来的文字。'
  const report = finishImport(null, before, [chosen], null, draft)
  const bad = png('broken-later')
  const late = finishImport(report, chosen.doc, [await read(chosen.doc, [bad])])
  assert.equal(late.history[0].draft, draft)
  const restored = undoReceipt(late, late.after)
  assert.equal(restored.after, before)
  assert.equal(restored.after.cards[0].visibility, 'manual')
  assert.equal(restored.notices[0].retry, bad)
})

test('幻灯片补图只重读失败对象，缺失项继承原章节、图注和各自的限用提示', async () => {
  const pic = (id, title, name = '') =>
    '<pic><nvPicPr><cNvPr descr="' + title + '" name="' + name + '"/></nvPicPr><blip r:embed="' + id + '"/></pic>'
  const deck = file('图稿.pptx', zipSync({
    'ppt/slides/slide1.xml': strToU8('<sld xmlns:r="urn:r"><p><t>分布图</t></p>' +
      pic('p', '重试图', '仅供内部') + pic('q', '正常图') + pic('r', '待补甲') + pic('s', '待补乙') + '</sld>'),
    'ppt/slides/_rels/slide1.xml.rels': strToU8('<Relationships>' +
      '<Relationship Id="p" Target="../media/a.png"/><Relationship Id="q" Target="../media/b.png"/>' +
      '<Relationship Id="r" Target="../media/内部资料.png"/>' +
      '<Relationship Id="s" Target="../media/d.png"/></Relationships>'),
    'ppt/media/a.png': strToU8('a'), 'ppt/media/b.png': strToU8('b'),
  }))
  const opened = []
  const reader = async f => {
    opened.push(await f.text())
    if (opened.length === 1) throw Error('读图中断')
    return readImage(f)
  }
  const base = empty()
  const first = await read(base, [deck], { readImage: reader })
  const initial = finishImport(null, base, [first])
  const [missing, other, broken] = initial.notices
  assert.equal(broken.retry.name, '配图.png')
  const repair = await read(first.doc, [broken.retry], { link: broken.link, readImage: reader })
  const report = finishImport(initial, first.doc, [repair], broken)
  assert.deepEqual(opened, ['a', 'b', 'a'])
  assert.equal(report.files[0].images, 2)
  assert.equal(missing.link.limited, true)
  assert.ok(!other.link.limited)
  const fill = await read(report.after, [png('c')], { link: missing.link })
  const { doc } = await read(fill.doc, [png('d')], { link: other.link })
  assert.deepEqual(doc.cards.map(c => [c.title, c.reviewReason]), [
    ['正常图', undefined], ['重试图', 'sensitive'], ['待补甲', 'sensitive'], ['待补乙', undefined],
  ])
  assert.equal(doc.sections.length, 1)
  assert.ok(doc.cards.every(c => c.sectionId === doc.sections[0].id && c.visibility === 'private'))
  assert.doesNotMatch(JSON.stringify(doc), /内部资料|ppt\/media|配图\.png|\.pptx/u)
})

test('连续追加按实际操作撤销。保留已整理段落、后一项失败原件和带空白的手输原稿', async () => {
  const before = (await read(empty(), [file('同名.txt', '已整理')])).doc
  const draft = '  继续说明  '
  const typed = await read(before, [file('文字.txt', draft.trim())])
  const pasted = await read(typed.doc, [file('同名.txt', '排队追加')])
  const failed = file('同名.txt', '')
  const last = await read(pasted.doc, [failed])
  const report = finishImport(null, before, [typed, pasted, last], undefined, draft)
  assert.equal(report.files.length, 3)
  assert.equal(report.after.sections.length, 3)
  const one = undoReceipt(report, report.after)
  assert.equal(one.after, typed.doc)
  assert.equal(one.history[0].draft, draft)
  const two = undoReceipt(one, one.after)
  assert.equal(two.after, before)
  assert.equal(two.notices[0].retry, failed)
})

test('空幻灯片不留下隐形章节，撤销其他追加也不能恢复因同图限用而收回的一键授权', async () => {
  const base = (await read(empty(), [png('original')])).doc
  base.cards[0] = { ...base.cards[0], visibility: 'auto', quickGranted: true, cueHints: '同名' }
  const deck = file('空白.pptx', zipSync({ 'ppt/slides/slide1.xml': strToU8('<sld><sp/></sld>') }))
  const blank = await read(base, [deck])
  assert.equal(blank.doc, base)
  assert.equal(blank.notices[0].retry, deck)
  const added = await read(base, [file('同名.txt', '新文本。')])
  const restricted = await read(added.doc, [file('内部资料.png', 'original')])
  const report = finishImport(finishImport(null, base, [blank]), base, [added, restricted])
  assert.equal(report.after.cards[0].reviewReason, 'conflict')
  const restored = undoReceipt(report, report.after)
  assert.equal(restored.notices[0].retry, deck)
  assert.equal(restored.after.sections.length, 0)
  const [card] = safePresentation(restored.after).cards
  assert.equal(card.visibility, 'private')
  assert.equal(card.quickGranted, undefined)
  assert.equal(card.cueHints, undefined)
})
