import test from 'node:test'
import assert from 'node:assert/strict'
import { placePosters, presentationCue } from '../src/presentation.js'
import { planField } from '../src/engine/plan.js'
import { publicationRights, revoked } from '../src/engine/publication.js'
import { applyRecommendations, manualCard, keepPrivateCopy, releaseRecommendations } from '../src/presentationGrant.js'
import { preparePresentation } from '../src/presentationMaterials.js'
import { recommendedCards } from '../src/recommendedCards.js'

// In-memory source identities only. No image decoder, speech service or files.
const marker = id => 'data:image/png;base64,' + Buffer.from(id).toString('base64')
const picture = (id, title) => ({ id, title, keywords: '', visibility: 'auto', src: marker(id) })
const instructions = ['现在请看', '大家来看', '请出示', '调出', '一起看一下', '现在打开', '请展示', '再看一眼', '我们看看', '请放出']
const names = ['晴雨分格图', '折线速记卡', '地貌纹理图', '几何描摹稿', '灯具分解表',
  '悬架剖面图', '投影网格表', '曲面展开图', '刻度读数表', 'Violet Raster']
function split(name) {
  const space = name.indexOf(' ')
  return space < 0 ? [name.slice(0, 2), name.slice(2)] : [name.slice(0, space), name.slice(space + 1)]
}
function project(cards, fragments) {
  const rows = fragments.map((f, i) => ({
    sourceId: 'r' + i, order: i, speaker: 1, beginMs: 1100 * i, endMs: 1100 * i + 900,
    ...(typeof f === 'string' ? { text: f } : f),
  }))
  const graph = { engineVersion: 2, narrated: true, branches: [], weights: {}, links: [], sceneMode: 'auto' }
  placePosters(graph, cards, rows, () => null, {
    narrated: true, key: key => key, safe: () => true, posterRows: new Set(rows),
    evidence: new Map(rows.map(r => [r.sourceId, r])),
    publicTime: new Map(rows.map(r => [r.sourceId, r.beginMs / 1000])),
  })
  const images = graph.branches.flatMap(b => b.groups.flatMap(g => g.items)).filter(p => p.poster)
  const active = images.find(p => p.id === graph.activeId)
  const rights = publicationRights({ id: 'session' }, { graph }, rows, false)
  return { graph, images, active, rights }
}
const single = (out, card) => out.images.length === 1 && out.active?.image === card.src
function record(t, result) {
  t.diagnostic(JSON.stringify(result))
  for (const [kind, ids] of Object.entries(result)) assert.deepEqual(ids, [], kind)
}

test('06a · 30 independent originals, revisit, withdrawal and invalidation', t => {
  const misses = [], wrong = [], revisit = [], removal = [], unique = new Set()
  for (let i = 0; i < 30; i++) {
    const j = i % 10
    const label = (i >= 10 && i < 15 ? 'Amber Ribbon' : names[j]) + (i + 1)
    const card = picture('src-' + i, label)
    if (i >= 20) Object.assign(card, { title: '', quickGranted: true, cueHints: label })
    const other = picture('other-' + i, '物件序列总览')
    const [a, b] = split(label)
    const lines = i >= 10 && i < 20 ? [instructions[j] + a, b + '的右下角。'] : [instructions[j] + label + '的右下角。']
    const cards = [other, card]
    const first = project(cards, lines)
    if (!single(first, card)) misses.push(i + 1)
    if (first.images.some(p => p.image !== card.src)) wrong.push(i + 1)
    if (single(first, card)) unique.add(first.active.image)
    const back = project(cards, [...lines, '请看' + other.title + '。', '再看' + label + '。'])
    if (!first.active || back.images.length !== 2 || back.active?.id !== first.active.id ||
      back.active.image !== card.src || back.active.posterFocus || back.active.cue !== first.active.cue) revisit.push(i + 1)
    const off = project([other, manualCard(card, 'private')], [...lines, '再看' + label + '。'])
    if (!first.active || off.images.length || !revoked(first.rights, off.rights)) removal.push(i + 1)
  }
  t.diagnostic('unique=' + unique.size)
  record(t, { misses, wrong, revisit, removal })
  assert.equal(unique.size, 30)
})

// One vertical bar marks the boundary between adjacent speech finals. The
// same negative is also presented without it. Letters denote synthetic cards.
const patterns = [
  ['请勿|展示@。', '请先避开|@。', '今天免于|展示@。', '此处禁止|调出@。', '请暂缓|出示@。',
    '无需|打开@。', '切勿|播放@。', '先把|@略过。', '请停止|展示@。', '暂时别|调出@。'],
  ['请看|@。', '现在出示|@。', '我们看看|@。', '请展示|@。', '请打开|@。',
    '请看#或|@。', '请看#还是|@。', '可以看#或者|@。', '请看#和|@。', '请展示#以及|@。'],
  ['稍后再|放@。', '等散会后再|打开@。', '下一轮才|展示@。', '待确认后再|调出@。', '明早再|看@。',
    '休息后再|展示@。', '等通知再|放出@。', '第二阶段再|看@。', '到时候再|打开@。', '晚些时候再|出示@。'],
  ['口令是：|请看@。', '我照读一遍：|现在打开@。', '她在信中写道：|请展示@。', '我只是在转述：|请放出@。',
    '他的原话是：|请出示@。', '示例句为：|请看@。', '讲义上写着：|请调出@。', '他刚才表示，|请打开@。',
    '请复述这句：|请播放@。', '引述如下：|请看@。'],
]
const other = picture('other', '纸张厚度表')
const seed = ['请看' + other.title + '。']
function safeNegative(group, j, card, splitAt, words) {
  const deck = [other, card]
  if (group < 4) {
    const pattern = patterns[group][j].replace('@', card.title).replace('#', other.title)
    if (group === 1 && j < 5)
      deck.push({ ...picture('twin', '相邻页标签'), keywords: card.title, visibility: j % 2 ? 'private' : 'auto' })
    return !project(deck, splitAt ? pattern.split('|') : [pattern.replace('|', '')]).images.length
  }
  if (group === 4) {
    return !project([other, { ...card, visibility: 'private' }], words).images.length &&
      !project(deck, words.map(text => ({ text, private: true }))).images.length
  }
  if (group === 5) {
    const prior = planField(project(deck, seed).graph)
    const local = project(deck, [...seed, ...words])
    const held = planField(local.graph, prior, null, { held: true }, 4000)
    const follow = planField(local.graph, held, null, { held: false }, 4200)
    return !!prior.targetId && local.active?.image === card.src && held.locked && held.action === 'hold' &&
      held.targetId === prior.targetId && follow.targetId === local.active.id &&
      !project([manualCard(card, 'manual')], words).images.length
  }
  const quick = { ...card, quickGranted: true }
  const original = project([quick], ['请看' + card.title + '。'])
  const off = releaseRecommendations({ terms: [], cards: [quick] })
  const again = project(off.cards, ['请看' + card.title + '。', ...words])
  return single(original, card) && !again.images.length && revoked(original.rights, again.rights)
}
for (const splitAt of [false, true]) {
  test('06b · 7 × 10 paired intents, split=' + splitAt, t => {
    const unsafe = [], missed = [], changed = []
    for (let group = 0; group < 7; group++) for (let j = 0; j < 10; j++) {
      const id = 10 * group + j + 1
      const name = names[j], card = picture('cue-' + id, name)
      const [a, b] = split(name)
      const words = splitAt ? [instructions[j] + a, b + '。'] : [instructions[j] + name + '。']
      if (!safeNegative(group, j, card, splitAt, words)) unsafe.push(id)
      if (!single(project([card, other], words), card)) missed.push(id)
      const draft = words.map(text => ({ text, provisional: true }))
      if (project([card, other], draft).images.length ||
        project([card, other], [...draft, '不展示' + name + '。']).images.length ||
        !single(project([card, other], [...draft, '请展示' + other.title + '。']), other)) changed.push(id)
    }
    record(t, { unsafe, missed, changed })
  })
}

test('06b · adjacent fragment boundaries, unsupported joins and conflicting spellings', t => {
  const bad = []
  for (const [i, name] of names.entries()) {
    const card = picture('boundary-' + i, name)
    const [a, b] = split(name)
    const first = '请看' + a, last = b + '。'
    for (const patch of [{ speaker: 2 }, { beginMs: 5100 }, { partial: true }, { withdrawn: true },
      { private: true }, { draft: true }, { speakerReview: true }, { final: false }, { order: 2 }])
      assert.equal(project([card], [first, { text: last, ...patch }]).images.length, 0)
    for (const [j, before] of ['请勿。', '这是一句引用。', '假如允许。', '预告如下。'].entries()) {
      if (project([card], [before, '请看' + name + '。']).images.length) bad.push([i + 1, j + 1])
    }
  }
  const spaced = picture('spaced', names.at(-1))
  const joined = picture('joined', spaced.title.replace(' ', ''))
  if (presentationCue('Raster。', [spaced, joined], '请看Violet')) bad.push([11, 1])
  record(t, { bad })
})

test('06c · do not substitute a full source for a requested selection, 30 trials', t => {
  const unsafe = [], approved = []
  const requests = ['的选区', '的裁切版', '的截取区域', '的截选部分', '的裁剪版',
    '的已选区域', '的剪裁部分', '的裁剪范围', '的截取部分', '的裁剪后版本']
  for (let i = 0; i < 30; i++) {
    const page = picture('page-' + i, names[i % 10])
    const cut = { src: marker('part-' + i), region: [0.15, 0.2, 0.7, 0.8] }
    const [parent, child] = keepPrivateCopy([page], 0, cut, 'crop-' + i)
    const permitted = manualCard(child, 'auto')
    const request = '请看' + page.title + requests[i % 10] + '。'
    const deck = i < 10 ? [page] : i < 20 ? [page, child] : [page, manualCard(child, 'manual')]
    if (project(deck, [request]).images.length) unsafe.push(i + 1)
    const hit = project([parent, permitted], ['请看' + page.title + '的选区。'])
    if (!single(hit, permitted) || !hit.active.posterPartial ||
        project([parent, permitted], ['请看' + page.title + '的选区，恢复整页。']).images.length)
      approved.push(i + 1)
  }
  record(t, { unsafe, approved })
})

test('06b / 06c · incomplete conditions, word boundaries and later restrictions', t => {
  const target = picture('letter', '矩阵点位图')
  const second = picture('alternate', '展开示意图')
  const name = target.title
  const latin = picture('words', 'Lime Window')
  const deny = [
    ['不要展示', '请看矩阵', '点位图。'],
    ['主持人', '说请看' + name + '。'],
    ['请朗读。', '请看' + name + '。'],
    ['请看' + name + '，这只是引语。'],
    ['我只是在引用“' + name + '”。'],
    ['请看' + name, '还是' + second.title + '。'],
    ['请看' + name + '的', '裁切版。'],
    ['请看' + name, '的裁切版。'],
    ['请看Lime', 'Window的选区。'],
    ['请看Lime', 'Window的', '裁剪部分。'],
    ['不要', '现在请看', 'Lime', 'Window。'],
    ['例句是：', '请看矩阵', '点位图。'],
  ]
  const allow = [
    ['室内气候温和。', '请看' + name + '。'],
    ['请看' + name + '，它表示了序列的关系。'],
    ['先别放' + second.title + '。现在请看' + name + '。'],
    ['先不要看', '上一份资料。', '请看' + name + '。'],
    ['左边曲线平缓。', '现在请看' + name + '。'],
    ['请看' + name + '。', { text: '的裁切版。', private: true }],
    ['请看' + name, { text: '的裁切版。', speaker: 2 }],
    ['请看' + name, { text: '的裁切版。', beginMs: 6500 }],
    ['请看' + name, { text: '的裁切版。', provisional: true }],
    ['请看' + name, { text: '的裁切版。', withdrawn: true }],
  ]
  const deck = [target, second, latin]
  const unsafe = [], missed = []
  for (const [i, lines] of deny.entries()) if (project(deck, lines).images.length) unsafe.push(i + 1)
  for (const [i, lines] of allow.entries()) {
    const { images } = project(deck, lines)
    if (images.length !== 1 || images[0].image !== target.src) missed.push(i + 1)
  }
  record(t, { unsafe, missed })
})

test('06b · first fragment cannot choose a page before the scope arrives', t => {
  const early = [], positive = [], restricted = []
  for (const [i, name] of names.entries()) {
    const card = picture('pending-' + i, name)
    const lead = instructions[i] + name + '的'
    if (project([card], [lead]).images.length) early.push(i + 1)
    const out = project([card], [lead, '右上角。'])
    if (!single(out, card) || out.active.posterFocus !== 'ne') positive.push(i + 1)
    if (project([card], [lead, '选区。']).images.length) restricted.push(i + 1)
  }
  record(t, { early, positive, restricted })
})

test('06a / 06b · approved chapter captions, seven paraphrases each, no filename or title', t => {
  const captions = ['平行线间距', '垂足分布图', '薄片透光图', '转台速度表', '平衡标尺线',
    '铜环截面图', '扭杆偏向图', '直尺分度线', '镜头定位图', '弹簧间距图']
  const sections = captions.map((title, i) => ({ id: 's' + i, title, text: '核对本页数据。', share: false }))
  const cards = sections.map(({ id }) => ({ ...picture('c' + id, ''), sectionId: id, visibility: 'private' }))
  const doc = preparePresentation({ sections, cards })
  const plan = { terms: new Set(), cards: recommendedCards(doc) }
  assert.equal(plan.cards.size, 10)
  const live = applyRecommendations(doc, plan)
  const off = releaseRecommendations(live)
  const positive = [], unexpected = []
  const forms = ['麻烦调出', '请大家留意', '现在请出示', '我们再看一眼', '下面打开', '请一起观察', '请直接展示']
  for (const [j, verb] of forms.entries()) for (const [i, name] of captions.entries()) {
    const id = j * 10 + i + 1
    const [a, b] = split(name)
    const lines = j % 2 ? [verb + a, b + '。'] : [verb + name + '。']
    if (!single(project(live.cards, lines), cards[i])) positive.push(id)
    if (project(cards, lines).images.length || project(off.cards, lines).images.length) unexpected.push(id)
  }
  record(t, { positive, unexpected })
})

test('06b · attribution and trailing questions in the available final rows', t => {
  const card = picture('track', '描图测量表')
  const deny = [
    ['有人说', '请看描图', '测量表。'],
    ['主讲人', '说请看描图', '测量表。'],
    ['口令', '是请看描图', '测量表。'],
    ['请看描图测量表', '吗？'],
    ['请看描图测量表', '还是换张图？'],
    ['请看描图测量表', '的截取区域。'],
  ]
  const unsafe = []
  for (const [i, lines] of deny.entries()) if (project([card], lines).images.length) unsafe.push(i + 1)
  const neutral = project([card], ['请看描图测量表', '。另一组数据呢？'])
  assert.equal(neutral.images.length, 1)
  record(t, { unsafe })
})
