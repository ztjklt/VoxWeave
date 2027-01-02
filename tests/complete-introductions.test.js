import test from 'node:test'
import assert from 'node:assert/strict'
import { spokenExcerpt } from '../src/spokenExcerpt.js'
import { fieldTextLimits } from '../src/outlineText.js'
import { createShadow } from '../src/engine/adapters.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { pointEvidence } from '../src/engine/evidence.js'
import { stageView } from '../src/editorial.js'
import { projectStage } from '../src/engine/project.js'
import { identifyTopics } from '../src/topicFlow.js'
import { layoutField } from '../src/fieldLayout.js'
import { fieldIndex } from '../src/fieldIndex.js'

const excerpt = (text, flags, limit = fieldTextLimits.point) =>
  spokenExcerpt({ text, recorded: true, speaker: '发言人1', ...flags }, limit)

// Use the public graph and directory, not the private transcript as a proxy.
function recording() {
  let live = { id: 'desk', writer: 'excerpt', speech: 'whisper-speakers', theme: 'ink',
    title: '', records: [], outline: [], sources: {} }
  const shadow = createShadow(live.id, () => 0)
  let frame
  function say(text, flags = {}) {
    const n = live.records.length
    const item = { speaker: '发言人1', recorded: true, text, ...flags }
    const records = [...live.records, item]
    shadow.sync(records, live.outline.map(b => ({ id: b.topicId, label: b.label })), { begin: n * 4, end: n * 4 + 3 })
    const next = recordedExcerpt(live, item, n, shadow.rows)
    live = { ...live, records, outline: identifyTopics(next.outline, live.outline), sources: next.sources }
    frame = projectStage(stageView(live), shadow, {}, frame)
  }
  function result() {
    const world = layoutField(frame.graph, { simpleMotion: true })
    const rows = fieldIndex(world, { width: 760, height: 390, top: 0 }, { current: { id: world.activeId } })?.rows || []
    const items = frame.graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
    return {
      items, points: items.map(p => p.text),
      directory: rows.map(row => ({ ...row, entries: row.members.map(id => world.byId.get(id).label) })),
      evidence: pointEvidence(frame, shadow.rows),
      sources: frame.knowledge.nodes,
      rows: shadow.rows,
      records: live.records,
    }
  }
  return { say, result }
}

// On the unmodified selector the first sample retained only the lead,
// “检票的时候我发现”. The actual object must survive the public pipeline.
const samples = [
  '检票的时候我发现，座次是按颜色分的。',
  '冲洗完照片才发觉，底片左右颠倒了。',
  '复查时我们意识到，墙纸是横向铺的。',
  '门房注意到，出口标志在立柱背面。',
  '实验记录显示，上层液体只在低温下浑浊。',
  '复盘以后我认为，难处在于发音的轻重。',
  '装订员提醒我，页边只留三毫米。',
  '场务员说，彩排还没有结束。',
  '我们只是怀疑，气泡来自模具表面。',
  '我原来以为，展馆每天都开放。',
  '图书馆员表示，这套装置叫做归舟。',
  '材料检测表明，本批次的误差最多为百分之二。',
  '几次回听才听出来，尾音并没有变高。',
  '复测后我才知道，褪色的是旧样布。',
  '编舞老师写道，“开场只有一束顶光。”',
  '跑到坡顶终于看清楚, 河面上只有三只白鹭。',
]
for (const text of samples) test('保留完整的引子、来源与实质 · ' + text, () => {
  const point = text.replace(/。$/u, '')
  const part = excerpt(text)
  assert.equal(part?.point, point)
  assert.equal(part?.label, undefined)
  const r = recording()
  r.say(text)
  r.say('拱廊内的长凳已经移到西侧。', { speaker: '发言人2' })
  r.say('仓库外墙的灯具今天需要检修。', { speaker: '发言人3' })
  const actual = r.result()
  assert.equal(actual.records[0].text, text)
  assert.equal(actual.points[0], point)
  const [head] = actual.directory
  // A named topic can own a directory entry. Whichever entry is selected,
  // it must target the original point and preserve the actual citation.
  assert.ok(head.entries.includes(point))
  if (head.quote) assert.equal(head.label, point)
  else assert.ok(head.subject && point.includes(head.label))
  const source = actual.evidence.find(entry => entry.label === point)
  assert.deepEqual(source?.links, [{ index: 0, role: '原话' }])
  const refs = actual.sources.find(n => n.id === source.id).refs
  const [row] = actual.rows
  assert.equal(refs.length, 1)
  assert.equal(refs[0].sourceId, row.sourceId)
  assert.equal(refs[0].revision, row.revision)
  assert.ok(text.slice(refs[0].start, refs[0].end).includes(point))
  if (/场务员说|图书馆员表示|编舞老师写道/u.test(text)) assert.equal(actual.items[0].role, 'reported')
})

test('过界一字也不能单独发布引子、引述中的断言或受限金额', () => {
  for (const text of samples) {
    const point = text.replace(/。$/u, '')
    const limit = Array.from(point).length
    assert.equal(excerpt(text, {}, limit)?.point, point, text)
    assert.equal(excerpt(text, {}, limit - 1), undefined, text)
  }
})

test('命名、私密、撤回、不完整和身份待核沿用原有边界', () => {
  const text = '档案员指出，这种工艺称为环刻。'
  for (const held of [{ private: true }, { withdrawn: true }, { draft: true }, { partial: true },
    { speakerReview: 'short' }, { final: false }]) assert.equal(excerpt(text, held), undefined)
  for (const prefix of ['请勿展示，', '更正一下，', '保密，', '撤回，']) assert.equal(excerpt(prefix + text), undefined)
  assert.equal(excerpt('这套装置叫做折光环。')?.label, '折光环')
  assert.equal(excerpt('校外导师指出，这种工艺称为环刻。')?.label, undefined)
  assert.equal(excerpt('检测过后才发现，'), undefined)
  assert.equal(excerpt('我们逐项复查后发现，这个装置被称为。'), undefined)
})

test('不可把另一人的话接成同一次发现', () => {
  const s = recording()
  s.say('测量员注意到，')
  s.say('河道拐弯处的浅滩已经消失。', { speaker: '发言人2' })
  const { points, evidence } = s.result()
  assert.deepEqual(points, ['河道拐弯处的浅滩已经消失'])
  assert.deepEqual(evidence[0].links.map(link => link.index), [1])
})

test('另取八种话题，保留停顿后的原始范围、归属和语气', () => {
  for (const text of [
    '联络员回应称：配送不会涨价。',
    '我不确定，航班能否在周一恢复？',
    '教练告诉我们，开放日只接待提前报名的家庭。',
    '会计估计，整修的开销不超过 2,300 元。',
    '拍卖行写道：「封存后再开箱！」',
    '我们听见，楼上有人唱戏。',
    '回程时我怀疑，指南针指的方向反了。',
    '我先前并不知道，旧版图纸尚未销毁。',
  ]) {
    const r = recording()
    r.say(text)
    const { items, evidence } = r.result()
    const point = text.replace(/。$/u, '')
    assert.equal(excerpt(text)?.point, point)
    assert.deepEqual(items.map(p => p.text), [point])
    assert.deepEqual(evidence[0].links.map(link => link.index), [0])
    if (text.endsWith('？')) assert.equal(items[0].role, 'question')
    if (/回应称|写道/u.test(text)) assert.equal(items[0].role, 'reported')
  }
})

test('超长转述不去掉来源，另一句可以独立保留', () => {
  const long = '检修员指出，尚未完成上个月临时管线铺设以后最后一次防水检查的机房已经通过验收并且开始试运行。'
  const independent = '大家在另一栋楼集合'
  assert.ok(Array.from(long).length > fieldTextLimits.point)
  assert.equal(excerpt(long), undefined)
  assert.equal(excerpt(long + independent + '。')?.point, independent)
  const r = recording()
  r.say(long)
  assert.deepEqual(r.result().points, [])
  assert.equal(r.result().records[0].text, long)
})

test('引述未结束、跨行和只带语气词不释放内部说法', () => {
  for (const text of ['经理表示，“双方应立即解除合同。', '看护员指出：「可以离开。\n明天不用来。」', '社员提到，嗯，那个。'])
    assert.equal(excerpt(text), undefined, text)
})

test('待核结果仍整条留在本机', () => {
  assert.equal(excerpt('裁判说，比赛结果还没确认'), undefined)
})

for (const point of [
  '裁判说，比赛不会延期',
  '有位师傅说“为什么要换齿轮？已经修好了。”',
  '邮差说，“通知是错印的。”',
  '我在想，今天真的需要排练吗？',
  '商会答复，旧版收据仍然有效',
  '我最后的结论是，只有前排的座位受影响',
  '刚开始我听说，围栏已经修好',
  '没有人能证实，这份草案已经通过',
]) test('非固定称谓、提问和多句引语保留完整说法 · ' + point, () => {
  assert.equal(excerpt(point)?.point, point, point)
  assert.equal(excerpt(point, {}, Array.from(point).length - 1), undefined)
  const r = recording()
  r.say(point)
  assert.deepEqual(r.result().points, [point])
})

test('引语中的句号不截掉说明，也不能把不同的说法混为一条', () => {
  const point = '我说：“说明书漏印了一页。”'
  assert.equal(excerpt(point)?.point, point)
  assert.equal(excerpt('我说：“说明书漏印了一页。'), undefined)
  const independent = '挖掘队刚刚有了新的发现'
  assert.equal(excerpt(independent)?.point, independent)
  assert.equal(excerpt('举例来说，这套装置叫做折光环。')?.label, '折光环')
  const intro = '我看到，外墙的遮雨篷已经收起'
  assert.equal(excerpt('嗯。' + intro + '。谢谢大家。')?.point, intro)
})

test('私密和未定的原话不能出现在公开点、目录或来源中', () => {
  for (const flags of [{ private: true }, { withdrawn: true }, { speakerReview: 'uncertain' },
    { final: false }, { draft: true }, { partial: true }]) {
    const r = recording()
    r.say('裁缝指出，需要给蓝色外套更换纽扣。', flags)
    r.say('窑炉明早重新升温。', { speaker: '发言人2' })
    r.say('展架已经移到一楼。', { speaker: '发言人3' })
    const { points, directory, evidence } = r.result()
    assert.ok(points.every(p => !/外套|纽扣|裁缝/u.test(p)))
    assert.ok(directory.every(h => !/外套|纽扣|裁缝/u.test(h.label)))
    assert.ok(evidence.every(p => !p.links.some(link => link.index === 0)))
  }
})
