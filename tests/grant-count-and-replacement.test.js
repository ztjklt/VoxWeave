// Static contracts. Real assistive technology requires a separate check.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const here = new URL('.', import.meta.url)
const src = new URL('../src/', here)
const { applyRecommendations, manualCard, manualTerm, reviewProposal, reviewedPlan, toggleProposal } =
  await import(new URL('presentationGrant.js', src))
const { preparePresentation, presentationHints } = await import(new URL('presentationMaterials.js', src))
const { safePresentation, presentationCue } = await import(new URL('presentation.js', src))
const { reopenMaterials } = await import(new URL('presentationScope.js', src))
const { removeSection } = await import(new URL('materialIntake.js', src))

// Test the actual name of the expanding control separately from a descendant's
// text and from the description of the button that commits the grant.
test('01c-1 summary name retains both live counts and the exclusion count', () => {
  const grant = readFileSync(new URL('PresentationGrant.jsx', src), 'utf8')
  const label = grant.match(/<summary\b[^>]*\baria-label=\{([^}]+)\}/u)?.[1] || ''
  for (const key of ['state', 'summary', 'excluded']) assert.ok(label.split(/\W+/u).includes(key), key)
  assert.ok(/const counts\s*=\s*\[[^\]]*terms\.size\s*\+[^\]]*cards\.size\s*\+/u.test(grant))
  assert.ok(/const summary\s*=\s*pending\s*\?\s*counts\s*\|\|/u.test(grant))
  assert.ok(/const excluded\s*=[^\n]*review\.omitted\.size\s*\+/u.test(grant))
  const count = grant.match(/<strong\b[^>]*id=\{id\s*\+\s*['"]-count['"]\}[^>]*>[^<]*<\/strong>/u)?.[0] || ''
  for (const token of ['role="status"', 'aria-live="polite"', 'aria-atomic="true"', '{summary}', '{excluded}'])
    assert.ok(count.includes(token), token)
})

test('01c-2 grant action references the same current/count/scope identifiers', () => {
  const panel = readFileSync(new URL('PresentationPanel.jsx', src), 'utf8')
  const grant = readFileSync(new URL('PresentationGrant.jsx', src), 'utf8')
  assert.ok(/<PresentationGrant\s+id=\{grantId\}/u.test(panel))
  assert.ok(/const plan\s*=\s*reviewedPlan\(review,\s*suggestions\)/u.test(panel))
  const refs = panel.match(/<button[^>]*pd-grant-use[^>]*aria-describedby=\{([^}]+)\}/u)?.[1] || ''
  assert.equal(refs.replace(/\s+/gu, ' ').trim().replaceAll('"', "'"),
    "grantId + '-current ' + grantId + '-count ' + grantId + '-scope'")
  assert.ok(/id=\{grantId\s*\+\s*['"]-current['"]\}/u.test(panel))
  for (const suffix of ['-count', '-scope']) assert.ok(grant.includes("id={id + '" + suffix + "'}"))
})

const marker = id => 'data:image/png;base64,' + Buffer.from(id).toString('base64')
const card = (id, sectionId, title) => ({ id, sectionId, title, keywords: '', visibility: 'private', src: marker(id) })
const word = (name, sectionId) => ({ name, sectionId, kind: '名称', aliases: '', reading: '', selected: false })
const proposal = (terms, cards) => ({ terms: new Set(terms), cards: new Map(cards.map(c => [c, ''])) })

test('01c-3 count inputs track the current intersection, including a stale proposal and zero', () => {
  const terms = [word('平移刻线', 'a')]
  const cards = [card('a', 'a', '叠层结构图'), card('b', 'a', '边缘结构图')]
  const plan = proposal(terms, cards)
  let review = reviewProposal({ terms, cards }, plan)
  function expectCounts(expected, next = plan) {
    const current = reviewedPlan(review, next)
    assert.deepEqual([current.terms.size, current.cards.size, review.omitted.size], expected)
  }
  expectCounts([1, 2, 0])
  review = toggleProposal(review, 'cards', 1)
  expectCounts([1, 1, 1])
  // The first object was replaced. An identically named new object was not reviewed.
  expectCounts([1, 0, 1], proposal(terms, [{ ...cards[0] }, cards[1]]))
  review = toggleProposal(review, 'terms', 0)
  review = toggleProposal(review, 'cards', 0)
  expectCounts([0, 0, 3])
  review = toggleProposal(review, 'cards', 1)
  expectCounts([0, 1, 2])
  review = toggleProposal(review, 'cards', 0)
  review = toggleProposal(review, 'terms', 0)
  expectCounts([1, 2, 0])
})

for (let n = 1; n <= 10; n++) test('01d same name, removed chapter, old selection and fresh approval ' + n, () => {
  const name = '横向分格图' + n
  const shared = '折板间距' + n
  const sections = ['a', 'b'].map(id => ({ id, title: '分层记录' + id, text: '标记「' + shared + '」。', share: false }))
  const old = card('old-' + n, 'a', name)
  const stable = manualCard(card('fixed-' + n, 'b', '纸面方向图'), 'manual')
  const chosen = manualTerm(word('独立手填词', 'b'), true)
  const denied = manualTerm({ ...word(shared, 'a'), aliases: '仅作索引', reading: '旧读法' }, false)
  const doc = preparePresentation({ sections, cards: [old, stable], terms: [chosen, denied] })
  const plan = proposal([], [old])
  const review = reviewProposal(doc, plan)
  const live = applyRecommendations(doc, reviewedPlan(review, plan))
  assert.ok(presentationCue('请看' + name + '。', live.cards)?.src === old.src)
  const deleted = removeSection(live, sections[0])
  assert.ok(deleted.cards[0].excluded && deleted.cards[0].visibility === 'private')
  assert.ok(deleted.terms.some(t => t.name === shared && t.sectionId === 'b' && t.excluded && !t.selected))
  assert.ok(!JSON.stringify(deleted).includes('旧读法') && !JSON.stringify(deleted).includes('仅作索引'))
  // Reusing a name and even an id does not transfer a prior selection.
  const next = { ...card('fresh-' + n, 'b', name), id: n % 2 ? old.id : 'fresh-' + n }
  const replaced = { ...deleted, cards: [next, stable] }
  const late = reviewedPlan(review, proposal([], [next]))
  assert.equal(late.cards.size, 0)
  const saved = safePresentation(applyRecommendations(replaced, late))
  assert.ok(saved)
  const opened = reopenMaterials({ presentation: saved }, { id: 'current' }).desk.presentation
  assert.equal(presentationCue('请看' + name + '。', opened.cards), null)
  assert.equal(presentationHints(opened), chosen.name)
  assert.equal(opened.cards[1].visibility, 'manual')
  const fresh = proposal([], [opened.cards[0]])
  const explicit = applyRecommendations(opened, reviewedPlan(reviewProposal(opened, fresh), fresh))
  assert.ok(presentationCue('请看' + name + '。', explicit.cards)?.src === next.src)
  assert.equal(presentationCue('请看' + name + '。', reopenMaterials({ presentation: explicit }, { id: 'again' }).desk.presentation.cards), null)
})
