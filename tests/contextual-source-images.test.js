import test from 'node:test'
import assert from 'node:assert/strict'
import { organizeMaterials } from '../src/materialIntake.js'
import { indexPdfPages } from '../src/presentationPdfPages.js'
import { preparePresentation, presentationHints } from '../src/presentationMaterials.js'
import { recommendedCards } from '../src/recommendedCards.js'
import { recommendedTerms } from '../src/recommendedTerms.js'
import { applyRecommendations, manualCard, releaseRecommendations, reviewedPlan, reviewProposal,
  toggleProposal } from '../src/presentationGrant.js'
import { placePosters, safePresentation, withdrawLastPoster } from '../src/presentation.js'
import { reopenMaterials } from '../src/presentationScope.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { publicationRights, revoked } from '../src/engine/publication.js'
import { stageView } from '../src/editorial.js'
import { appendExcerpt, transcriptRows } from '../src/corrections.js'
import { identifyTopics } from '../src/topicFlow.js'
import { planField } from '../src/engine/plan.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'

// In-memory PDF boundary doubles. The source marker identifies the original
// page; no assertions about real PDF decoding, OCR quality or rendered pixels.
const marker = i => 'data:image/jpeg;base64,' + Buffer.from('sheet-' + i).toString('base64')
async function prepare(pages, sensitive = -1) {
  let rendered
  const file = new File(['%PDF-synthetic'], '纸张样本.pdf', { type: 'application/pdf' })
  const { doc } = await organizeMaterials(preparePresentation({}), [file], {
    pdf: () => indexPdfPages({
      numPages: pages.length,
      getPage: async n => ({
        getViewport: () => ({ width: 400, height: 300 }),
        getTextContent: async () => ({ items: pages[n - 1].map(str => ({ str, hasEOL: true })) }),
        render() { rendered = n; return { promise: Promise.resolve() } },
        cleanup() {},
      }),
    }, () => ({ toDataURL: () => marker(rendered) })),
    recognize: async src => src === marker(sensitive) ? { sensitive: true } : { empty: true },
  })
  assert.deepEqual(doc.cards.map(c => c.src), pages.map((_, i) => marker(i + 1)))
  return doc
}
const plan = doc => ({ cards: recommendedCards(doc), terms: recommendedTerms(doc) })
function authorize(doc, omit) {
  let review = reviewProposal(doc, plan(doc))
  if (omit !== undefined) review = toggleProposal(review, 'cards', omit)
  const accepted = reviewedPlan(review, plan(review.doc))
  return safePresentation(applyRecommendations(review.doc, accepted))
}
function screen(cards, lines, prior) {
  const records = lines.map((line, n) => ({
    recorded: true, begin: n * 2, to: '00:0' + (n * 2 + 1),
    ...(typeof line === 'string' ? { text: line } : line),
  }))
  let content = { outline: [], sources: {} }
  for (const [index, row] of records.entries())
    content = appendExcerpt(content.outline, content.sources, row, index)
  const live = { ...content, id: 'sample', title: '工艺讲述', speech: 'whisper', writer: 'excerpt', theme: 'ink',
    autoArt: false, records: transcriptRows(records), outline: identifyTopics(content.outline) }
  const shadow = createShadow(live.id)
  shadow.sync(live.records, [], { restoring: true })
  const projection = projectStage(stageView(live), shadow, { presentationCards: cards }, prior?.projection)
  const { graph } = projection
  const posters = graph.branches.flatMap(b => b.groups.flatMap(g => g.items)).filter(item => item.poster)
  return { projection, posters, images: posters.map(p => p.image), rights: publicationRights(live, projection, shadow.rows, false) }
}

const first = '风穿过藤编的缝隙，竹篮里的豆荚渐渐变干。'
const second = '风穿过藤编的缝隙，竹篮里的豆荚渐渐变软。'
const pair = [['晒场手记', first], ['阴棚对照', second]]
const woven = '木梭来回穿过绷紧的棉线。'
const loom = [['织造作坊', woven]]
const spoken = '木梭来回，嗯，穿过绷紧的棉线。'

test('一键授权后自然复述带停顿的原句，画布选中整页，不用说图名', async () => {
  const doc = await prepare(pair)
  const allowed = authorize(doc)
  assert.deepEqual(screen(doc.cards, [first]).images, [])
  assert.deepEqual(screen(allowed.cards, ['晒场手记。']).images, [marker(1)])
  const view = screen(allowed.cards, [first])
  assert.deepEqual(view.images, [marker(1)])
  assert.deepEqual(screen(allowed.cards, [second]).images, [marker(2)])
  const field = planField(view.projection.graph)
  assert.equal(field.targetId, view.posters[0].id)
  const node = layoutField(stabilizeField(field.graph)).byId.get(field.targetId)
  assert.ok(node.poster && !node.posterPartial)
  assert.doesNotMatch(presentationHints(allowed), /豆荚渐渐/u)
})

test('口述一个停顿词仍保留全部原句，可跨同人相邻定稿；短片段不能先触发', async () => {
  const { cards } = authorize(await prepare(loom))
  assert.deepEqual(screen(cards, [woven]).images, [marker(1)])
  assert.deepEqual(screen(cards, [spoken]).images, [marker(1)])
  const start = '木梭来回，嗯，'
  const lead = screen(cards, [start])
  assert.deepEqual(lead.images, [])
  assert.deepEqual(screen(cards, [start, '穿过绷紧的棉线。'], lead).images, [marker(1)])
})

test('下一句明确纠正并撤下刚才的图，旧画面和发布权限同时失效', async () => {
  const { cards } = authorize(await prepare(loom))
  const before = screen(cards, [woven])
  assert.deepEqual(before.images, [marker(1)])
  const after = screen(cards, [woven, '刚才我说反了，请撤下这张图。'], before)
  assert.deepEqual(after.images, [])
  assert.ok(revoked(before.rights, after.rights))
})

test('相近两页仅共用前半句、末字改口、两页同时出现或表述存疑，都不自动选图', async () => {
  const { cards } = authorize(await prepare(pair))
  for (const lines of [
    ['风穿过藤编的缝隙。'], [first.replace('干', '脆')], [first + second],
    ['如果' + first], ['比如说', first], ['原话是“' + first + '”'], [first.slice(0, -1) + '吗？'],
    [first.slice(0, -1) + '，我说错了。'], [{ text: first, private: true }], [{ text: first, withdrawn: true }],
  ]) assert.deepEqual(screen(cards, lines).images, [], JSON.stringify(lines))
})

test('无图、讲者私有、手动、明确排除及撤回都不能通过口述激活', async () => {
  const doc = await prepare(loom)
  const allowed = authorize(doc)
  const held = authorize(await prepare(loom, 1))
  assert.equal(held.cards[0].reviewReason, 'sensitive')
  for (const cards of [[], held.cards, doc.cards, authorize(doc, 0).cards,
    [manualCard(allowed.cards[0], 'manual')], releaseRecommendations(allowed).cards])
    for (const line of [woven, spoken, '织造作坊。']) assert.deepEqual(screen(cards, [line]).images, [])
  const manual = manualCard(allowed.cards[0], 'auto')
  assert.deepEqual(screen([manual], [spoken]).images, [])
  assert.deepEqual(screen([manual], ['织造作坊。']).images, [marker(1)])
})

test('不同主题保留全句，允许中英文逗号及一句内的一次口头停顿', async () => {
  const pages = [
    ['舞台机关', '绞盘缓缓转动,幕布向左右两侧拉开。'],
    ['花圃日志', '气温逐渐回升，枝头冒出嫩芽。'],
    ['铜器修复', '软刷轻扫缝隙，浮尘落在白纸上。'],
  ]
  const { cards } = authorize(await prepare(pages))
  for (const [i, [, body]] of pages.entries()) {
    const parts = body.split(/[，,]/u)
    for (const input of [[body], [parts.join('')], [parts.join('，呃，')], parts])
      assert.deepEqual(screen(cards, input).images, [marker(i + 1)], JSON.stringify(input))
    for (const input of [[parts[0]], [parts[1]], [parts[0] + '。', parts[1]], [parts.join('，没，')]])
      assert.deepEqual(screen(cards, input).images, [], JSON.stringify(input))
  }
})

test('不忽略实词、转述、附带指令或其他原图名，不跨人、长停顿或无效发言补齐', async () => {
  const { cards } = authorize(await prepare(loom))
  const firstHalf = '木梭来回，嗯，'
  const end = '穿过绷紧的棉线。'
  for (const input of [
    ['木梭来回，嗯，拉紧的棉线。'], ['木梭来回，别，穿过绷紧的棉线。'], ['他告诉我，' + spoken],
    ['比如说', spoken], ['“' + spoken + '”'], [spoken + '这是个假设。'], ['不要放' + spoken],
    ['木梭来回，嗯，呃，穿过绷紧的棉线。'], [spoken.slice(0, -1) + '的选区。'],
    [firstHalf, { text: end, begin: 8, to: '00:09' }],
    [{ text: firstHalf, speaker: '甲' }, { text: end, speaker: '乙' }],
    [firstHalf, { text: '中间另有发言。', private: true }, end],
    [{ text: firstHalf, partial: true }, end], [{ text: firstHalf, withdrawn: true }, end],
  ]) assert.deepEqual(screen(cards, input).images, [], JSON.stringify(input))
  const held = { id: 'other', src: marker(2), visibility: 'private', title: '木梭来回嗯', keywords: '' }
  assert.deepEqual(screen([...cards, held], [spoken]).images, [])
  assert.deepEqual(screen([...cards, { ...held, title: '木梭来回穿过' }], [spoken]).images, [])
})

test('同句异标点的另一页或排除词可否决，复制旧档不能新获口述变体', async () => {
  const doc = await prepare([pair[0], ['不同标题', first.replace('，', '')]])
  assert.deepEqual(screen(authorize(doc).cards, [first]).images, [])
  const one = await prepare(pair.slice(0, 1))
  const term = { name: '藤编', kind: '名称', excluded: true, selected: false,
    sectionId: one.sections[0].id, reading: '', aliases: '' }
  const restricted = authorize({ ...one, terms: [term] })
  assert.deepEqual(screen(restricted.cards, [first]).images, [])
  const current = authorize(await prepare(loom))
  const copy = safePresentation(structuredClone(current))
  assert.deepEqual(screen(copy.cards, [spoken]).images, [])
  const old = reopenMaterials({ presentation: copy }, { id: 'recorded' })
  for (const line of [woven, spoken, '织造作坊。'])
    assert.deepEqual(screen(old.desk.presentation.cards, [line]).images, [])
})

test('只撤刚指向的原件；重复讲、聚焦、明确重提与仅说明错误分别处理', async () => {
  const { cards } = authorize(await prepare([...loom, pair[0]]))
  const remove = '请撤下这张图。'
  for (const lines of [[woven, remove], [woven, '织造作坊。', remove],
    [woven, '请看这张图的左下角。', remove], [woven, '刚才这张图放错了。'],
    [spoken, '先把刚才那张图收起来。']])
    assert.deepEqual(screen(cards, lines).images, [], JSON.stringify(lines))
  assert.deepEqual(screen(cards, [woven, first, remove]).images, [marker(1)])
  assert.deepEqual(screen(cards, [woven, remove, '现在请看织造作坊。']).images, [marker(1)])
  for (const later of ['图中的标注有误。', '有人说“请撤下这张图。”', '如果撤下这张图。',
    '要撤下这张图吗？', '请不要撤下这张图。', '那张图的时间写错了。',
    { text: remove, private: true }, { text: remove, speaker: '乙' },
    { text: remove, begin: 8, to: '00:09' }])
    assert.deepEqual(screen(cards, [woven, later]).images, [marker(1)], JSON.stringify(later))
})

test('保密层仅传原句对象作禁止标记；同编号旧对象不能影响本次显示', async () => {
  const { cards } = authorize(await prepare(loom))
  const row = { sourceId: 'current', order: 0, text: woven }
  function bound(veto) {
    const point = { id: 'p', text: woven }
    const graph = { branches: [{ groups: [{ items: [point] }] }] }
    placePosters(graph, cards, [row], () => row, {
      evidence: new Map([[row.sourceId, row]]), posterRows: new Set([row]), posterVetoRows: new Set([veto]),
    })
    return point.image
  }
  assert.equal(bound(row), undefined)
  assert.equal(bound({ ...row }), marker(1))
  assert.equal(withdrawLastPoster('这张图先不要展示。'), true)
  assert.equal(withdrawLastPoster('先别放这张图。'), true)
  assert.equal(withdrawLastPoster('请不要展示这张照片。'), true)
  assert.equal(withdrawLastPoster('不要把这页投上去。'), true)
  for (const text of ['“这张图先不要展示。”', '这张图先不要展示吗？', '这张图上的数据有误。',
    '如果撤下这张图，结论会变吗？', '先别把这张图撤下。', '刚才我说反了。'])
    assert.equal(withdrawLastPoster(text), false, text)
})

test('新匹配使用剩余名额，不替换既有两条完整原句', async () => {
  const original = ['山脊的积雪正在缓慢消融。', '冰冷的溪水流向谷底。']
  const extra = '午后阳光照射，山谷逐渐变暖。'
  const { cards } = authorize(await prepare([['峡谷地貌', extra, ...original]]))
  for (const text of original) assert.deepEqual(screen(cards, [text]).images, [marker(1)], text)
  assert.deepEqual(screen(cards, [extra]).images, [])
})

test('停顿词恰好和另一项真实名称重合时停留，不抢走手工选择', async () => {
  const { cards } = authorize(await prepare(loom))
  const manual = { id: 'c', src: marker(2), title: '来回嗯穿过', keywords: '', visibility: 'auto' }
  assert.deepEqual(screen([...cards, manual], [spoken]).images, [])
  assert.deepEqual(screen([...cards, manual], ['请看来回嗯穿过。']).images, [marker(2)])
})

test('另一页本来就印有停顿音，含保留私有的页也能否决这次匹配', async () => {
  for (const hidden of [-1, 2]) {
    const doc = await prepare([...loom, ['旁录文本', spoken]], hidden)
    const { cards } = authorize(doc)
    assert.deepEqual(screen(cards, [spoken]).images, [], String(hidden))
    assert.deepEqual(screen(cards, ['织造作坊。']).images, [marker(1)])
  }
})
