import assert from 'node:assert/strict'
import test from 'node:test'
import { zipSync, strToU8 } from 'fflate'
import { preparePresentation, presentationHints } from '../src/presentationMaterials.js'
import { safePresentation } from '../src/presentation.js'
import { receivedFiles, textMaterial, organizeMaterials, removeSection } from '../src/materialIntake.js'

const empty = () => preparePresentation({})
const image = () => new File(['image'], '清晨.png', { type: 'image/png' })
const readImage = async () => 'data:image/png;base64,YWJj'
const packet = (...sections) => ({ sections, warnings: [], dispose() {} })
const entry = (id, privateNote = false) => ({
  id,
  title: id,
  text: '原文' + id,
  share: false,
  private: privateNote,
  images: [],
})

test('single pasted line needs no selection and never grants cloud or projection rights', async () => {
  const steps = []
  const base = empty()
  const { doc, warnings } = await organizeMaterials(base, [textMaterial('  海边有一座灯塔。  ')], {
    progress: (p) => steps.push(p.percent),
  })
  assert.equal(doc.outline, '海边有一座灯塔。')
  assert.equal(doc.sections.length, 1)
  assert.deepEqual(warnings, [])
  assert.equal(doc.sections[0].share, false)
  assert.equal(presentationHints(doc), '')
  assert.deepEqual(base, empty())
  assert.equal(steps.at(-1), 100)
  assert.deepEqual(
    steps,
    [...steps].sort((a, b) => a - b),
  )
  assert.deepEqual(safePresentation(doc), doc)
})

test('clipboard files win over fallback items and in-memory screenshots stay local', async () => {
  const file = image()
  const items = [{ kind: 'file', getAsFile: () => file }, { kind: 'string' }]
  assert.deepEqual(receivedFiles({ files: [], items }), [file])
  assert.deepEqual(receivedFiles({ files: [file], items }), [file])
  const { doc } = await organizeMaterials(empty(), [file], {
    readImage,
    recognize: async () => ({ text: '早班列车', confidence: 90 }),
  })
  assert.equal(doc.cards[0].visibility, 'private')
  assert.equal(doc.sections[0].ocrConfidence, 90)
  assert.equal(doc.cards[0].sectionId, doc.sections[0].id)
  assert.equal(doc.outline, '早班列车')
  assert.deepEqual(safePresentation(doc), doc)
})

test('mixed archives keep the good file and expose partial failures, without modifying prior work', async () => {
  const file = new File(
    [zipSync({ '资料/讲稿.md': strToU8('# 气象站\n环岛记录。'), '资料/保留.mp4': strToU8('ignored') })],
    '海报.zip',
  )
  const base = preparePresentation({ outline: '引言' })
  base.sections[0].share = true
  const { doc, warnings } = await organizeMaterials(base, [file], { readImage })
  assert.equal(doc.sections.length, 2)
  assert.equal(doc.sections[0].share, true)
  assert.equal(doc.sections[1].share, false)
  assert.equal(base.sections.length, 1)
  assert.match(warnings.join(''), /保留.mp4/)
  const result = await organizeMaterials(doc, [new File(['?'], '其他.7z')], {})
  assert.equal(result.doc, doc)
  assert.ok(result.warnings.length)
})

test('automatic import skips private material and releases renderers, preview permits explicit private selection', async () => {
  let disposed = 0
  const batch = packet(entry('日程'), entry('备注', true))
  batch.dispose = () => {
    disposed++
  }
  const result = await organizeMaterials(empty(), [], { batch })
  assert.equal(disposed, 1)
  assert.equal(result.doc.outline, '原文日程')
  assert.ok(result.warnings.length)
  const preview = await organizeMaterials(empty(), [], { batch, preview: true })
  assert.equal(disposed, 1)
  const chosen = await organizeMaterials(empty(), [], {
    batch: preview.preview,
    selection: [batch.sections[1]],
  })
  assert.equal(disposed, 2)
  assert.equal(chosen.doc.sections[0].private, true)
  assert.equal(chosen.doc.sections[0].share, false)
  assert.equal(chosen.doc.terms.length, 0)
})

test('skipping recognition keeps the image, cancelling the batch keeps the original', async () => {
  const base = preparePresentation({ outline: '原文保留' })
  for (const skip of [true, false]) {
    const control = new AbortController()
    const pending = organizeMaterials(base, [image()], {
      readImage,
      [skip ? 'scanSignal' : 'signal']: control.signal,
      recognize: async () => {
        control.abort()
        return { text: '迟到结果', confidence: 90 }
      },
    })
    if (skip) {
      const result = await pending
      assert.equal(result.doc.cards.length, 1)
      assert.equal(result.doc.outline, base.outline)
    } else await assert.rejects(pending, { name: 'AbortError' })
    assert.equal(base.cards.length, 0)
  }
})

test('low score OCR does not fabricate text and pre-existing transcriptions are not scanned again', async () => {
  const result = await organizeMaterials(empty(), [image()], {
    readImage,
    recognize: async () => ({ text: '猜测', confidence: 32 }),
  })
  assert.equal(result.doc.sections.length, 0)
  assert.equal(result.doc.cards.length, 1)
  let called = false
  const next = await organizeMaterials(result.doc, [textMaterial('蓝色海洋')], {
    recognize: async () => {
      called = true
    },
  })
  assert.equal(called, false)
  assert.equal(next.doc.outline, '蓝色海洋')
})

test('remove an edited chapter without silently deleting its originals or retaining permission', () => {
  const doc = preparePresentation({ outline: '第一章 清晨\n第二章 黄昏' })
  const first = doc.sections[0]
  doc.cards.push({
    id: 'card',
    sectionId: first.id,
    title: '山顶',
    visibility: 'auto',
    src: 'data:image/png;base64,YWJj',
    keywords: '',
  })
  doc.terms.push({
    name: '山巅',
    selected: true,
    kind: '手填',
    custom: true,
    sectionId: first.id,
    aliases: '',
    reading: '',
  })
  const result = removeSection(doc, first)
  assert.equal(result.outline, '第二章 黄昏')
  assert.equal(result.cards[0].visibility, 'private')
  assert.equal(result.cards[0].sectionId, undefined)
  assert.equal(presentationHints(result), '')
  assert.equal(doc.cards[0].visibility, 'auto')
  assert.deepEqual(safePresentation(result), result)
})

test('the local excerpt prefers actual content over duplicated chapter headings', async () => {
  const { presentationSummary } = await import('../src/presentationMaterials.js')
  const doc = preparePresentation({
    outline: '第一章 天气与山路\n在进山以前应先了解天气变化。\n第二章 沿线的野花',
  })
  assert.equal(presentationSummary(doc), '在进山以前应先了解天气变化')
})
