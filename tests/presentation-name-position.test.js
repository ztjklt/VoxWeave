import test from 'node:test'
import assert from 'node:assert/strict'
import { placePosters } from '../src/presentation.js'

function selected(deck, text) {
  const row = { text, sourceId: 'c1', speaker: 'A', order: 0, beginMs: 0, endMs: 1200 }
  const graph = { sceneMode: 'auto', branches: [], weights: {} }
  let id = 0
  placePosters(graph, deck, [row], () => null, {
    narrated: true, key: () => 'v' + ++id, safe: () => true,
    evidence: new Map([[row.sourceId, row]]), publicTime: new Map([[row.sourceId, 0]]),
    posterRows: new Set([row]),
  })
  const items = graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items)).filter((x) => x.poster)
  assert.ok(items.length < 2)
  return items[0]
}
const names = [
  '类别分布图', '仓储级别表', '纸张鉴别流程', '两个版本的区别图', '清晰度识别曲线', '左右岸分别统计表',
  '右上角公园地图', '左栏月度读数',
]
const positions = [
  ['左上角', 'nw'], ['右上角', 'ne'], ['左下角', 'sw'], ['右下角', 'se'],
  ['左栏', 'left'], ['右栏', 'right'], ['下半部', 'south'], ['第一列', '1'],
]
for (const [i, name] of names.entries()) for (const quick of [false, true]) {
  const card = {
    id: 'one', title: '示意图片', src: 'data:image/png;base64,b25l', visibility: 'auto',
    ...(quick ? { keywords: '', quickGranted: true, cueHints: name } : { keywords: name }),
  }
  const title = (group, j) => '图证意图 ' + group + '-' + (i + 1) + '-' + Number(quick) + '-' + j
  const deck = [card]
  for (const [j, [where, focus]] of positions.entries()) {
    test(title('名字后定位', j), () => {
      const line = (j % 2 ? '请看' : '请大家展示') + name + (j % 3 === 1 ? '的' : '') + where + '。'
      const hit = selected(deck, line)
      assert.equal(hit?.image, card.src)
      assert.equal(hit.text, name)
      assert.equal(hit.posterFocus, focus)
    })
  }
  for (const [j, line] of ['请看' + name + '。', '请展示这张' + name + '。'].entries()) {
    test(title('只提名字', j), () => {
      const hit = selected(deck, line)
      assert.equal(hit?.image, card.src)
      assert.equal(hit.text, name)
      assert.equal(hit.posterFocus, undefined)
    })
  }
  const risks = [
    ['先别看' + name + '右下角。', true],
    ['有人说：“请看' + name + '右下角。”', true],
    ['请看' + name + '右下角。撤下。', true],
    ['请看' + name + '，别放大右下角。'],
    ['请看' + name + '左上角还是右下角？', true],
    ['如果允许，请看' + name + '右下角。', true],
    ['请看' + name + '左下角和右上角。'],
    ['请看' + name + '右下角。', true, [{ ...card, visibility: 'private' }]],
    ['请看' + name + '右下角。', true, [{ ...card, excluded: true }]],
    ['请看' + name + '右下角。', true, [card, { ...card, id: 'two', src: 'data:image/png;base64,dHdv' }]],
  ]
  for (const [j, [line, hide, input]] of risks.entries()) {
    test(title('位置保护', j), () => {
      const hit = selected(input || deck, line)
      if (hide) assert.equal(hit, undefined)
      assert.equal(hit?.posterFocus, undefined)
    })
  }
}
