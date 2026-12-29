import test from 'node:test'
import assert from 'node:assert/strict'
import { recommendedCards } from '../src/recommendedCards.js'
import { applyRecommendations } from '../src/presentationGrant.js'
import { presentationCue, placePosters } from '../src/presentation.js'
import { preparePresentation } from '../src/presentationMaterials.js'
import { indexMaterials, appendMaterials } from '../src/presentationImport.js'

const card = (title, props = {}) => ({ title, keywords: '', visibility: 'private', ...props })
function authorize(doc) {
  return applyRecommendations(doc, { terms: new Set(), cards: recommendedCards(doc) }).cards
}

test('one-click previews are inert. Credible names or a unique introductory heading work, generic standalone files do not', () => {
  const lake = card('北岸浅滩')
  const zoom = card('IMG_1040', { sectionId: 's1' })
  const doc = preparePresentation({
    outline: '第一章 灯塔与栈道\n这座灯塔建于上个世纪。',
    cards: [lake, zoom, card('截图'), card('图片'), card('产品介绍'), card('IMG_2041')],
  })
  const before = structuredClone(doc)
  const plan = recommendedCards(doc)
  assert.equal(plan.size, 2)
  assert.equal(plan.get(lake), '')
  assert.equal(plan.get(zoom), '灯塔与栈道')
  assert.equal(presentationCue('现在看北岸浅滩。', doc.cards), null)
  assert.deepEqual(doc, before)
  const cards = authorize(doc)
  assert.equal(presentationCue('现在看北岸浅滩。', cards), cards[0])
  assert.equal(presentationCue('这一组的主题是灯塔与栈道。', cards), cards[1])
  assert.equal(presentationCue('请看 IMG_1040。', cards), null)
  assert.equal(cards[1].keywords, '')
})

test('do not change private overrides, crops, hidden and missing pages, low confidence scans, secrets, manual or retained permissions', () => {
  const doc = preparePresentation({ outline: '第一章 高山摄影\n第二章 道路规划\n第三章 车票号码' })
  doc.sections[0].private = true
  doc.sections[1].ocrConfidence = 56
  doc.sections[2].text = '仅供内部，不能发布'
  doc.cards = [
    card('西湖全景', { excluded: true }),
    card('林间栈道', { visibility: 'manual' }),
    card('海岛日出', { visibility: 'auto' }),
    card('高山摄影', { sectionId: 's1' }),
    card('道路规划', { sectionId: 's2' }),
    card('车票号码', { sectionId: 's3' }),
    card('草地音乐会', { sectionId: 'missing' }),
    card('海鸥停靠'),
    card('海鸥停靠 · 局部', { region: [0, 0, 0.7, 0.3] }),
    card('团队电话本'),
    card('保密演练'),
    card('维修清单', { keywords: '此图别放' }),
    card('API_KEY 示例'),
    card('草原湖泊', { credit: '内部档案' }),
    card('财务部门人员名单'),
  ]
  assert.equal(recommendedCards(doc).size, 0)
})

test('duplicate names and aliases stay ambiguous, even across permissions and ordinal spellings', () => {
  const cards = [
    card('展馆入口'),
    card('展馆 · 入口', { visibility: 'manual' }),
    card('第二版路线图'),
    card('第2版路线图'),
    card('东侧立面', { keywords: '观景塔外墙' }),
    card('观景塔外墙', { excluded: true }),
    card('绿地设计图', { keywords: '花园大门' }),
    card('绿地设计图', { keywords: '花园小路' }),
  ]
  assert.equal(recommendedCards({ cards }).size, 0)
})

test('Markdown uses a local, adjacent picture introduction per caption. Prior or subsequent prose never becomes a catch-all cue', async () => {
  const docText =
    '# 湖畔摄影\n我带来一幅夏日画作。\n![莲花池全景](1.jpg)\n现在请看草坡上的木桥。\n![步道照片](2.jpg)\n稍后请看山脊上的风车。\n![山顶小径](3.jpg)'
  const files = [
    new File([docText], 'guide.md'),
    ...[1, 2, 3].map((n) => new File([String(n)], n + '.jpg', { type: 'image/jpeg' })),
  ]
  const index = await indexMaterials(files)
  const { doc } = await appendMaterials(
    preparePresentation({}),
    index.sections,
    async (file) => 'data:image/jpeg;base64,' + Buffer.from(await file.text()).toString('base64'),
  )
  const cards = authorize(doc)
  assert.deepEqual(
    cards.map((c) => c.cueHints || ''),
    ['夏日画作', '草坡上的木桥', ''],
  )
  assert.equal(presentationCue('现在说说夏日画作。', cards), cards[0])
  assert.equal(presentationCue('请看草坡上的木桥。', cards), cards[1])
  for (const sample of [
    '先别放莲花池全景。',
    '稍后介绍夏日画作。',
    '一起看夏日画作和步道照片。',
    '湖畔摄影',
    '请看山脊上的风车。',
    '要不要介绍草坡上的木桥？',
  ])
    assert.equal(presentationCue(sample, cards), null, sample)
})

test('a specific name can connect one image to a finalized claim. Irrelevant, withdrawn or provisional speech does not display it', () => {
  const doc = preparePresentation({
    outline: '第一章 春季调查\n工作人员在湖边记录「黑脸琵鹭」的数量。',
    cards: [card('春季观测记录', { sectionId: 's1', src: 'data:image/jpeg;base64,YWJj' })],
  })
  const cards = authorize(doc)
  assert.ok(cards[0].cueHints.includes('黑脸琵鹭'))
  function place(text, flags = {}) {
    const row = { text, ...flags }
    const item = { id: 'a', text }
    const graph = { branches: [{ groups: [{ items: [item] }] }] }
    placePosters(graph, cards, [row], () => row)
    return item
  }
  assert.equal(place('黑脸琵鹭停在湖边。').image, cards[0].src)
  assert.equal(place('今天天气很好。').image, undefined)
  for (const key of ['private', 'withdrawn', 'provisional', 'partial', 'speakerReview'])
    assert.equal(place('黑脸琵鹭停在湖边。', { [key]: true }).image, undefined)
  doc.sections.push({ id: 'other', title: '另一片湖', text: '黑脸琵鹭也出现在这里。' })
  assert.ok(!authorize(doc)[0].cueHints?.includes('黑脸琵鹭'))
})

test('a repeated chapter title cannot choose between two photos and inferred aliases may not steal an existing match', () => {
  const cards = [
    card('东边的古树', { sectionId: 's1' }),
    card('西边的古树', { sectionId: 's2' }),
    card('湖景摄影', { visibility: 'manual' }),
  ]
  const doc = preparePresentation({
    outline: '第一章 徒步路线\n请看湖景摄影。\n东边的古树\n第二章 徒步路线\n西边的古树',
    cards,
  })
  const plan = recommendedCards(doc)
  assert.deepEqual([...plan.values()], ['', ''])
})
