// Additional pure projection contracts. No playback, clocks, windows or services.
import { test } from 'node:test'
import assert from 'node:assert/strict'

const here = new URL('.', import.meta.url)
const src = new URL('../src/', here)
const { placePosters, safePresentation } = await import(new URL('presentation.js', src))
const { manualCard, keepPrivateCopy } = await import(new URL('presentationGrant.js', src))
const { readingScope } = await import(new URL('posterReading.js', src))
const { publicationRights, revoked } = await import(new URL('engine/publication.js', src))

const marker = s => 'data:image/png;base64,' + Buffer.from(s).toString('base64')
const page = (id, title) => ({ id, title, src: marker(id), keywords: '', visibility: 'auto' })
const a = page('p1', '轮廓投影图')
const b = page('p2', '材质分层图')
const show = p => '请看' + p.title + '。'
const line = (text, i) => ({ text, sourceId: 's' + i, order: i, revision: 1, speaker: 1,
  beginMs: i * 1200, endMs: i * 1200 + 950 })

// A caller can offer an item already bound to a note or an original with no
// existing note. Only the current evidence map may authorize an old caption.
function project(cards, input, { attached = false, current } = {}) {
  const rows = input.map((x, i) => typeof x === 'string' ? line(x, i) : x)
  const live = current ?? rows
  const notes = attached ? rows.map((r, i) => ({ id: 'note-' + i, text: '要点' + i })) : []
  const graph = { engineVersion: 2, weights: {}, branches: attached ? [{ groups: [{ items: notes }] }] : [] }
  placePosters(graph, cards, rows, node => rows[notes.indexOf(node)], {
    narrated: true, safe: () => true, key: id => id,
    posterRows: new Set(live),
    evidence: new Map(live.map(r => [r.sourceId, r])),
    publicTime: new Map(live.map(r => [r.sourceId, r.beginMs / 1000])),
  })
  const posters = graph.branches.flatMap(branch => branch.groups.flatMap(g => g.items)).filter(p => p.poster)
  const rights = publicationRights({ id: 'same-room' }, { graph }, live, false)
  return { graph, posters, rights, active: posters.find(p => p.id === graph.activeId) }
}

for (const attached of [false, true]) {
  const mode = attached ? 'bound' : 'standalone'
  test('01d/06b current evidence and explicit retrospective use ' + mode, () => {
    const old = line(show(a), 0)
    const replacement = page(a.id, a.title)
    replacement.src = marker('updated')
    const before = project([a], [old], { attached })
    assert.ok(before.active?.image === a.src)
    const inactive = project([manualCard(replacement, 'private')], [old], { attached })
    assert.equal(inactive.posters.length, 0)
    assert.ok(revoked(before.rights, inactive.rights))
    // An existing, still-public utterance may be matched after fresh approval.
    const confirmed = project([replacement], [old], { attached })
    assert.ok(confirmed.active?.image === replacement.src)
    assert.ok(revoked(before.rights, confirmed.rights))
    const edited = { ...old, revision: 2, text: '这句不含图片名称。' }
    const current = project([replacement], [edited], { attached })
    assert.equal(current.posters.length, 0)
    assert.ok(revoked(confirmed.rights, current.rights))
  })

  for (const [i, change] of [
    { revision: 2, text: '本页只说明顺序。' },
    { revision: 2, withdrawn: true },
    { revision: 2, private: true },
    null,
  ].entries()) test('06b evidence mismatch veto ' + mode + ' ' + (i + 1), () => {
    const old = line(show(a), 0)
    const current = change ? [{ ...old, ...change }] : []
    // Deliberately inconsistent inputs isolate the last projection guard.
    // This does not assert that the upstream caller actually delivers them.
    const out = project([a], [old], { attached, current })
    assert.equal(out.posters.length, 0)
    assert.equal(out.rights.posters.size, 0)
  })
}

const refs = ['它', '这张图', '这幅图', '该图', '它']
const actions = ['请看', '现在看看', '大家注意', '请留意', '再放大']
const sides = [['左上角', 'nw'], ['右下角', 'se'], ['右上角', 'ne'], ['左下角', 'sw']]
const corrections = ['吗？', '还是另一边？', '或者只看全图？', '，对吗？', '，可以吗？']
for (let i = 0; i < 10; i++) {
  const j = i % refs.length
  const [where, focus] = sides[i % 4]
  const phrase = actions[j] + refs[j] + '的' + where
  const first = i < 5 ? a : b, last = first === a ? b : a
  const start = [show(first), show(last)]

  test('06b pronoun refers only to the new page after affirmative correction ' + (i + 1), () => {
    const deny = project([a, b], [...start, '暂不放大它的' + where + '。'])
    assert.ok(deny.posters.length === 2 && deny.posters.every(p => !p.posterFocus))
    const explicit = '现在请看' + last.title + '。'
    const out = project([a, b], [...start, '暂不放大它的' + where + '。', explicit, phrase + '。'])
    assert.equal(out.posters.length, 2)
    assert.ok(out.active?.image === last.src && out.active.posterFocus === focus)
    assert.ok(out.posters.find(p => p.image === first.src)?.posterFocus === undefined)
  })

  test('06b late qualification vetoes only the pronoun zoom ' + (i + 1), () => {
    const same = project([a, b], [...start, phrase + corrections[j]])
    const split = project([a, b], [...start, phrase, corrections[j]])
    const yes = project([a, b], [...start, phrase + '。'])
    assert.ok(yes.active?.image === last.src && yes.active.posterFocus === focus)
    for (const out of [same, split]) {
      assert.equal(out.posters.length, 2)
      assert.ok(out.posters.every(p => !p.posterFocus))
    }
  })
}

// Hold permission to show the whole page separately. A request for a lost
// selection must still not fall back to it, even when it is otherwise usable.
const limited = ['框选区域', '圈选部分', '截出的那一块', '已选中的区域', '截下的部分',
  '框出来的部分', '圈出的那一块', '选取框内的内容', '裁出来的区域', '被选中的那一块']
for (const [i, scope] of limited.entries()) {
  const original = page('o' + i, '折叠构造图' + (i + 1))
  const part = { src: marker('cut-' + i), region: [0.12, 0.24, 0.62, 0.88] }
  const [parent, crop] = keepPrivateCopy([original], 0, part, 'part-' + i)
  const live = manualCard(crop, 'auto')
  const lost = manualCard(live, 'private')
  const exact = '请看' + original.title + '的选区。'

  test('06c loss of selected pixels and independent full approval ' + (i + 1), () => {
    const before = project([parent, live], [exact])
    assert.ok(before.active?.posterPartial && before.active.image === part.src)
    const off = project([parent, lost], [exact, exact])
    assert.equal(off.posters.length, 0)
    assert.ok(revoked(before.rights, off.rights))
    const fresh = project([manualCard(parent, 'auto'), lost], [show(original)])
    assert.ok(fresh.active?.image === original.src && !fresh.active.posterPartial)
    assert.ok(revoked(before.rights, fresh.rights))
    const manual = [0.1, 0.15, 0.55, 0.6]
    const held = readingScope(null, before.active, manual)
    const stale = readingScope(held, fresh.active, manual)
    assert.ok(stale.blocked)
    const reset = readingScope(stale, fresh.active, null)
    assert.ok(!readingScope(reset, fresh.active, manual).blocked)
    const bad = { ...live, region: [0.1, 0.2, 1.01, 0.6] }
    assert.equal(safePresentation({ version: 2, terms: [], sections: [], outline: '', cards: [parent, bad] }), undefined)
  })

  test('06c no full-page substitution after selection disappears ' + (i + 1), () => {
    const full = manualCard(parent, 'auto')
    const deck = i % 2 ? [full, lost] : [full]
    const head = '请只展示' + full.title + '的'
    assert.ok(project(deck, [show(full)]).active?.image === full.src)
    const whole = project(deck, [head + scope + '。'])
    const split = project(deck, [head, scope + '。'])
    assert.deepEqual([whole.posters.length, split.posters.length], [0, 0])
  })
}
