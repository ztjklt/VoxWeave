import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { pointEvidence } from '../src/engine/evidence.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'
import { correctionPatch } from '../src/corrections.js'
import { identifyTopics } from '../src/topicFlow.js'
import { layoutField } from '../src/fieldLayout.js'
import { fieldIndex } from '../src/fieldIndex.js'

const harbour = [
  '试航前要把艇身的旧漆刮干净。', '岸上的木桩要重新包上桐油布。', '潮水上涨之后码头会变得很滑。',
  '港口巡逻船每隔两小时靠岸一次。', '气象台每天早上发布近海风力。', '领航员会在傍晚时分交接值班记录。',
  '救援队今天要重新检查水下绳索。', '浮标的锚链每月要打捞上来涂油。', '沙洲附近还要安排专人观测水位。',
  '仓库里新到的缆绳暂时不能出库。', '船长出海之前还要确认燃油总量。', '船舱里面的通风设备已经更换完毕。',
]
const greenhouse = [
  '嗯。花棚里的排风机已经更换。', '因为沿墙的风道已经疏通。', '所以棚内温度开始下降。',
  '不过湿度计还要重新校准。', '随后工人会调整喷头高度。', '最后一排幼苗已经移入阴棚。',
]
const theatre = [
  '我们讨论舞台吊杆。', '舞台吊杆已经完成检修。', '我们讨论换幕时间。',
  '换幕时间已经缩短。', '回到舞台吊杆，备件已经全部入库。', '舞台吊杆还要增加夜间巡检。',
]
const pottery = [
  '库房里的样片全部完成登记。', '第一批瓷片已经送进窑室。', '技师会在下午查看温度。',
  '等温记录已经留在交接台。', '质检员要复查蓝釉表面。', '展柜内的照明已经调暗。',
]

function recorder(options = {}) {
  let live = { id: 'local', writer: 'excerpt', speech: 'whisper-speakers', title: '', theme: 'ink',
    records: [], outline: [], sources: {}, ...options }
  const shadow = createShadow(live.id, () => 0)
  const topics = () => live.outline.map(b => ({ id: b.topicId, label: b.label }))
  let frame
  function update(patch) {
    if (patch.records) shadow.sync(patch.records, topics())
    const outline = patch.outline ? identifyTopics(patch.outline, live.outline) : live.outline
    live = { ...live, ...patch, outline }
    frame = projectStage(stageView(live), shadow, {}, frame)
  }
  function say(text, flags = {}) {
    const i = live.records.length
    const item = { speaker: '发言人1', recorded: true, text, ...flags }
    const records = [...live.records, item]
    shadow.sync(records, topics(), { begin: 3 * i, end: 3 * i + 3 })
    const next = recordedExcerpt(live, item, i, shadow.rows)
    update({ outline: next.outline, sources: next.sources, records,
      ...(next.spokenEdits && { spokenEdits: next.spokenEdits }) })
  }
  function edit(index, text) {
    update(correctionPatch(live, { index, text, speaker: live.records[index].speaker }))
  }
  function graph() {
    return frame.graph.branches.map(b => [b.label, b.groups.flatMap(g => g.items.map(p => p.text))])
  }
  function directory() {
    const world = layoutField(frame.graph, { simpleMotion: true })
    return fieldIndex(world, { width: 872, height: 510, top: 0 },
      { current: { id: world.activeId } })?.rows.map(r => r.label) || []
  }
  return { say, edit, update, graph, directory, shadow, get live() { return live }, get frame() { return frame } }
}
function present(items, width) {
  const s = recorder()
  for (let i = 0; i < items.length; i += width)
    s.say(items.slice(i, i + width).join(''), items === pottery && i >= 2 && i < 4 ? { speaker: '发言人2' } : {})
  assert.equal(s.live.records.map(r => r.text).join(''), items.join(''))
  return s
}

for (const [name, items, width] of [
  ['临港筹备两句', harbour, 2], ['临港筹备三句', harbour, 3],
  ['温室的引子、因果、转折和承前', greenhouse, 2],
  ['剧场的明确命名与回访', theatre, 2], ['制陶的不同人插话', pottery, 2],
]) test(name + ' · 改切句不改公开分支或目录', () => {
  const singles = present(items, 1), paired = present(items, width)
  assert.equal(paired.live.records.length, Math.ceil(items.length / width))
  assert.equal(paired.graph().length, singles.graph().length)
  assert.deepEqual(paired.directory(), singles.directory())
  assert.deepEqual(paired.graph(), singles.graph())
  for (const b of paired.live.outline) {
    const refs = paired.live.sources[b.label]
    assert.equal(refs.length, new Set(refs).size)
    assert.equal(new Set(refs.map(i => paired.live.records[i].speaker)).size, 1)
    assert.deepEqual([...new Set(b.pointSources)], refs)
  }
})

test('逐点范围在同一源当前版本上唯一、可查、不重叠，公开图不含证据句柄', () => {
  const s = present(harbour, 2), words = s.frame.knowledge.nodes.filter(n => n.owner)
  assert.equal(words.length, harbour.length)
  const evidence = pointEvidence(s.frame, s.shadow.rows)
  const checked = new Map()
  for (const node of words) {
    assert.equal(node.refs.length, 1)
    const [ref] = node.refs
    const link = evidence.find(p => p.label === node.label)
    assert.equal(link.links.length, 1)
    const i = link.links[0].index
    const source = s.shadow.rows[i]
    assert.equal(source.sourceId, ref.sourceId)
    assert.equal(source.revision, ref.revision)
    assert.equal(source.text.slice(ref.start, ref.end), node.label)
    assert.equal(source.text.indexOf(node.label), source.text.lastIndexOf(node.label))
    for (const other of checked.get(i) || []) assert.ok(other.end <= ref.start || ref.end <= other.start)
    checked.set(i, [...(checked.get(i) || []), ref])
  }
  assert.doesNotMatch(JSON.stringify(s.frame.graph), /sourceId|pointSources|发言人1/)
  // The graph owns a public sequence number. A point must not carry its journal revision.
  assert.doesNotMatch(JSON.stringify(s.frame.graph.branches), /revision/)
})

test('跨普通分支的同一条定稿撤回后，图、目录和图片均不留下任何一句', () => {
  const s = present(harbour.slice(0, 4), 2)
  assert.equal(s.graph().length, 2)
  const targets = harbour.slice(2, 4).map(t => t.slice(0, -1))
  const photos = Object.fromEntries(s.live.outline.map((b, i) => [b.label,
    { src: '/art/source-photo-' + i + '.png', anchor: targets[i] }]))
  s.update({ photos })
  assert.match(JSON.stringify(s.frame.graph), /source-photo-/)
  s.say('撤回上一句。')
  assert.ok(s.frame.blocked.has(1))
  assert.doesNotMatch(JSON.stringify([s.frame.graph, s.directory(), s.frame.fallback.photos]), /潮水上涨|港口巡逻|source-photo-/)
})

function twoBranches() {
  const s = present(harbour.slice(0, 4), 2)
  s.update({ photos: Object.fromEntries(s.live.outline.map((b, i) => [b.label,
    { src: '/art/source-photo-' + i + '.png', anchor: b.points.at(-1) }])) })
  assert.match(JSON.stringify(s.frame.graph), /source-photo-0/)
  assert.match(JSON.stringify(s.frame.graph), /source-photo-1/)
  return s
}
function noPrevious(s) {
  assert.doesNotMatch(JSON.stringify([s.frame.graph, s.directory(), s.frame.fallback.photos]),
    /潮水上涨|港口巡逻|source-photo-/)
}

test('当前行完整替换后重新验收，不能把旧图片或旧原句转交给新内容', () => {
  const s = twoBranches()
  s.edit(1, '新一批样片已经抵达。现场需要再次核对批号。')
  noPrevious(s)
  const board = JSON.stringify(s.graph())
  assert.match(board, /核对批号/)
  assert.match(board, /艇身的旧漆/)
  assert.match(board, /桐油布/)
  assert.equal(s.live.records.length, 2)
})

test('局部文字修改保留另一条独立原话，不沿用旧证据范围', () => {
  const s = twoBranches()
  s.edit(1, '潮水上涨之后栈桥会变滑。港口巡逻船每隔两小时靠岸一次。')
  assert.doesNotMatch(JSON.stringify(s.frame.graph), /潮水上涨之后码头|source-photo-0/)
  assert.match(JSON.stringify(s.frame.graph), /栈桥/)
  assert.match(JSON.stringify(s.frame.graph), /港口巡逻/)
  assert.match(JSON.stringify(s.frame.graph), /source-photo-1/)
  const refs = s.frame.knowledge.nodes.filter(n => n.owner).flatMap(n => n.refs)
    .filter(ref => ref.sourceId === s.shadow.rows[1].sourceId)
  assert.ok(refs.length > 0 && refs.every(ref => ref.revision === 2))
})

test('更新先于提纲时，旧提纲不能用新版原声重新背书', () => {
  const s = twoBranches()
  const next = { ...s.live.records[1], text: '试剂颜色已经核对完成。' }
  s.update({ records: [s.live.records[0], next] })
  noPrevious(s)
  assert.ok(s.frame.blocked.has(1))
})

test('被否认的原话仍是字面子串，原图不能继续展示，另一句和它的图保持原位', () => {
  const s = twoBranches()
  s.edit(1, '我没说，' + harbour.slice(2, 4).join(''))
  const board = JSON.stringify(s.frame.graph)
  assert.doesNotMatch(board, /source-photo-0/)
  assert.match(board, /source-photo-1/)
  assert.match(board, /我没说/)
})

test('撤回、隐私变化、待确认声纹等全部撤下两处观点和原图', () => {
  for (const flag of [{ private: true }, { withdrawn: true }, { speakerReview: 'short' }, { gapReview: true },
    { visibility: 'private' }, { captionCheck: true }, { repair: true }, { draft: true }]) {
    const s = twoBranches()
    s.update({ records: [s.live.records[0], { ...s.live.records[1], ...flag }] })
    noPrevious(s)
    assert.ok(s.frame.blocked.has(1))
  }
})

test('整次定稿里有歧义或更正时，不多摘一句，不从疑问、引语或改口扩张标题', () => {
  for (const text of [
    '展览室已经开放。展览室已经开放。',
    '我没说。新船已经完成安全检查。',
    '阅览区已经开放。这个说法不成立。',
    '档案员表示，样本已经归还。展览室已经开放。',
    '质检组已经完成抽检吗？下一组要检查外观。',
    '改口，先前的说法有误。新船已经完成安全检查。',
    '如果后门已经打开。所有观众都能进场。',
  ]) {
    const s = recorder()
    s.say(text)
    assert.ok(s.live.outline.flatMap(b => b.points).length <= 1, text)
    assert.ok(s.frame.knowledge.nodes.flatMap(n => n.refs).every(r => r.start === 0 && r.end === text.length))
  }
})

test('不会用第二句话替待核角色、手工分组或已撤回措辞重新分支', () => {
  for (const flags of [{ speakerReview: 'change' }, { private: true }, { withdrawn: true },
    { replayed: true }, { imported: true }, { partial: true }, { gapReview: true }, { final: false }]) {
    const s = recorder()
    s.say(pottery.slice(0, 2).join(''), flags)
    assert.ok(s.live.outline.flatMap(b => b.points).length <= 1)
  }
  const custom = { label: '我的安排', topicId: 't1', points: ['稍后还有手工排定的展示'] }
  const s = recorder({ corrected: true, outline: [custom] })
  s.say(pottery.slice(0, 2).join(''))
  assert.deepEqual(s.live.outline[0], custom)
  assert.ok(s.live.outline.flatMap(b => b.points).length <= 2)
})

test('撤销整行修改可恢复原文，但旧范围不冒充新版本', () => {
  const s = twoBranches(), original = s.live
  s.edit(1, '场馆已经关闭。管理员需要调整开门时间。')
  s.update(original)
  assert.match(JSON.stringify(s.graph()), /潮水上涨/)
  assert.match(JSON.stringify(s.graph()), /港口巡逻/)
  const revised = s.shadow.rows[1]
  assert.ok(revised.revision > 1)
  const points = s.frame.knowledge.nodes.filter(n => n.owner && n.refs[0].sourceId === revised.sourceId)
  assert.equal(points.length, 2)
  for (const { refs: [r] } of points)
    assert.deepEqual([r.revision, r.start, r.end], [revised.revision, 0, revised.text.length])
})

test('重开后整行修改不能使两张旧图改投新内容', () => {
  const original = structuredClone(twoBranches().live)
  const s = recorder()
  s.update(original)
  assert.equal(s.graph().length, 2)
  s.edit(1, '新一批样片已经抵达。现场需要再次核对批号。')
  noPrevious(s)
  assert.match(JSON.stringify(s.graph()), /桐油布/)
})

test('名词短语、不完整的引子、短促呼吁均不能自动多摘一个点', () => {
  for (const first of ['检测区旁边的大门。', '我们接下来将要讨论的问题。', '请各位保存截图。', '还有需要确认的。']) {
    const s = recorder()
    s.say(first + '展览室已经重新开放。')
    assert.ok(s.live.outline.flatMap(b => b.points).length <= 1, first)
  }
})

test('数值与待核命令沿用原有校对通道，不把旧金额另挂成附加点', () => {
  for (const text of [
    '仓库今天已经发出32件。码头今日已经收到26件。',
    '调研组已招收三十五人。阅览室已经订好纸张。',
    '报销金额已经调整为七百元。办公室明天需要再次核对。',
  ]) {
    const s = recorder()
    s.say(text)
    assert.ok(s.live.outline.flatMap(b => b.points).length <= 1, text)
  }
})

test('独立两句需要可证实的边界，不按长度强行切开连续原话', () => {
  const s = recorder()
  const text = '风速仪已经重新校准风标每月会送检一次隔壁的观测站已经点亮信号灯'
  s.say(text)
  assert.equal(s.live.records[0].text, text)
  assert.ok(s.live.outline.flatMap(b => b.points).length <= 1)
})

test('插话人不能借用另一人的旧主题，单句引述和无权内容也不能补足后一句', () => {
  const s = recorder()
  s.say('我们讨论海报印刷。')
  s.say('海报印刷已改用厚纸。海报印刷已经更换版式。', { speaker: '发言人2' })
  assert.deepEqual(s.live.outline[0].pointSources, [0])
  for (const [intro, flags] of [['我没说，', {}], ['他说，', {}], ['油罐已经完成加固。', { speakerReview: 'short' }]]) {
    const t = recorder()
    t.say(intro, flags)
    t.say('加固团队已经离场。新仓库今日需要加装灯具。')
    assert.ok(t.live.outline.flatMap(b => b.pointSources || []).filter(i => i === 1).length <= 1)
  }
})
