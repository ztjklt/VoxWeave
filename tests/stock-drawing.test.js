import assert from 'node:assert/strict'
import test from 'node:test'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { planField } from '../src/engine/plan.js'
import { projectStage } from '../src/engine/project.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { fieldIllustrations } from '../src/fieldIllustrations.js'
import { plates } from '../src/inkArt.js'
import { inkSubject, playfulInk } from '../src/pen/library.js'
import { stockDrawing } from '../src/pen/stockDrawing.js'
import { identifyTopics } from '../src/topicFlow.js'

const label = '桌上有咖啡'
const card = patch => ({
  id: 'cup', kind: 'note', panel: true, role: 'claim',
  label, image: plates.coffee, autoPhoto: true, ...patch,
})
const blockers = cases => assert.deepEqual(
  Object.keys(cases).filter(key => stockDrawing(card(cases[key])) !== undefined), [],
)
const flags = keys => Object.fromEntries(keys.map(key => [key, { [key]: true }]))

// A real spoken-excerpt projection, with an in-memory synthetic final only.
function speech(text) {
  const session = {
    id: 'sample', title: '', writer: 'excerpt', speech: 'whisper', outline: [],
    records: [], photos: {}, sources: {}, theme: 'ink', sceneMode: 'talk',
    autoArt: true, allowUpload: false, canvasFill: { photoMode: 'none', generate: false },
  }
  const shadow = createShadow(session.id, () => 0)
  const record = { text, recorded: true, at: '00:00', to: '00:04' }
  const records = [record]
  shadow.sync(records)
  const next = recordedExcerpt(session, record, 0, shadow.rows)
  const live = { ...session, ...next, outline: identifyTopics(next.outline), records }
  let previous, plan, stable
  return (patch = {}) => {
    const stage = stageView({ ...live, ...patch })
    shadow.sync(stage.records)
    previous = projectStage(stage, shadow, {}, previous)
    plan = planField(previous.graph, plan, null, { sessionId: live.id })
    stable = stabilizeField(plan.graph, stable)
    const world = layoutField(stable, { simpleMotion: true })
    return { notes: world.nodes.filter(n => n.kind === 'note'), stage }
  }
}

const line = '我们坐在阳光洒满的长廊里细细品尝刚刚从山里带来的咖啡散发的烘烤香气。'
test('自动选图经过摘录、投影、布局后仍能画同一主题，原图、文字和排版不变', () => {
  for (const [text, id] of [[line, 'coffee'], ['旁边就是热闹的夜市。', 'market']]) {
    const { notes } = speech(text)()
    const point = notes.find(n => n.image === plates[id])
    assert.ok(point, '自动印刷图需实际保留到布局后')
    assert.equal(point.autoPhoto, true)
    assert.equal(point.penKey, undefined)
    assert.equal(point.visual, 'image')
    const before = structuredClone(notes)
    assert.equal(stockDrawing(point), id)
    assert.deepEqual(notes, before)
  }
})

test('摘录已把短句交给 penKey 时不再换第二张图', () => {
  const { notes } = speech('沿着窗边的长桌往前走，柔和的阳光穿过树叶，映在刚刚端上来的这杯咖啡上。')()
  const point = notes.find(n => n.penKey === 'coffee')
  assert.ok(point)
  assert.equal(point.image, undefined)
  assert.equal(stockDrawing(point), undefined)
})

test('摘录切到同地址的手选原图、撤回或转私密后，上一版自动笔触不随投影恢复', () => {
  for (const restriction of [{ withdrawn: true }, { private: true }]) {
    const project = speech(line)
    const { stage, notes } = project()
    const topic = stage.outline[0].label
    const chosen = stage.photos[topic]
    assert.equal(chosen.automatic, true)
    assert.equal(stockDrawing(notes[0]), 'coffee')
    const photos = { [topic]: { src: chosen.src, anchor: chosen.anchor } }
    const manual = project({ photos }).notes[0]
    assert.equal(manual.id, notes[0].id)
    assert.equal(manual.image, chosen.src)
    assert.equal(manual.autoPhoto, undefined)
    assert.equal(stockDrawing(manual), undefined)
    const records = [{ ...stage.records[0], ...restriction }]
    const after = project({ records, photos: stage.photos })
    assert.equal(after.notes.some(n => n.image || n.penKey || stockDrawing(n)), false)
  }
})

test('仅选择原印刷图对应的非表情手绘，保留自然口语里的“一”', () => {
  for (const [id, role, text] of [
    ['coffee', 'claim', '我端起一杯咖啡'],
    ['cat', 'observation', '一只小猫在伸懒腰'],
    ['bike', 'example', '窗边停着一辆自行车'],
    ['market', 'claim', '我在夜市逛了一圈'],
  ]) {
    assert.ok(inkSubject(id))
    assert.equal(playfulInk(id), false)
    assert.equal(stockDrawing(card({ role, label: text, text, image: plates[id] })), id)
  }
})

test('自动标记缺失、人工指定、候选、审批、来源署名和生成结果均保留原件', () => {
  blockers({
    noFlag: { autoPhoto: undefined }, wrongFlag: { autoPhoto: 1 }, picked: { autoPhoto: false },
    unlisted: { image: plates.coffee + '?v=1' }, pixels: { image: 'data:image/png;base64,AA==' },
    ...flags(['manual','manualPhoto','candidate','approved','reviewed','visuallyChecked','generated']),
    owner: { generatedBy: 'gemini' }, credited: { credit: '本地作者' }, license: { license: 'CC0' },
    author: { author: '作者' }, sourced: { source: '原作' }, textOnly: { textOnly: true },
  })
})

test('非公开、撤销、复核中、禁用情绪或严肃标志均优先于残留的自动标记', () => {
  blockers({
    ...flags(['private','withdrawn','hidden','removed','revoked','masked','redacted','suppressed',
      'partial','provisional','draft','verifiedShort','speakerReview','gapReview','captionCheck',
      'repair','checking','unverified','review','needsReview','summaryReview',
      'paperSober','paperQuiet','paperProof','paperBlank']),
    ...Object.fromEntries(['public','visible','allowed','allowArt','final','reactions','speakerReactions']
      .map(key => [key, { [key]: false }])),
    status: { status: 'withdrawn' }, privateText: { text: '仅供内部，' + label },
    hiddenView: { visibility: 'private' }, manualView: { visibility: 'manual' },
    staleText: { text: '桌上有茶' }, detail: { detail: {} },
  })
})

test('专属构图、旁白和表情不得叠进普通手绘', () => {
  blockers({
    ...flags(['opening','banner','poster','hasNotes','mark','listPart','formula','variable',
      'annotation','sceneLabel','actorId','performance','cover','collection','penKey','paired',
      'aside','feeling','mood','dictatedName']),
    category: { category: 'aside' }, comment: { role: 'aside' }, question: { role: 'question' },
    metric: { visual: 'series' }, pendingLabel: { visualLabel: '问题' },
    visual: { visual: 'art' }, panel: { panel: false }, kind: { kind: 'core' },
  })
})

test('标题、借词、词义冲突和旧图主题错配不能变成现场特写', () => {
  blockers({
    book: { label: '这本书题为《咖啡》' },
    title: { label: '昨天读了《咖啡》' },
    other: { label: '窗边停着自行车' },
    named: { label: '墙上有咖啡色的纹样' },
    toy: { image: plates.cat, label: '书架上摆着小猫玩偶' },
    lane: { image: plates.bike, label: '里面是单车道' },
    cropped: { label: '窗边有小猫', image: plates.cat, detail: '窗边有小猫玩偶' },
    nearby: { label: '窗边的桌子', detail: '窗边的桌子上有咖啡' },
    unrelated: { detail: '隔壁放着杯子' },
  })
})

for (const [purpose, prefixes] of [
  ['旁白、转述、提问与纠正', ['旁白：','画外音，','开场后顺便插一句，','题外话，','他说：','是否','刚才说错了，']],
  ['严肃与证据', ['事故现场，','伤者回忆，','这件事需要严肃处理，','实拍照片里，','《事故》一书提到，']],
  ['隐私、未公开和撤回', ['保 密，','涉及个人隐私，','未公开的资料显示，','仅限内部，','私人笔记，',
    '联系人登记了，','不对外展示，','我撤回这句话，','请勿上屏，','off the record，']],
  ['计数、金额、比率与版本号', ['订单号为42，','余量为３瓶，','库存为三箱，','重量为一公斤，',
    '库存为零，','共三包，','水温为七十八度，','进度为三分之一，','余量为一百毫升，',
    '本周共十杯，','价格四十元，','打八折，','占百分之三，','版本为２.０，','差值为−７，','累计壹佰份，']],
]) {
  test(purpose + '在标签或完整原句里都能否决，不能截掉前半句再画', () => {
    const cases = {}
    for (const prefix of prefixes) {
      cases['标签 ' + prefix] = { label: prefix + label }
      cases['原句 ' + prefix] = { detail: prefix + label + '。' }
    }
    blockers(cases)
  })
}

// Use real measured notes, including the contextual veto computed by paperContext.
function layout(item = {}, { heading = '休闲', previous, ...patch } = {}) {
  const point = { id: 'cup', text: line, role: 'claim', cue: 15, image: plates.coffee, autoPhoto: true, ...item }
  const items = previous ? [{ id: 'before', role: 'claim', text: previous }, point] : [point]
  const graph = {
    engineVersion: 2, theme: 'ink', sceneMode: 'talk', narrated: true,
    activeId: 'cup', revision: 1, links: [], ...patch,
    branches: [{ id: 'daily', arc: true, label: heading, groups: [{ id: 'desk', label: '下午', items }] }],
  }
  return layoutField(stabilizeField(graph), { simpleMotion: true }).byId.get('cup')
}

test('布局产生的禁用与严肃上下文即使没有抄到标签也仍有效', () => {
  assert.equal(stockDrawing(layout()), 'coffee')
  const blocked = [
    { heading: '受伤事故' }, { previous: '急救人员赶到现场' },
    { reactions: false }, { speakerReactions: false },
  ].map(context => layout({}, context))
  for (const point of blocked) {
    assert.equal(point.paperQuiet, true)
    assert.equal(point.image, plates.coffee)
  }
  assert.deepEqual(blocked.map(stockDrawing), blocked.map(() => undefined))
})

test('只有自动待补照片保留临时笔触，审批和其他槽均不得换图', () => {
  const leaks = []
  for (const kind of ['photo','illustration']) {
    for (const state of ['pending','fallback','ready','empty','review','unknown']) {
      for (const autoPhoto of [true, false, undefined]) {
        const point = layout({ autoPhoto, artSlot: { kind, state } })
        assert.equal(point.visual, 'art')
        assert.equal(point.artSlot.state, state)
        assert.equal(point.image, plates.coffee)
        if (stockDrawing(point) !== undefined) leaks.push([kind, state, autoPhoto])
        const marked = layout({ autoPhoto, pendingPrint: true, artSlot: { kind, state } })
        assert.equal(stockDrawing(marked),
          kind === 'photo' && state === 'pending' && autoPhoto === undefined ? 'coffee' : undefined)
      }
    }
  }
  assert.deepEqual(leaks, [])
})

test('有来源、候选、人工痕迹或非公开文字的待补槽不能冒充本机自动占位', () => {
  const slot = { kind: 'photo', state: 'pending' }
  const pending = { autoPhoto: undefined, pendingPrint:true, artSlot: slot }
  const point = layout({ ...pending, text: '这里是哈勃空间望远镜', image: plates.space,
    artSlot: { ...slot, wrapAt: 3 } })
  assert.equal(stockDrawing(point), 'space')
  const blocked = [
    { manual: true }, { approved: true }, { candidate: true }, { credit: '作者' },
    { text: '仅限内部，' + line }, { text: '库存为三箱，' + line }, { paperQuiet: true },
    ...[{ credit: '作者' }, { approved: true }, { source: '原作' }, { candidate: true },
      { review: true }, { wrapAt: -1 }, { wrapAt: 3 }].map(patch => ({ artSlot: { ...slot, ...patch } })),
  ]
  assert.deepEqual(blocked.map(patch => stockDrawing(layout({ ...pending, ...patch }))), blocked.map(() => undefined))
})

test('同一编号在撤回、非公开与手选后不沿用可画状态', () => {
  const first = layout()
  assert.equal(stockDrawing(first), 'coffee')
  for (const patch of [{ withdrawn: true }, { private: true }, { public: false }, { autoPhoto: undefined }]) {
    assert.equal(stockDrawing(layout(patch)), undefined)
  }
  assert.equal(stockDrawing(layout()), 'coffee')
})

import { fillAccess, fillPlan } from '../src/engine/canvasFill.js'

test('自动补图只在保留同一张内置印刷图时出示占位来源，拒绝旧槽和手选', () => {
  const text = '现在请看哈勃空间望远镜'
  const session = {id:'same', title:'导览', writer:'excerpt', autoArt:true, photos:{},
    theme:'ink', speech:'whisper', motionSession:true, records:[{text,recorded:true}],
    outline:[{topicId:'t0',label:'章节',points:[text]}], sources:{章节:[0]}}
  const shadow=createShadow(session.id)
  shadow.sync(session.records)
  function show(photoMode, photos={}) {
    const live = {...session,photos,...fillAccess({photos:true,photoMode})}
    const projection = projectStage(stageView(live),shadow)
    const next = fillPlan({ session:live, projection, graph:projection.graph, rows:shadow.rows,
      theme:'ink', allowPhoto:true, allowDraw:false, canReview:true })
    const plan = planField(next.graph, null, null, {sessionId:session.id})
    return layoutField(stabilizeField(plan.graph),{simpleMotion:true}).nodes.find(n=>n.kind==='note')
  }
  const auto=show('auto')
  assert.equal(auto.artSlot.state,'pending')
  assert.equal(auto.pendingPrint,true)
  assert.equal(stockDrawing(auto),'space')
  assert.equal(stockDrawing({...auto,pendingPrint:undefined}),undefined)
  assert.equal(stockDrawing({...auto,artSlot:{...auto.artSlot,state:'ready'}}),undefined)
  assert.equal(stockDrawing(show('ask')),undefined)
  const manual=show('auto',{章节:{src:auto.image}})
  assert.equal(manual.pendingPrint,undefined)
  assert.equal(stockDrawing(manual),undefined)
  assert.equal(manual.image,auto.image)
})

test('AI 是工具时先画具体操作，手选原件和讲述工具本身仍然保留', () => {
  for (const [text, kind] of [
    ['让AI帮我核对收据。', 'receipt'],
    ['我把票据交给AI按月进行账单核查。', 'receipt'],
    ['让AI搜索一下公开课的录像。', 'search'],
    ['让AI协助开发新的应用程序。', 'program'],
  ]) {
    const project = speech(text)
    const { notes, stage } = project()
    const point = notes[0]
    assert.equal(point.image, undefined)
    assert.equal(fieldIllustrations(notes).get(point.id)?.kind, kind)
    const topic = stage.outline[0].label
    const photos = { [topic]: { src: plates.ai, anchor: stage.photos[topic].anchor } }
    const manual = project({ photos }).notes
    assert.equal(manual[0].id, point.id)
    assert.equal(manual[0].image, plates.ai)
    assert.equal(fieldIllustrations(manual).has(point.id), false)
  }
  assert.equal(speech('这个AI软件有很多功能。')().notes[0].image, plates.ai)
})
