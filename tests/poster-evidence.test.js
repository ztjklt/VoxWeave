import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { placePosters, presentationCue } from '../src/presentation.js'
import {
  posterDirection,
  resolvePosterRegion,
  sampleDimensions,
  validPosterBox,
} from '../src/posterRegion.js'
import { layoutField } from '../src/fieldLayout.js'
import { planField } from '../src/engine/plan.js'

const card = {
  id: 'speaker-only',
  title: '文档中的海岸鸟类统计',
  keywords: '潮汐观测表，鸟群曲线，私下别名',
  visibility: 'auto',
  src: 'data:image/png;base64,YWJj',
}
const other = {
  id: 'other-private',
  title: '栈桥照片',
  keywords: '',
  visibility: 'auto',
  src: 'data:image/png;base64,Zm9v',
}
function project(records, cards = [card, other]) {
  const rows = records.map((record, i) => ({
    sourceId: 'row-' + i,
    order: i,
    speaker: 'anonymous',
    beginMs: i * 2000,
    endMs: (i + 1) * 2000,
    ...(typeof record === 'string' ? { text: record } : record),
  }))
  let serial = 0
  const graph = {
    engineVersion: 2,
    narrated: true,
    branches: [],
    weights: {},
    theme: 'ink',
    sceneMode: 'auto',
    links: [],
  }
  placePosters(graph, cards, rows, () => null, {
    evidence: new Map(rows.map((row) => [row.sourceId, row])),
    publicTime: new Map(rows.map((row) => [row.sourceId, row.beginMs / 1000])),
    key: () => String(++serial),
    safe: () => true,
    narrated: true,
    posterRows: new Set(rows),
  })
  const shown = graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items))
  const active = shown.find((p) => p.id === graph.activeId)
  return { graph, shown, active }
}

test('只用公开定稿里说出的短名及唯一位置，不公开别名、文件名或延期图', () => {
  const { graph, shown, active } = project(['先别放栈桥照片。现在看潮汐观测表的右下角。'])
  assert.equal(shown.length, 1)
  assert.equal(active.text, '潮汐观测表')
  assert.equal(active.posterFocus, 'se')
  assert.equal(active.image, card.src)
  for (const privateValue of [card.id, card.title, '私下别名', '鸟群曲线', other.title, other.src, '右下角'])
    assert.ok(!JSON.stringify(graph).includes(privateValue))
})

test('识别错误只能作为反例提示。回访时沿用原物且不重述旧内容', () => {
  const intro = '现在看潮汐观测表。'
  const error = '请看潮汐观测表左上角，之前识别错的日期被单独列了一行。'
  const { graph, shown, active } = project([intro, error])
  assert.equal(shown.length, 1)
  assert.equal(active.cue, 0)
  assert.equal(active.posterFocus, 'nw')
  assert.equal(active.posterCaution, 'recognition')
  assert.equal(active.text, '潮汐观测表哪里有误？')
  assert.doesNotMatch(JSON.stringify(graph), /日期|之前识别错|单独列/u)
  const corrected = project([intro, error, '再看潮汐观测表。'])
  assert.equal(corrected.active.posterFocus, undefined)
  assert.equal(corrected.active.posterCaution, 'recognition')
  assert.equal(project([intro, { text: error, withdrawn: true }]).shown[0].posterCaution, undefined)
  assert.equal(project(['请看鸟群曲线，之前标错的样本在这里。']).active.posterCaution, 'mistake')
})

test('先展示后说明的错例只改变相邻公开原图的用途，保留位置和图片编号', () => {
  const intro = '请看鸟群曲线右上角。'
  const before = project([intro]).active
  assert.equal(before.posterCaution, undefined)
  const { active, shown } = project([intro, '图中的时间识别错了。'])
  assert.equal(shown.length, 1)
  assert.equal(active.id, before.id)
  assert.equal(active.posterFocus, before.posterFocus)
  assert.equal(active.posterCaution, 'recognition')
  assert.equal(active.text, '鸟群曲线哪里有误？')
  assert.equal(project([intro + '这张图只是一个反例。']).active.posterCaution, 'mistake')
  assert.equal(project([intro, '刚才那张图里数字写反了。']).active.posterCaution, 'mistake')
  assert.equal(project(['图中的时间识别错了。']).shown.length, 0)
})

test('无法确认说的是该图、未定稿、已撤回和其他人的意见都不改变原图用途', () => {
  const intro = '请看鸟群曲线右上角。'
  const text = '图中的时间识别错了。'
  for (const tail of [
    ['它是错误示例。'], ['这张图上是不是写错了？'], ['这张图不是错误示例。'],
    ['这张图没有错误。'], ['图上的日期可能识别错了。'], ['图上标错了日期吗。'],
    ['有人说这张图是个错误示例。'], ['我刚才说错了。'], ['上一张图算错了。'],
    ['换一个话题。', text], [{ text, speaker: '另一位' }], [{ text, beginMs: 7800 }],
    [{ text, private: true }], [{ text, provisional: true }], [{ text, withdrawn: true }],
  ]) {
    const { shown } = project([intro, ...tail])
    assert.equal(shown.length, 1)
    assert.equal(shown[0].posterCaution, undefined, JSON.stringify(tail))
  }
})

test('连续公开定稿可补全断开的图名，引用、延后、否定和临时语句均不能触发', () => {
  assert.equal(project(['现在看潮汐', '观测表右上角。']).active.posterFocus, 'ne')
  const negatives = [
    ['现在看潮汐', { text: '观测表右上角。', speaker: '另一位' }],
    ['现在看潮汐', { text: '观测表右上角。', beginMs: 9001 }],
    [{ text: '现在看潮汐', private: true }, '观测表右上角。'],
    ['上次他说，', '请看潮汐观测表。'],
    ['这句话是“请看。潮汐观测表。”'],
    ['这页写道“大家准备好。打开潮汐观测表。”'],
    ['她刚才让我们看潮汐观测表。'],
    ['暂时不展示', '潮汐观测表。'],
    ['等会再打开', '潮汐观测表。'],
    ['潮汐观测表下个章节会展示。'],
    ['潮汐观测表公开展示不合适。'],
    ['请看潮汐观测表。稍后放。'],
    ['请放潮汐观测表。把它撤下。'],
    ['现在同时看栈桥照片和潮汐观测表。'],
    [{ text: '请看潮汐观测表。', partial: true }],
    [{ text: '请看潮汐观测表。', provisional: true }],
    [{ text: '请看潮汐观测表。', speakerReview: true }],
  ]
  for (const lines of negatives) assert.equal(project(lines).shown.length, 0, JSON.stringify(lines))
})

test('位置词需要当前明确指向。紧邻的“它”可继续看同一张，转题、换人、改口不延用', () => {
  const intro = '现在请看潮汐观测表。'
  assert.equal(project([intro, '请看它的左下角。']).active.posterFocus, 'sw')
  assert.equal(project([intro + '请看它的右下方。']).active.posterFocus, 'se')
  for (const lines of [
    [intro, '换个话题。', '请看它的右上角。'],
    [intro, { text: '请看它的右上角。', speaker: '第二人' }],
    [intro, '请看另一份资料的左下角。'],
    [intro, '右上角。'],
    ['潮汐观测表的右上角有签字。'],
    ['请看潮汐观测表，左上角写着日期。'],
    ['请看潮汐观测表左下角或右下角。'],
  ])
    assert.equal(project(lines).active?.posterFocus, undefined, JSON.stringify(lines))
})

test('私有、手动与撤下后的卡片均不能因再次提及而直接上屏', () => {
  for (const patch of [
    { visibility: 'private' },
    { visibility: 'manual' },
    { excluded: true },
    { quickGranted: true, reviewReason: 'sensitive' },
    { quickGranted: true, region: [0, 0, 0.5, 0.5] },
  ])
    assert.equal(presentationCue('请看鸟群曲线。', [{ ...card, ...patch }]), null)
  const restricted = { ...card, region: [0.12, 0.3, 0.6, 0.8] }
  const cards = [restricted, { ...other, visibility: 'private' }]
  const { graph, active } = project(['请看鸟群曲线，原图的右上角。'], cards)
  assert.equal(active.posterPartial, true)
  assert.equal(active.posterFocus, undefined)
  assert.equal(active.image, restricted.src)
  assert.ok(!JSON.stringify(graph).includes(other.src))
  assert.ok(!JSON.stringify(graph).includes(JSON.stringify(restricted.region)))
  assert.equal(project(['请看鸟群曲线选区的右上角。'], cards).active.posterFocus, 'ne')
  assert.equal(project(['请看鸟群曲线。'], [{ ...restricted, src: other.src }, cards[1]]).shown.length, 0)
})

test('方向与区域只允许有定义、有范围且达到最小尺寸的目标', () => {
  for (const [text, code] of [
    ['请大家注意最右边那一栏', 'right'],
    ['观察中间一栏', 'middle'],
    ['把第二列放大', '2'],
    ['打开这张图的下半部分', 'south'],
    ['聚焦左上角', 'nw'],
  ])
    assert.equal(posterDirection(text), code)
  for (const text of [
    '不确定请看左上',
    '左下角出现了变化',
    '我看到右上角有条线',
    '看右边还是中栏',
    '看第九列',
    '请看左下，应该看右上',
    '不要放大右半张',
  ])
    assert.equal(posterDirection(text), undefined, text)
  for (const box of [
    null,
    [],
    [0, 0.2, 0.3, 1.1],
    [-0.1, 0, 0.9, 1],
    [0, 0, 0, 0],
    [0, 0, 0.004, 0.002],
    [0.3, 0, 0.1, 0.5],
    [0, 0, NaN, 1],
  ])
    assert.equal(validPosterBox(box), false)
  assert.ok(validPosterBox([0.2, 0, 0.9, 0.7]))
  assert.deepEqual(sampleDimensions(3840, 2160), [480, 270])
})

function pixels(draw) {
  const g = createCanvas(400, 240).getContext('2d')
  g.fillStyle = '#fff'
  g.fillRect(0, 0, 400, 240)
  g.fillStyle = '#1b423d'
  draw(g)
  return g.getImageData(0, 0, 400, 240)
}
test('依实际分栏间距和面板边界定位。缺少分栏或目标留白时展示原图', () => {
  const table = pixels((g) => {
    for (const [x, w] of [
      [8, 160],
      [181, 210],
    ])
      for (const y of [27, 143]) {
        g.fillRect(x, y, w, 3)
        g.fillRect(x + 12, y + 26, w / 2, 25)
      }
  })
  const [x, y, r, b] = resolvePosterRegion('se', table)
  assert.ok(x >= 0.438 && x < 0.456 && y > 0.55 && y <= 0.6 && r > 0.97 && b > 0.95)
  const columns = pixels((g) => {
    for (const [left, width] of [
      [3, 80],
      [100, 160],
      [285, 110],
    ])
      for (let y = 20; y < 220; y += 14) g.fillRect(left, y, width, 3)
  })
  const middle = resolvePosterRegion('2', columns)
  // The complete middle column is visible without touching either neighbor.
  assert.ok(middle[0] > 83 / 400 && middle[0] <= 100 / 400 && middle[2] >= 260 / 400 && middle[2] < 285 / 400)
  assert.deepEqual(resolvePosterRegion('middle', columns), middle)
  assert.equal(resolvePosterRegion('4', columns), undefined)
  const blank = pixels(() => {})
  for (const code of ['sw', '1', 'north', 'middle', 'unknown'])
    assert.equal(resolvePosterRegion(code, blank), undefined)
})

test('全图和局部保留同一个世界坐标与物件大小', () => {
  const node = (request) => {
    const { graph, active } = project([request])
    return layoutField(planField(graph).graph).byId.get(active.id)
  }
  const a = node('请看鸟群曲线。'),
    b = node('请看鸟群曲线左下角。')
  for (const field of ['id', 'x', 'y', 'w', 'h', 'label', 'image']) assert.equal(a[field], b[field], field)
  assert.equal(b.posterFocus, 'sw')
})
