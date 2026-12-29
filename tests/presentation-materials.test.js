import test from 'node:test'
import assert from 'node:assert/strict'
import { PDFDocument, createCanvas } from '@napi-rs/canvas'
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { zipSync, strToU8 } from 'fflate'
import { indexPdfPages } from '../src/presentationPdfPages.js'
import { indexMaterials, appendMaterials, indexOffice } from '../src/presentationImport.js'
import {
  preparePresentation,
  presentationHints,
  presentationHintList,
  presentationSummary,
  matchingSections,
} from '../src/presentationMaterials.js'
import { presentationCue, safePresentation } from '../src/presentation.js'
import { termBudget } from '../src/terms.js'
import { deskData } from '../src/sessions.js'

const png = createCanvas(20, 20).toBuffer('image/png')
const read = async (file) =>
  'data:' + file.type + ';base64,' + Buffer.from(await file.arrayBuffer()).toString('base64')
const input = (name, text) => new File([text], name)
const office = (entries) =>
  zipSync(
    Object.fromEntries(
      Object.entries(entries).map(([name, s]) => [name, typeof s === 'string' ? strToU8(s) : s]),
    ),
  )
const relationships = (rows) =>
  '<Relationships xmlns="urn:rels">' +
  rows
    .map(
      ([id, target, mode]) =>
        '<Relationship Id="' + id + '" Target="' + target + '" TargetMode="' + (mode || 'Internal') + '"/>',
    )
    .join('') +
  '</Relationships>'
const names = 'xmlns:p="urn:p" xmlns:a="urn:a" xmlns:r="urn:r" xmlns:w="urn:w"'

test('local prep keeps a multiword product, distinguishes sections, and persists only affirmative permissions', () => {
  const doc = preparePresentation({
    outline: '第一，介绍 Bright River Studio 在海岛的应用。\n第二，气象观测。我们也记录降雨和台风。',
  })
  assert.equal(doc.sections.length, 2)
  assert.ok(presentationSummary(doc).includes('Bright River Studio'))
  assert.equal(presentationHints(doc), '')
  const name = doc.terms.find((t) => t.name === 'Bright River Studio')
  assert.ok(name)
  name.selected = true
  name.reading = '布莱特'
  name.aliases = '明河工作室'
  assert.equal(presentationHints(doc, '海洋,风向'), '海洋,风向,Bright River Studio,布莱特')
  assert.deepEqual(matchingSections(doc, '明河工作室'), [])
  assert.equal(matchingSections(doc, '明河工作室', false)[0], doc.sections[0])
  doc.sections[0].share = true
  assert.equal(matchingSections(doc, '明河工作室')[0], doc.sections[0])
  assert.deepEqual(matchingSections(doc, '今晚有什么好吃的'), [])
  const copy = deskData({ presentation: doc }).presentation
  assert.deepEqual(copy, doc)
  copy.sections[0].private = true
  assert.equal(safePresentation(copy).sections[0].share, false)
  assert.deepEqual(matchingSections(copy, '明河工作室'), [])
  const budget = termBudget(presentationHints(doc))
  assert.ok(budget.excluded.some((x) => x.term === 'Bright River Studio' && x.reason.includes('15')))
  assert.deepEqual(budget.hotwords, ['布莱特'])
})

test('preview reports complete-word truncation, and keeps manual terms before confirmed candidates', () => {
  const terms = Array.from({ length: 80 }, (_, i) => ({ name: 'Station ' + i, selected: true, reading: '' }))
  const list = presentationHintList({ terms }, '先手词')
  assert.ok(list.hints.length <= 600 && list.exceeded.length > 0)
  assert.deepEqual([...list.hints.split(','), ...list.exceeded], ['先手词', ...terms.map((t) => t.name)])
  const report = termBudget(list.hints)
  assert.ok(report.terms.length <= 24 && report.terms.join('').length <= 160 && report.excluded.length)
})

test('batch import appends TXT, resolves only explicitly selected Markdown raster files, and never opens a URL', async () => {
  const photo = new File([png], 'test.png', { type: 'image/png' })
  const index = await indexMaterials([
    input('a.txt', '第一项。'),
    input(
      'b.md',
      '# 布展\n![舞台实景](./img/test.png)\n![远程素材](https://example.invalid/test.png)\n![缺图](none.jpg)',
    ),
    photo,
  ])
  assert.equal(index.warnings.length, 2)
  assert.equal(index.sections.length, 2)
  const { doc, warnings } = await appendMaterials({ outline: '开场', cards: [] }, index.sections, read)
  assert.deepEqual(warnings, [])
  assert.equal(doc.cards.length, 1)
  assert.equal(doc.cards[0].sectionId, doc.sections[2].id)
  assert.equal(doc.cards[0].title, '舞台实景')
  assert.equal(doc.cards[0].visibility, 'private')
  assert.ok(!JSON.stringify(doc).includes('example.invalid'))
  assert.deepEqual(safePresentation(doc), doc)
  const extra = await appendMaterials(doc, (await indexMaterials([photo])).sections, read)
  assert.ok(extra.warnings.some((x) => x.includes('重复')))
  assert.equal(extra.doc.cards.length, 1)
})

test('PPTX follows the slide order and media relationships. Hidden slides and presenter notes stay private', async () => {
  const data = office({
    'ppt/presentation.xml':
      '<p:presentation ' +
      names +
      '><p:sldId id="200" r:id="r2"/><p:sldId id="201" r:id="r1"/></p:presentation>',
    'ppt/_rels/presentation.xml.rels': relationships([
      ['r1', 'slides/slide1.xml'],
      ['r2', 'slides/slide2.xml'],
    ]),
    'ppt/slides/slide1.xml': '<p:sld ' + names + ' show="0"><a:p><a:t>Hidden Code</a:t></a:p></p:sld>',
    'ppt/slides/slide2.xml':
      '<p:sld ' +
      names +
      '><a:p><a:t>公开说明</a:t></a:p><p:pic><p:cNvPr descr="商品样图"/><a:blip r:embed="r3"/></p:pic><p:pic><a:blip r:link="r5"/></p:pic></p:sld>',
    'ppt/slides/_rels/slide2.xml.rels': relationships([
      ['r3', '../media/image1.png'],
      ['r4', '../notesSlides/notesSlide2.xml'],
      ['r5', 'https://example.invalid/test.png', 'External'],
    ]),
    'ppt/media/image1.png': png,
    'ppt/notesSlides/notesSlide2.xml':
      '<p:notes ' + names + '><p:sp><a:p><a:t>Private Token</a:t></a:p></p:sp></p:notes>',
    'ppt/vbaProject.bin': strToU8('ignored'),
  })
  const index = await indexMaterials([input('deck.pptx', data)])
  assert.equal(index.warnings.length, 1)
  assert.deepEqual(
    index.sections.map((s) => [s.page, s.text, !!s.private]),
    [
      [1, '公开说明', false],
      [1, 'Private Token', true],
      [2, 'Hidden Code', true],
    ],
  )
  const { doc } = await appendMaterials({ outline: '', cards: [] }, index.sections, read)
  assert.equal(doc.cards[0].title, '商品样图')
  assert.equal(doc.cards[0].sectionId, doc.sections[0].id)
  assert.ok(!JSON.stringify(doc.terms).includes('Private'))
  assert.ok(!JSON.stringify(doc.terms).includes('Hidden'))
  assert.equal(presentationSummary(doc), '公开说明')
  assert.deepEqual(safePresentation(doc), doc)
})

test('DOCX associates each image with a heading and rejects entity declarations', async () => {
  const heading = (value) => '<w:p><w:pStyle w:val="Heading1"/><w:t>' + value + '</w:t></w:p>'
  const data = office({
    'word/document.xml':
      '<w:document ' +
      names +
      '>' +
      heading('海岸生态') +
      '<w:p><w:t>海边植被</w:t><a:blip r:embed="r1"/></w:p>' +
      heading('城市湿地') +
      '</w:document>',
    'word/_rels/document.xml.rels': relationships([['r1', 'media/asset.png']]),
    'word/media/asset.png': png,
  })
  const index = await indexMaterials([input('稿件.docx', data)])
  assert.deepEqual(
    index.sections.map((s) => s.title),
    ['海岸生态', '城市湿地'],
  )
  const { doc } = await appendMaterials({ outline: '', cards: [] }, index.sections, read)
  assert.equal(doc.cards[0].sectionId, doc.sections[0].id)
  assert.equal(doc.sections[0].text, '海岸生态\n海边植被')
  assert.throws(
    () => indexOffice(office({ 'word/document.xml': '<!DOCTYPE doc><body/>' }), 'docx'),
    /外部声明/u,
  )
})

test('PDF text and image-only pages are indexed first, then only the requested page is rasterized', async () => {
  const original = new PDFDocument()
  const a = original.beginPage(500, 270)
  a.font = '36px sans-serif'
  a.fillText('Alpha Landing', 45, 80)
  original.endPage()
  const b = original.beginPage(450, 270)
  b.fillRect(0, 0, 130, 80)
  original.endPage()
  const task = getDocument({ data: new Uint8Array(original.close()), useWasm: false, isEvalSupported: false })
  try {
    const pdf = await task.promise
    let rendered = 0
    const data = await indexPdfPages(pdf, (w, h) => {
      rendered++
      return pdf.canvasFactory.create(w, h).canvas
    })
    assert.equal(rendered, 0)
    assert.equal(data.sections.length, 2)
    assert.equal(data.sections[0].text, 'Alpha Landing')
    assert.ok(data.warnings.some((x) => x.includes('第 2 页')))
    const { doc } = await appendMaterials({ outline: '', cards: [] }, [data.sections[1]], read)
    assert.equal(rendered, 1)
    assert.match(doc.cards[0].src, /^data:image\/jpeg;base64,/u)
    assert.equal(doc.cards[0].visibility, 'private')
    assert.equal(doc.sections[0].page, 2)
    assert.deepEqual(safePresentation(doc), doc)
  } finally {
    await task.destroy()
  }
})

test('no silent notes overflow, orphan network images, or unknown visibility permissions', async () => {
  const base = preparePresentation({ outline: '字'.repeat(19999) })
  const { doc, warnings } = await appendMaterials(
    base,
    (await indexMaterials([input('大纲.txt', '下一项')])).sections,
    read,
  )
  assert.equal(doc.outline, base.outline)
  assert.ok(warnings.some((x) => x.includes('20,000')))
  const card = {
    id: 'one',
    title: '城市全景',
    keywords: '近景全图',
    src: await read(new Blob([png], { type: 'image/png' })),
  }
  assert.equal(safePresentation({ ...doc, cards: [{ ...card, visibility: 'unknown' }] }), undefined)
  for (const visibility of ['private', 'manual'])
    assert.equal(presentationCue('现在看城市全景', [{ ...card, visibility }]), null)
  assert.equal(presentationCue('大家有疑问吗？先别放另一张。现在看城市全景。', [card]), card)
  for (const x of ['比如说“现在看城市全景”。', '城市全景，稍后再看。', '现在看城市全景。先别放。'])
    assert.equal(presentationCue(x, [card]), null, x)
})

test('章节采用讲者给原图的明确归属，否定、问句、重复别名和撤销授权均不另猜', () => {
  const a = { id: 'a', title: '展区甲', text: '门口是彩色玻璃。', share: true }
  const b = { id: 'b', title: '展区乙', text: '记录展品展示细节。', share: true }
  const cards = [
    { title: '晴川楼', keywords: '天窗采光，东侧入口', sectionId: a.id, visibility: 'auto' },
    { title: '晴川楼北窗', keywords: '东侧入口', sectionId: b.id, visibility: 'auto' },
  ]
  const doc = preparePresentation({ sections: [a, b], cards })
  const preview = (text) => matchingSections(doc, text, false, presentationCue(text, cards))
  assert.deepEqual(preview('请展示晴川楼。'), [a])
  assert.deepEqual(preview('请看晴川楼北窗。'), [b])
  assert.deepEqual(preview('现在看天窗采光，前面说错的朝向已经删掉了。'), [a])
  for (const text of [
    '需要展示晴川楼吗？',
    '先别看晴川楼。',
    '稍后再看晴川楼。',
    '有人说“请看晴川楼”。',
    '请看东侧入口。',
    '请看晴川楼和晴川楼北窗。',
    '我们展示一下。',
  ]) assert.deepEqual(preview(text), [], text)
  assert.deepEqual(matchingSections(doc, '请看天窗采光。'), [a])
  a.share = false
  assert.deepEqual(matchingSections(doc, '请展示天窗采光。'), [])
  assert.deepEqual(preview('请看天窗采光。'), [a])
  a.private = true
  assert.deepEqual(preview('请看天窗采光。'), [])
})

test('已关联的资料按完整章节名、唯一专名和已选别名匹配，不把重复出现的名称归给首章', () => {
  const sections = [
    { id: 'a', title: '北岸响纹', text: '标本为 Polar Iris。', share: true },
    { id: 'b', title: '南岸响纹', text: '另一处标本。', share: true },
  ]
  const doc = preparePresentation({ sections, cards: [{ title: '北坡照片', sectionId: 'a', keywords: '' }] })
  assert.deepEqual(matchingSections(doc, '给大家介绍南岸响纹。'), [sections[1]])
  assert.deepEqual(matchingSections(doc, '这份标本是 Polar Iris。'), [sections[0]])
  const term = doc.terms.find((t) => t.name === 'Polar Iris')
  term.selected = true
  term.aliases = '极地鸢尾'
  assert.deepEqual(matchingSections(doc, '这是极地鸢尾。'), [sections[0]])
  sections[1].text += '这里也有 Polar Iris。'
  assert.deepEqual(matchingSections(doc, '这里也有 Polar Iris。'), [])
})
