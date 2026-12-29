import { test } from 'node:test'
import assert from 'node:assert/strict'
import { indexPdfPages } from '../src/presentationPdfPages.js'
import { appendMaterials, rebuildMaterials } from '../src/presentationImport.js'
import { presentationHints, preparePresentation } from '../src/presentationMaterials.js'
import { recommendedCards } from '../src/recommendedCards.js'
import {
  applyRecommendations,
  releaseRecommendations,
  manualCard,
  reviewedPlan,
  reviewProposal,
  toggleProposal,
} from '../src/presentationGrant.js'
import { presentationCue, safePresentation, placePosters } from '../src/presentation.js'

// Deliberately use a tiny fake raster. Text belongs to the PDF text layer,
// never to a test voice, a filename, the scanner or a generated transcript.
const examples = [
  ['日常维护', '维修人员定期检查排水管道'],
  ['山地种植', '雨后土壤的储水能力增强'],
  ['阅读空间', '借阅室向社区居民免费开放'],
  ['远洋航线', '货船经过海峡驶向外海'],
  ['制陶工序', '陶匠把泥坯放进窑炉烧制'],
  ['潮间生物', '退潮之后礁石逐渐露出水面'],
  ['冬季出行', '清晨道路表面覆盖薄冰'],
  ['发声方法', '空气振动产生不同的音色'],
  ['光学观测', '玻璃棱镜能够分解白光'],
  ['木材处理', '工人沿着木纹打磨边缘'],
  ['支线班次', '末班车由南侧站台出发'],
  ['屋顶设计', '斜面的雨水会流入储水池'],
]
function pdf(pages) {
  let number
  const document = {
    numPages: pages.length,
    async getPage(n) {
      return {
        getViewport: () => ({ width: 800, height: 600 }),
        cleanup() {},
        render: () => {
          number = n
          return { promise: Promise.resolve() }
        },
        getTextContent: async () => ({ items: pages[n - 1].map((str) => ({ str, hasEOL: true })) }),
      }
    },
  }
  return indexPdfPages(document, () => ({
    toDataURL: () => 'data:image/jpeg;base64,' + Buffer.from('paper' + number).toString('base64'),
  }))
}
async function intake(pages) {
  const { sections } = await pdf(pages)
  return (await appendMaterials(preparePresentation({}), sections)).doc
}
const plan = (d) => ({ terms: new Set(), cards: recommendedCards(d) })
const allow = (d) => applyRecommendations(d, plan(d))
test('完整 PDF 上独特的原句，授权前无效，同意后只匹配原页，不会自动送进听写', async () => {
  const doc = await intake(examples.map(([title, text]) => [title, text + '。']))
  assert.equal(plan(doc).cards.size, 12)
  const granted = allow(doc)
  assert.equal(presentationHints(granted), '')
  const restored = safePresentation(granted)
  const reset = releaseRecommendations(granted)
  const matches = []
  for (const [i, [, body]] of examples.entries()) {
    assert.equal(presentationCue(body, doc.cards), null)
    assert.equal(presentationCue(body, reset.cards), null)
    assert.equal(presentationCue(body.slice(0, -2), granted.cards), null)
    const yes = presentationCue(body + '。', granted.cards)
    if (
      yes === granted.cards[i] &&
      plan(doc).cards.get(doc.cards[i]).includes(body) &&
      presentationCue(body, restored.cards) === restored.cards[i] &&
      plan(reset).cards.get(reset.cards[i])?.includes(body)
    )
      matches.push(i + 1)
  }
  assert.deepEqual(
    matches,
    examples.map((_, i) => i + 1),
  )
})
test('只考虑当前页实际呈现的整句，不从邻页、孤图、普通幻灯片、编辑后或旧文件构造新说法', async () => {
  const [title, body] = examples[0]
  const doc = await intake([[title, body + '。']])
  const card = doc.cards[0]
  assert.ok(plan(doc).cards.get(card)?.includes(body))
  for (const candidate of [
    structuredClone(doc),
    safePresentation(doc),
    { ...doc, sections: doc.sections.map((s) => ({ ...s, text: s.text + '换了一句。' })) },
    { ...doc, sections: doc.sections.map((s) => ({ ...s, title: '改掉标题' })) },
    { ...doc, cards: doc.cards.map((c) => ({ ...c, src: 'data:image/jpeg;base64,YQ==' })) },
    { ...doc, cards: [card, { ...card, id: 'other', src: 'b', title: '另外一张照片' }] },
    { ...doc, sections: [...doc.sections, { id: 'duplicate', title: '保留页', text: body, private: true }] },
    { ...doc, terms: [{ name: '排水管道', excluded: true }] },
    { ...doc, terms: [{ name: '排水管道', private: true }] },
  ])
    assert.ok(!plan(candidate).cards.get(candidate.cards[0])?.includes(body))
  const one = allow(doc)
  const edited = one.sections.map((s) => ({ ...s, text: s.title + '\n新的内容。' }))
  const updated = rebuildMaterials(one, edited, one.cards, edited[0].text)
  assert.equal(presentationCue(body, updated.cards), null)
  assert.equal(presentationCue(body, [manualCard(one.cards[0], 'private')]), null)
  const view = reviewProposal(doc, plan(doc))
  const omit = toggleProposal(view, 'cards', 0)
  assert.equal(reviewedPlan(omit, plan(omit.doc)).cards.size, 0)
})
test('整页不扩大一键可选张数，排除、保密、扫描和不明确说明均不生新匹配', async () => {
  const [title, body] = examples[0]
  for (const phrase of [
    '有人说“' + body + '”',
    '例如' + body,
    '假如' + body,
    '稍后再看' + body,
    '请先勿展示' + body,
    body + '吗？',
    '不确定' + body,
    '据说' + body,
    '有待核对' + body,
    '点击按钮打开其他画面',
    '接下来我们来介绍具体内容',
    '这是今天讲到的主要内容',
    '谢谢大家的收听和支持',
    '维修人员的工作时间是',
    '联系电话是零一三八',
    '注意接下来这一张图',
  ]) {
    const d = await intake([[title, phrase + '。']])
    assert.ok(!plan(d).cards.get(d.cards[0])?.includes(phrase), phrase)
    assert.ok(!plan(d).cards.get(d.cards[0])?.includes(body), phrase)
  }
  const raw = await intake([[title, body + '。']])
  for (const s of [{ private: true }, { ocrConfidence: 96 }]) {
    const d = { ...raw, sections: raw.sections.map((a) => ({ ...a, ...s })) }
    assert.equal(plan(d).cards.size, 0)
  }
  for (const patch of [
    { reviewReason: 'private' },
    { excluded: true },
    { visibility: 'manual' },
    { region: [0, 0, 0.4, 0.5] },
  ]) {
    assert.equal(plan({ ...raw, cards: raw.cards.map((a) => ({ ...a, ...patch })) }).cards.size, 0)
  }
  const nameless = await intake([['第 1 页', body + '。']])
  assert.equal(plan(nameless).cards.size, 0)
})
test('同一原句被否定、引用、预告、撤下、或仍在等待确认时不发布', async () => {
  const [title, body] = examples[0]
  const { cards } = allow(
    await intake([
      [title, body + '。'],
      [examples[1][0], examples[1][1] + '。'],
    ]),
  )
  assert.equal(presentationCue(body, cards)?.id, cards[0].id)
  for (const word of [
    '先别展示',
    '我只是引用',
    '如果',
    '这段是转述',
    '原话是',
    '稍后再看',
    '这仅是假设',
    '只有',
    '我听说',
  ]) {
    assert.equal(presentationCue(word + body, cards), null, word)
    assert.equal(presentationCue(body, cards, word), null, word)
  }
  assert.equal(presentationCue('“' + body + '”', cards), null)
  assert.equal(presentationCue(body + '，其实我说错了', cards), null)
  assert.equal(presentationCue(body + '，' + examples[1][1], cards), null)
  assert.equal(presentationCue(body.slice(5), cards, body.slice(0, 5)), cards[0])
  for (const extra of [
    { withdrawn: true },
    { private: true },
    { speakerReview: true },
    { partial: true },
    { provisional: true },
    { final: false },
    {},
  ]) {
    const row = { sourceId: 's', text: body, ...extra }
    const item = { id: 'i', text: body }
    placePosters({ branches: [{ groups: [{ items: [item] }] }] }, cards, [row], () => row)
    assert.equal(!!item.image, Object.keys(extra).length === 0)
  }
})

test('批准后新材料出现相同句子，停用失去唯一性的口令，撤掉新材料时不会自行恢复', async () => {
  const [title, body] = examples[0]
  const second = examples[1][1]
  const active = allow(await intake([[title, body + '。', second + '。']]))
  assert.ok(presentationCue(body, active.cards))
  assert.ok(presentationCue(second, active.cards))
  const extra = { id: 'extra', text: '检测时首先要知道' + body + '。', title: '隐藏说明', private: true }
  const sections = [...active.sections, extra]
  const edited = rebuildMaterials(active, sections, active.cards, active.outline + '\n\n' + extra.text)
  for (const doc of [
    edited,
    safePresentation({ ...active, sections }),
    rebuildMaterials(edited, active.sections, edited.cards, active.outline),
  ]) {
    assert.equal(presentationCue(body, doc.cards), null)
    assert.equal(presentationCue(second, doc.cards), doc.cards[0])
    assert.equal(presentationCue(title, doc.cards), doc.cards[0])
    assert.equal(doc.cards[0].quickGranted, true)
  }
})
test('整页的匹配范围不能穿过下一句的引用、举例、假设或撤销，页内换行不打断', async () => {
  const [title, body] = examples[1]
  const d = await intake([[title, body.slice(0, 4), body.slice(4) + '。']])
  const { cards } = allow(d)
  assert.equal(presentationCue(body, cards), cards[0])
  const blocks = [
    '他曾经说',
    '我在举例',
    '比如说',
    '例如',
    '只是个比喻',
    '不要误会',
    '将来再展示',
    '他猜测',
    '据传',
    '假定',
    '听同事说',
    '先别让大家看',
    '不是说',
    '并不想看',
    '请勿',
    '保密',
    '不再播放',
    '原话是',
  ]
  const bad = blocks.filter((x) => presentationCue(x + body, cards) || presentationCue(body, cards, x))
  assert.deepEqual(bad, [])
})

test('转述中的整句不能因为被标为引号词而变成触发语', async () => {
  const [title, body] = examples[0]
  for (const start of [
    '他回答：“',
    '有人说：“',
    '老师写道「',
    '他转述“',
    '原话是“',
    '我曾经提到“',
    '摘录如下：“',
    '她说过“',
  ]) {
    const d = await intake([[title, start + body + (start.endsWith('「') ? '」' : '”') + '。']])
    assert.equal(presentationCue(body, allow(d).cards), null, start)
  }
})

test('相同说法后来被赋给另一张图，含排除项、读音和跨页的手动词也重新核查', async () => {
  const [title, body] = examples[0]
  const raw = await intake([[title, body + '。']])
  for (const excluded of [
    { name: '管网', aliases: '管网，排水管道', excluded: true },
    { name: '管网', reading: '排水管道', private: true },
    { name: '施工', aliases: '施工、维修人员', private: true },
  ]) {
    const value = { ...raw, terms: [excluded] }
    assert.ok(!plan(value).cards.get(raw.cards[0])?.includes(body))
  }
  const active = allow(raw)
  const added = {
    id: 'held',
    title: '排水管道',
    visibility: 'private',
    excluded: true,
    keywords: '',
    src: 'data:image/jpeg;base64,Yg==',
  }
  const updated = rebuildMaterials(active, active.sections, [...active.cards, added], active.outline)
  assert.equal(presentationCue(body, updated.cards), null)
})
