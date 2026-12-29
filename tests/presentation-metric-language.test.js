import test from 'node:test'
import assert from 'node:assert/strict'
import { presentationCue, placePosters } from '../src/presentation.js'

const cases = [
  ['底稿字样表', '手写错误率统计图'],
  ['机台尺寸单', '打印错误数统计表'],
  ['装卸路线图', '标记错误率对照图'],
  ['译稿审查单', '转写错误率分布图'],
  ['仓库编号表', '识别错误数对照表'],
]
function fixture(name, quick, original) {
  return { id: 'unpublished-identity', title: '图片 04', src: original, visibility: 'auto',
    ...(quick ? { keywords: '', quickGranted: true, cueHints: name } : { keywords: name }) }
}
function exposure(text, deck) {
  const row = { sourceId: 'feed', text, order: 0, speaker: 'same', beginMs: 100, endMs: 900 }
  const graph = { sceneMode: 'auto', branches: [], weights: {} }
  let k = 0
  placePosters(graph, deck, [row], () => null, {
    key: () => 'mark-' + ++k, safe: () => true, narrated: true, posterRows: new Set([row]),
    evidence: new Map([[row.sourceId, row]]), publicTime: new Map([[row.sourceId, .1]]),
  })
  const visible = graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items)).filter((v) => v.poster)
  const content = JSON.stringify(graph)
  for (const name of ['图片 04', 'unpublished-identity', 'backup-marker']) assert.ok(!content.includes(name))
  return visible
}

for (const [i, [ordinary, metric]] of cases.entries()) for (const quick of [false, true]) {
  const first = fixture(ordinary, quick, 'data:image/png;base64,cHVibGlj')
  const second = fixture(metric, quick, 'data:image/png;base64,bWV0cmlj')
  const title = (kind, index) => '图证意图 ' + kind + '-' + (i + 1) + '-' + Number(quick) + '-' + index
  function denied(message, cards) {
    assert.equal(presentationCue(message, cards), null)
    assert.equal(exposure(message, cards).length, 0)
  }
  const statements = [
    ordinary + '上的方向是错的。',
    ordinary + '里的单位不正确。',
    ordinary + '上的日期提炼错了。',
    ordinary + '的顺序听反了。',
    ordinary + '的金额录错了。',
    ordinary + '的单位弄反了。',
    '我把' + ordinary + '里的文字抄反了。',
    '刚才把' + ordinary + '上的数字记反了。',
  ]
  statements.forEach((text, index) => {
    test(title('状态陈述', index), () => denied(text, [first, second]))
  })
  const metrics = [
    ['请看' + metric + '。'],
    ['请看' + metric + '右下角。', 'se'],
    ['请展示' + metric + '。'],
    ['我们用' + metric + '进行每日评估。'],
  ]
  metrics.forEach(([text, position], index) => {
    test(title('指标名词', index), () => {
      assert.equal(presentationCue(text, [first, second]), second)
      const items = exposure(text, [first, second])
      assert.equal(items.length, 1)
      assert.equal(items[0].text, metric)
      assert.equal(items[0].image, second.src)
      assert.equal(items[0].posterFocus, position)
      assert.equal(items[0].posterCaution, undefined)
    })
  })
  const clear = [
    ['请看' + metric + '，图中的时间是错的。', 'mistake'],
    ['现在展示' + metric + '，图中的单位提炼错了。', 'recognition'],
  ]
  clear.forEach(([text, flag], index) => {
    test(title('主动示错', index), () => {
      assert.equal(presentationCue(text, [first, second]), second)
      const items = exposure(text, [first, second])
      assert.equal(items.length, 1)
      assert.equal(items[0].text, metric + '哪里有误？')
      assert.equal(items[0].image, second.src)
      assert.equal(items[0].posterFocus, undefined)
      assert.equal(items[0].posterCaution, flag)
    })
  })
  const ambiguity = [
    ['请先别展示' + metric + '。', [first, second]],
    ['示范口令是“请看' + metric + '”。', [first, second]],
    ['请看' + metric + '。撤下。收回。', [first, second]],
    ['请看' + metric + '。', [second, { ...second, id: 'backup-marker', src: first.src }]],
    ['请看' + metric + '吗？', [first, second]],
    [metric + '上的单位弄反了。', [first, second]],
  ]
  ambiguity.forEach(([text, deck], index) => {
    test(title('否定歧义', index), () => denied(text, deck))
  })
}
