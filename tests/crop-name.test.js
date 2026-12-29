import assert from 'node:assert/strict'
import test from 'node:test'
import { placePosters, presentationCue, safePresentation } from '../src/presentation.js'
import { keepPrivateCopy, manualCard, releaseRecommendations } from '../src/presentationGrant.js'
import { matchPresentation } from '../src/presentationMatch.js'

// Distinct bytes are markers for permission lineage. Real pixel checks are separate.
const png = (s) => 'data:image/png;base64,' + Buffer.from(s).toString('base64')
const alias = '横剖面注释'
function create(title) {
  const full = { id: 'parent', src: png('parent'), title, visibility: 'auto', keywords: '未公开的别名' }
  const [original, privateCrop] = keepPrivateCopy([full], 0, {
    src: png('approved'), region: [0.05, 0.15, 0.39, 0.79],
  }, 'part')
  const approved = { ...manualCard(privateCrop, 'auto'), keywords: title + '，' + alias }
  const cards = [original, approved]
  return { original, approved, privateCrop, cards }
}
function publicGraph(cards, records) {
  const rows = records.map((record, i) => ({
    sourceId: 'speaker-' + i, order: i, speaker: 1, beginMs: i * 1300, endMs: i * 1300 + 900,
    ...(typeof record === 'string' ? { text: record } : record),
  }))
  const graph = { weights: {}, branches: [], sceneMode: 'auto' }
  let serial = 0
  placePosters(graph, cards, rows, () => null, {
    key: () => 'v' + ++serial, narrated: true, safe: () => true, posterRows: new Set(rows),
    evidence: new Map(rows.map(r => [r.sourceId, r])),
    publicTime: new Map(rows.map(r => [r.sourceId, r.beginMs / 1000])),
  })
  const json = JSON.stringify(graph)
  assert.equal(json.includes(png('parent')), false)
  assert.equal(json.includes('未公开的别名'), false)
  assert.equal(json.includes('region'), false)
  return graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
}
function reopen(cards) {
  const doc = safePresentation(JSON.parse(JSON.stringify({ version: 2, sections: [], terms: [], cards, outline: '' })))
  assert.ok(doc)
  return doc.cards
}

test('手选后沿用原图口令，不能凭同名公开私有原图或局部', () => {
  const { cards, approved } = create('南岸地势图')
  assert.deepEqual(publicGraph(cards, ['南岸地势图中，东侧河岸比较陡。']), [])
  assert.equal(publicGraph(cards, ['请看南岸地势图局部，东侧河岸比较陡。'])[0]?.image, approved.src)
})

for (const title of ['盐田采样图', '新站台线路', '第七版界面', 'North Harbor']) {
  for (const suffix of ['局部', '的局部', '选区', '的选区', '截取部分', '的截取部分']) {
    test('只说获准局部的完整称呼即可，' + title + suffix, () => {
      const { approved, cards } = create(title)
      const before = JSON.stringify(cards)
      const words = '请看' + title + suffix + '的右上角。'
      assert.equal(presentationCue(words, cards), approved)
      const out = publicGraph(cards, [words])
      assert.equal(out.length, 1)
      assert.equal(out[0].posterPartial, true)
      assert.equal(out[0].posterFocus, 'ne')
      assert.equal(out[0].image, approved.src)
      assert.equal(JSON.stringify(cards), before)
      if (suffix !== '局部') assert.notEqual(matchPresentation(words, cards), approved)
    })
  }
  for (const template of [
    '请看%中间。', '请看%的右上角。', '请看%，局部范围有变化。', '局部变了，请看%。',
    '请看%局部天气。', '先别放%的选区。', '稍后再看%局部。', '如果有人说请看%的局部。',
    '他们说过，请看%选区。', '请看“%的选区”。', '请看%截取部分的完整原图。', '还原%的局部。',
    '请看%选区。收回这张图。', '请看%的选区吗？', '请看%局部。再展示整页。', '先不展示%选区。',
  ]) {
    const words = template.replace('%', title)
    test('缺乏明确授权时拒绝，' + words, () => {
      const { approved, cards } = create(title)
      for (const cohort of [cards, [approved]]) {
        assert.equal(presentationCue(words, cohort), null)
        assert.deepEqual(publicGraph(cohort, [words]), [])
      }
    })
  }
}

test('保留独立口令，私有图的别名不会传播到副本', () => {
  const { cards, approved } = create('测温轨迹')
  assert.equal(presentationCue('来看看' + alias + '。', cards), approved)
  assert.equal(presentationCue('请看未公开的别名的局部。', cards), null)
  assert.equal(presentationCue('请看未公开的别名选区。', cards), null)
})

test('手选、立即收回、重开、再授权和二次收回均按当下权限计算', () => {
  const { original, approved } = create('测量刻度')
  const words = '请看测量刻度的选区。'
  let cards = [original, approved]
  for (let repeat = 0; repeat < 3; repeat++) {
    cards = reopen([original, manualCard(cards[1], 'auto')])
    assert.equal(presentationCue(words, cards), cards[1])
    const quick = { ...cards[1], id: 'other', src: png('other'), title: '远端绿道', keywords: '', quickGranted: true }
    delete quick.region
    const doc = releaseRecommendations({ cards: [cards[0], cards[1], quick], terms: [] })
    assert.equal(doc.cards[2].visibility, 'private')
    assert.equal(presentationCue(words, doc.cards), cards[1])
    const visible = publicGraph(cards, [words, words, words])
    assert.equal(visible.length, 1)
    assert.equal(visible[0].image, approved.src)
    cards = [cards[0], manualCard(cards[1], 'private')]
    for (const state of [cards, reopen(cards)]) {
      assert.equal(presentationCue(words, state), null)
      assert.deepEqual(publicGraph(state, [words, words]), [])
    }
  }
})

test('不能靠相邻位置或较长名字从多个同名原图、同名局部、重复别名中猜选', () => {
  const { original, approved } = create('样本盒')
  const words = '请看样本盒的局部。'
  for (const extra of [original, approved, { ...approved, title: '另一个样本', keywords: '样本盒的局部，样本盒局部' }]) {
    const other = { ...extra, id: 'another', src: png('another') }
    for (const cards of [[original, approved, other], [other, original, approved]]) {
      assert.equal(presentationCue(words, cards), null)
      assert.equal(presentationCue('请看样本盒局部。', cards), null)
    }
  }
})

test('私有、手动、快授、丢失独立像素、跨章节和未按顺序存放都不能借原图名称触发', () => {
  const { original, approved, privateCrop } = create('样本盒')
  const request = '请看样本盒的选区。'
  for (const candidate of [privateCrop, manualCard(approved, 'manual'), { ...approved, quickGranted: true },
      { ...approved, sectionId: 'second' }, { ...approved, src: original.src }, { ...approved, excluded: true }]) {
    assert.equal(presentationCue(request, [original, candidate]), null)
  }
  assert.equal(presentationCue(request, [approved, original]), null)
})

test('允许同一人连续说完名称，不允许跨说话者、停顿、问句或引语补齐', () => {
  const { cards, approved } = create('春汛标线')
  const a = '请看春汛标线的'
  const b = '选区。'
  assert.equal(publicGraph(cards, [a,b])[0]?.image, approved.src)
  for (const patch of [{ speaker: 2 }, { beginMs: 7800 }, { draft: true }, { withdrawn: true }, { private: true }]) {
    assert.deepEqual(publicGraph(cards, [a, { text: b, ...patch }]), [])
  }
  for (const prior of ['请看春汛标线。', '不要看春汛标线的', '“请看春汛标线的', '请看春汛标线吗？']) {
    assert.deepEqual(publicGraph(cards, [prior,b]), [])
  }
})
