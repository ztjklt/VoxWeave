import test from 'node:test'
import assert from 'node:assert/strict'
import {
  applyRecommendations,
  hasQuickGrant,
  keepPrivateCopy,
  manualCard,
  manualTerm,
  reviewProposal,
  reviewedPlan,
  revokedChoice,
} from '../src/presentationGrant.js'
import { presentationHints, preparePresentation } from '../src/presentationMaterials.js'
import { safePresentation } from '../src/presentation.js'
import { appendMaterials, rebuildMaterials } from '../src/presentationImport.js'
import { reopenMaterials } from '../src/presentationScope.js'
import { canvasData } from '../src/sessions.js'
import { contextPayload } from '../src/asrSession.js'
import { buildAsrContext, parseContextFrame } from '../server/asrContext.js'

// One accumulating workspace, not ten copies of the opening state. The byte
// markers exercise provenance, not image quality, cropping accuracy or OCR.
const png = (name) => 'data:image/png;base64,' + Buffer.from(name).toString('base64')
const section = (id) => ({ id, title: '检验记录', text: '复测「标定架' + id + '」。', share: false })
const packets = (doc) =>
  buildAsrContext(
    parseContextFrame('context:' + JSON.stringify(contextPayload(null, presentationHints(doc, '保留词')))),
  ).hotwords
const base = { 保留词: 5, 参考光源: 5 }

test('ten consecutive revisions, same file name, private copy, revoke, undo and reopen', async () => {
  let doc = preparePresentation({
    sections: [section('base')],
    outline: section('base').text,
    terms: [
      manualTerm({ sectionId: 'base', kind: '专名', name: '参考光源', aliases: '', reading: '' }, true),
    ],
    cards: [
      manualCard(
        { title: '图册', sectionId: 'base', keywords: '', src: png('base'), id: 'base-pic' },
        'manual',
      ),
    ],
  })
  const prohibited = new Set()
  for (let n = 1; n <= 10; n++) {
    const id = 'v' + n
    const before = structuredClone(doc)
    const data = png(id)
    const item = { ...section(id), images: [{ title: '标定照片', render: async () => data }] }
    const added = await appendMaterials(doc, [item])
    assert.deepEqual(added.warnings, [])
    assert.deepEqual(doc, before)
    const next = added.doc
    assert.equal(next.sections.length, n + 1)
    assert.equal(next.cards.length, n * 2)
    assert.deepEqual(packets(next), base)
    const card = next.cards.at(-1)
    const term = next.terms.find((t) => t.name === '标定架' + id)
    assert.equal(card.visibility, 'private')
    assert.ok(term)
    const exact = { terms: new Set([term]), cards: new Map([[card, '标定照片']]) }
    const review = reviewProposal(next, exact)
    const live = applyRecommendations(next, reviewedPlan(review, exact))
    assert.equal(live.cards.at(-1).visibility, 'auto')
    assert.deepEqual(packets(live), { ...base, [term.name]: 5 })
    const undo = revokedChoice(live, null, null, false).doc
    assert.deepEqual(undo, next)
    assert.deepEqual(packets(undo), base)
    assert.ok(live.cards.every((c) => !prohibited.has(c.src) || (c.excluded && c.visibility === 'private')))
    const sections = live.sections.map((a) => (a.id === id ? { ...a, text: '修订「横梁' + id + '」。' } : a))
    const changed = rebuildMaterials(live, sections, live.cards, sections.map((s) => s.text).join('\n\n'))
    assert.ok(!hasQuickGrant(changed))
    const stale = reviewedPlan(review, { terms: new Set(changed.terms), cards: new Map() })
    assert.equal(stale.cards.size, 0)
    assert.equal(stale.terms.size, 0)
    assert.deepEqual(packets(changed), base)
    assert.equal(changed.cards.at(-1).visibility, 'private')
    const part = { src: png(id + '-crop'), region: [0.1, 0.1, 0.4, 0.4] }
    const cropped = { ...changed, cards: keepPrivateCopy(changed.cards, changed.cards.length - 1, part) }
    prohibited.add(data)
    prohibited.add(part.src)
    assert.equal(cropped.cards.length, 2 * n + 1)
    const revoked = revokedChoice(cropped, null, null, false).doc
    assert.equal(revoked.cards[0].visibility, 'manual')
    assert.equal(revoked.cards[0].src, png('base'))
    const s = canvasData({
      id: 'same',
      title: '连续操作',
      records: [],
      outline: [],
      desk: { presentation: revoked },
      manualHints: '保留词',
    })
    const opening = reopenMaterials(s.desk, s)
    doc = opening.desk.presentation
    assert.ok(safePresentation(doc))
    assert.deepEqual(packets(doc), base)
    assert.equal(
      doc.cards.filter((c) => c.excluded && c.visibility === 'private' && prohibited.has(c.src)).length,
      2 * n,
    )
    assert.equal(doc.sections.filter((s) => s.share).length, 0)
    assert.equal(live.cards.at(-1).visibility, 'auto')
    assert.deepEqual(next.cards.at(-1), card)
  }
})
