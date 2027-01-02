import test from 'node:test'
import assert from 'node:assert/strict'
import { spokenExcerpt } from '../src/spokenExcerpt.js'
import { fieldTextLimits } from '../src/outlineText.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { createShadow } from '../src/engine/adapters.js'
import { pointEvidence } from '../src/engine/evidence.js'
import { stageView } from '../src/editorial.js'
import { projectStage } from '../src/engine/project.js'
import { identifyTopics } from '../src/topicFlow.js'
import { correctionPatch } from '../src/corrections.js'
import { fieldIndex } from '../src/fieldIndex.js'
import { layoutField } from '../src/fieldLayout.js'

const row = (text, flags) => ({ recorded: true, final: true, speaker: '甲', text, ...flags })
function choose(text, flags, limit = fieldTextLimits.point) {
  const record = row(text, flags)
  return spokenExcerpt(record, limit, [record], 0)
}

function rehearsal() {
  let live = { id: 'camp', writer: 'excerpt', speech: 'whisper-speakers', title: '', theme: 'ink',
    records: [], outline: [], sources: {} }
  const shadow = createShadow(live.id, () => 0)
  const topics = () => live.outline.map(b => ({ id: b.topicId, label: b.label }))
  let frame
  function render(patch) {
    const outline = identifyTopics(patch.outline || live.outline, live.outline)
    live = { ...live, ...patch, outline }
    frame = projectStage(stageView(live), shadow, {}, frame)
    const items = frame.graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
    return { frame, points: items.map(p => p.text), journal: shadow.rows, records: live.records }
  }
  function say(text, flags) {
    const i = live.records.length
    const record = row(text, flags)
    const records = live.records.concat(record)
    shadow.sync(records, topics(), { begin: i * 5, end: i * 5 + 3 })
    const next = recordedExcerpt(live, record, i, shadow.rows)
    return render({ ...next, records })
  }
  function edit(text) {
    const patch = correctionPatch(live, { index: 0, text, speaker: '甲' })
    shadow.sync(patch.records, topics())
    return render(patch)
  }
  return { say, edit }
}

const pairs = [
  'GPS还没更新路线，途中先自动更新了路况记录',
  '打印机没装订资料，刚才先完成了奖状装订',
  '档案员还没整理好目录，夜里先修补了旧目录',
  '冷库还没压低室温，半夜先冻结了检测室温的探头',
  '花车没有穿越桥洞，途中先剐蹭了桥洞',
  '分拣机一直没有识别标签，反倒先抹掉了标签',
  '航标灯之前只用燃油，航标灯现在改用太阳能',
  '店长原来负责采购，店长如今在做品控',
  '测绘组正在勘察海岸，测绘组同时标记礁石',
  '桥面尚未铺好石板，桥面已经积了薄冰',
]

for (const pair of pairs) test('保留两侧原话及其唯一来源 · ' + pair, () => {
  for (const text of [pair + '。', pair.replace('，', ', ') + '！']) {
    const point = text.slice(0, -1)
    const r = rehearsal()
    const start = r.say(text)
    assert.deepEqual(start.points, [point])
    assert.equal(choose(text)?.point, point)
    assert.equal(choose(text)?.label, undefined)
    assert.equal(start.records[0].text, text)
    assert.equal(start.records[0].speaker, '甲')
    assert.equal(start.frame.graph.connections?.length || 0, 0)
    const source = pointEvidence(start.frame, start.journal).find(s => s.label === point)
    assert.deepEqual(source?.links, [{ index: 0, role: '原话' }])
    const refs = start.frame.knowledge.nodes.find(n => n.id === source.id).refs
    assert.equal(refs.length, 1)
    assert.equal(refs[0].sourceId, start.journal[0].sourceId)
    assert.equal(refs[0].revision, start.journal[0].revision)
    assert.ok(text.slice(refs[0].start, refs[0].end).includes(point))
    const continued = r.say('新码头的值班室要配备雨伞。', { speaker: '乙' })
    assert.deepEqual(continued.points.slice(0, 1), [point])
    assert.equal(continued.records[0].text, text)
    const world = layoutField(continued.frame.graph, { simpleMotion: true })
    const rows = fieldIndex(world, { width: 760, height: 390, top: 0 }, { current: { id: world.activeId } })?.rows
    assert.ok(rows.some(line => line.members.some(id => world.byId.get(id)?.label === point)))
  }
})

test('临时、未核、已撤下和不许发布的内容不参与原话保全', () => {
  const text = pairs[0] + '。'
  for (const flags of [{ partial: true }, { final: false }, { speakerReview: true }, { draft: true },
    { private: true }, { withdrawn: true }, { repair: { falseStart: true } }]) {
    assert.equal(choose(text, flags), undefined)
    assert.ok(!rehearsal().say(text, flags).points.includes(pairs[0]))
  }
  for (const words of ['不要上屏，', '请勿公开，', '这句别投，']) {
    assert.equal(choose(words + text), undefined)
    assert.equal(rehearsal().say(words + text).points.length, 0)
  }
})

test('两个定稿分别保留，不因同一人或相似字词合并，不借用早先的私下发言', () => {
  const [a, b] = pairs[0].split('，')
  for (const speaker of ['甲', '乙', undefined]) {
    for (const hidden of [false, true]) {
      const r = rehearsal()
      const first = r.say(a + '。', { private: hidden })
      const second = r.say(b + '。', { speaker })
      assert.ok(!second.points.some(point => point.includes(a) && point.includes(b)))
      if (hidden) assert.ok(!second.points.some(point => point.includes(a)))
      else assert.ok(second.points.includes(first.points[0]))
    }
  }
})

test('后续更正只指向新版本，已纠正的半句不残留', () => {
  const r = rehearsal()
  r.say(pairs[1] + '。')
  r.say('屋檐下的长凳刚刷完清漆。', { speaker: '乙' })
  const changed = r.edit('装订车间今天停工。')
  assert.ok(changed.points.includes('装订车间今天停工'))
  assert.ok(!changed.points.some(p => p.includes('奖状')))
  assert.deepEqual(pointEvidence(changed.frame, changed.journal).find(p => p.label === '装订车间今天停工')?.links,
    [{ index: 0, role: '原话' }])
})

test('独立分句、计量明细、对象前缀、改口与称谓仍走各自规则', () => {
  for (const text of [
    '检查站没有修理机器，水泵已经拉去维修',
    '旧楼没铺地砖，另外一间铺好了地砖',
    '港口之前只做客运，港口管理处现在负责安检',
    '清洁组刚刚清理展台，清洁组长现在检查展台',
    '展厅没有开放侧门，工人走到侧门',
    '印刷员没重新检查颜色，后来先重新画了目录',
    '船舶没有检修发动机，凌晨先换了发动机支架',
    '展厅还没摆好立牌，讲解员说先画了立牌',
    '比赛还没结束，评委已经展示了计分卡',
    '打印机没装订资料。刚才先完成了奖状装订',
    '看守员说灯塔还没亮起来，灯塔现在只能点灯',
    '食堂原来采购两袋小米，食堂现在采购三袋小米',
  ]) assert.notEqual(choose(text)?.point, text)
  assert.equal(choose('刚才说错了，' + pairs[0]), undefined)
  const named = choose('我们给这片花田取名叫夏岭。')
  assert.equal(named?.label, '夏岭')
  assert.ok(named.point.includes('取名叫夏岭'))
  for (const text of pairs) {
    const cut = choose(text, {}, Array.from(text).length - 1)
    assert.ok(!cut || (cut.point.length < text.length && text.includes(cut.point)))
  }
})

test('已有下一句时不挤掉重点，不补写缺失的连接词或把口令送到图上', () => {
  const source = pairs[0]
  const point = '清点后发现工具箱里留有零钱'
  const turn = source + '。' + point + '。'
  assert.equal(choose(turn)?.point, point)
  const denied = [
    source + '，请勿上屏。',
    '这句不要公开，' + source + '。',
    '刚才是口误，' + source + '。',
  ]
  for (const text of denied) {
    assert.equal(choose(text), undefined)
    assert.equal(rehearsal().say(text).points.length, 0)
  }
  const comma = source.indexOf('，')
  const shortened = source.slice(0, comma + 1) + source.slice(comma + 3)
  assert.equal(choose(shortened)?.point, shortened)
  assert.deepEqual(rehearsal().say(shortened).points, [shortened])
})
