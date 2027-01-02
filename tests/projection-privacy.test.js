// 09b supplemental contracts. The byte markers are synthetic, not image files.
// No OCR, archive extraction, filesystem inputs, browser or graphics backend.
import { test } from 'node:test'
import assert from 'node:assert/strict'

const here = new URL('.', import.meta.url)
const src = new URL('../src/', here)
const { preparePresentation } = await import(new URL('presentationMaterials.js', src))
const { applyRecommendations, keepPrivateCopy, manualCard, recheckGrants } =
  await import(new URL('presentationGrant.js', src))
const { recommendedCards } = await import(new URL('recommendedCards.js', src))
const { placePosters } = await import(new URL('presentation.js', src))
const { photoMatches } = await import(new URL('materialArchive.js', src))
const { pixelBox, privateCopy } = await import(new URL('posterPrivacy.js', src))
const { scanReview, sparseSensitive } = await import(new URL('materialPrivacy.js', src))

const prefix = 'data:image/png;base64,'
const encode = bytes => prefix + Buffer.from(bytes).toString('base64')
const local = ['note-only', 'path-only', 'alias-only', 'review-only']
function sheet(i) {
  const section = { id: 'u' + i, title: '曲面展开记录' + i, text: '本节核对图形。', share: false }
  const card = {
    id: 'img' + i, sectionId: section.id, title: '图形剖面表' + i, visibility: 'private', keywords: '',
    src: encode('bitmap-' + i), path: local[1], notes: local[0],
  }
  return { section, card }
}
const doc = (s, c) => preparePresentation({ sections: [s], cards: [c], terms: [] })
const confirm = d => applyRecommendations(d, { terms: new Set(), cards: recommendedCards(d) })

// Inspect every projected item and the serialized graph. Never emit their bytes.
function exposure(cards, spoken, wanted, forbidden = []) {
  const row = { text: '请看' + spoken + '。', order: 0, sourceId: 'public', speaker: 1 }
  const graph = { branches: [], weights: {} }
  placePosters(graph, cards, [row], () => null, {
    key: key => key, safe: () => true, narrated: true, publicTime: new Map([['public', 0]]),
    evidence: new Map([['public', row]]), posterRows: new Set([row]),
  })
  const items = graph.branches.flatMap(b => b.groups.flatMap(g => g.items)).filter(p => p.image)
  assert.equal(items.length, wanted ? 1 : 0)
  if (wanted) assert.ok(items[0].image === wanted)
  const wire = JSON.stringify(graph)
  for (const word of [...local, ...forbidden]) assert.ok(!wire.includes(word))
  assert.ok(!/"(?:region|path|keywords|notes|cueHints|reviewReason|sectionId)":/u.test(wire))
  return items[0]
}
function guard(section, card, reason) {
  const clean = confirm(doc(section, card))
  exposure(clean.cards, card.title, card.src)
  const suspect = doc(section, { ...card, reviewReason: reason })
  assert.equal(recommendedCards(suspect).size, 0)
  exposure(confirm(suspect).cards, card.title, null, [card.src])
}

// Inject the small subset of the bitmap interface used by privateCopy. One
// byte represents one cell. Source rectangles must be inside the *new* grid.
function memoryTarget() {
  const out = {
    getContext() {
      const cells = out.cells = new Uint8Array(out.width * out.height)
      return {
        drawImage(image, ...args) {
          const [x, y, w, h, dx, dy, dw, dh] = args.length === 2
            ? [0, 0, image.width, image.height, ...args, image.width, image.height] : args
          assert.ok(x >= 0 && y >= 0 && x + w <= image.width && y + h <= image.height)
          assert.deepEqual([dx, dy, dw, dh], [0, 0, out.width, out.height])
          assert.ok(w === dw && h === dh)
          for (let row = 0; row < h; row++) {
            const start = (y + row) * image.width + x
            cells.set(image.bytes.subarray(start, start + w), row * w)
          }
        },
        fillRect(x, y, w, h) {
          assert.ok(x >= 0 && y >= 0 && x + w <= out.width && y + h <= out.height)
          for (let row = y; row < y + h; row++) cells.fill(0, row * out.width + x, row * out.width + x + w)
        },
      }
    },
    toDataURL() { return encode(out.cells) },
  }
  return out
}

const signs = ['仅讲者', '仅供本人', '内部资料', '勿投屏', '私密', '禁止外传', '隐私', '保密', '不外传', '不可公开']
for (let i = 0; i < 10; i++) {
  const n = i + 1
  const { section, card } = sheet(n)
  test('09b hidden chapter, late privacy change and explicit approval ' + n, () => {
    const live = confirm(doc(section, card))
    exposure(live.cards, card.title, card.src)
    const hidden = { ...section, private: true }
    const privateDoc = doc(hidden, card)
    assert.equal(recommendedCards(privateDoc).size, 0)
    const revoked = recheckGrants({ ...live, sections: [hidden] })
    exposure(revoked.cards, card.title, null, [card.src])
    const visible = recheckGrants({ ...revoked, sections: [section] })
    exposure(visible.cards, card.title, null, [card.src])
    exposure(confirm(visible).cards, card.title, card.src)
  })
  test('09b privacy warning and matched clean control ' + n, () => {
    const reason = scanReview({ confidence: 96, text: signs[i] + ' · 示意页' })
    assert.equal(reason, 'sensitive')
    assert.equal(scanReview({ confidence: 96, text: '普通示意页' }), '')
    guard(section, card, reason)
  })
  test('09b isolated numeric corner in supplied text ' + n, () => {
    const body = '对照图例'
    const digits = String(i).repeat(7)
    const text = (i % 2 ? [digits, body] : [body, digits]).join('\n\n')
    const paragraphs = [{ text: body, confidence: 96 }]
    assert.ok(sparseSensitive(text, paragraphs))
    assert.equal(sparseSensitive(body, paragraphs), false)
    const reason = scanReview({ confidence: 96, text })
    assert.equal(reason, 'sensitive')
    guard(section, card, reason)
  })
  test('09b approved selection only, inward crop, outward mask, new dimensions ' + n, () => {
    const w = 17 + i, h = 21 + (i * 3) % 11
    const box = [3.25 / w, 2.25 / h, (w - 2.25) / w, (h - 3.25) / h]
    const bytes = new Uint8Array(w * h).fill(211)
    for (let y = 3; y < h - 4; y++) bytes.fill(37, y * w + 4, y * w + w - 3)
    const image = { width: w, height: h, bytes }
    const parent = { ...card, src: encode(bytes) }
    assert.deepEqual(pixelBox(box, w, h), [4, 3, w - 7, h - 7])
    assert.deepEqual(pixelBox(box, w, h, true), [3, 2, w - 5, h - 5])
    const part = privateCopy(image, [box], false, memoryTarget)
    const [locked, child] = keepPrivateCopy([parent], 0, part, 'part-' + n)
    const request = parent.title + '的选区'
    exposure([locked, child], request, null, [parent.src, child.src])
    const publicCrop = { ...manualCard(child, 'auto'), keywords: local[2] }
    const item = exposure([locked, publicCrop], request, part.src, [parent.src])
    assert.ok(item.posterPartial)
    const shown = Buffer.from(item.image.slice(prefix.length), 'base64')
    assert.ok(shown.length === (w - 7) * (h - 7) && shown.every(v => v === 37))
    const cover = privateCopy(image, [box], true, memoryTarget)
    assert.equal(cover.reviewReason, 'masked')
    const masked = Buffer.from(cover.src.slice(prefix.length), 'base64')
    assert.equal(masked.length, w * h)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x
      assert.equal(masked[k], x >= 3 && x < w - 2 && y >= 2 && y < h - 3 ? 0 : bytes[k])
    }
    const tiny = { width: 2, height: 2, bytes: new Uint8Array(4) }
    assert.equal(privateCopy(tiny, [box], false, memoryTarget), undefined)
    const outside = [0, 0, 1 + 1 / w, 1]
    assert.equal(privateCopy(image, [outside], false, memoryTarget), undefined)
    assert.equal(privateCopy(image, [box, outside], true, memoryTarget), undefined)
  })
  test('09b low-confidence supplied recognition result ' + n, () => {
    const result = { text: '图表轮廓', confidence: [0, 1, 9, 17, 32, 50, 65, 72, 78, 79][i] }
    assert.equal(scanReview(result), 'unclear')
    assert.equal(scanReview({ ...result, confidence: 80 }), '')
    guard(section, card, scanReview(result))
    const changed = { ...section, ocrConfidence: result.confidence }
    const prior = confirm(doc(section, card))
    exposure(recheckGrants({ ...prior, sections: [changed] }).cards, card.title, null, [card.src])
  })
  test('09b nested same-name attachments, group and traversal boundary ' + n, () => {
    const folder = 'group' + n
    const item = { group: 'A', path: folder + '/pages/part.md' }
    const target = { group: 'A', path: folder + '/images/p.png', src: card.src }
    const foreign = { ...target, group: 'B', src: encode('outside' + n) }
    const sibling = { ...target, path: 'other/images/p.png', src: encode('sibling' + n) }
    const refs = [foreign, sibling, target]
    const ref = i % 2 ? '../images/p.png' : '..\\images\\p.png'
    const found = photoMatches(item, refs, ref)
    assert.ok(found.length === 1 && found[0] === target)
    assert.equal(photoMatches(item, refs.slice(0, 2), ref).length, 0)
    assert.equal(photoMatches(item, refs, '../../../' + target.path).length, 0)
    const linked = { ...card, path: found[0].path, src: found[0].src, notes: local[0] }
    exposure(confirm(doc(section, linked)).cards, card.title, target.src,
      [foreign.src, sibling.src, target.path, item.path, ref])
  })
}
