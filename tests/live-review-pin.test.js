import test from 'node:test'
import assert from 'node:assert/strict'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { identifyTopics } from '../src/topicFlow.js'
import { correctionPatch, correctionUndo } from '../src/corrections.js'
import { transcriptText } from '../src/listen.js'
import { publicReport } from '../src/publicReport.js'
import * as review from '../src/nameReview.js'

const intro = '我们给这个地方起了个名字，叫青山书院。'
const plain = '山脚下的作坊今天开门了。'
const ready = { idle: true, presenter: true, following: true }

// The normal editor proof, not a search by time, text, latest row or title.
function meeting(...lines) {
  let session = { id:'local-class', title:'参观记录', theme:'ink', writer:'excerpt',
    speech:'whisper', outline:[], records:[], photos:{}, sources:{} }
  const shadow = createShadow(session.id, () => 0)
  function append(text) {
    const row = { text, recorded:true, at:'00:00', to:'00:01' }
    const records = [...session.records, row]
    shadow.sync(records)
    const patch = recordedExcerpt(session, row, records.length - 1, shadow.rows)
    session = { ...session, ...patch, outline: identifyTopics(patch.outline), records }
    return row
  }
  lines.forEach(append)
  function scene() {
    const projection = projectStage(stageView(session), shadow)
    return { session, shadow, projection, epoch:4, hearing:review.nameReviews(session, projection.graph) }
  }
  return { append, scene }
}

test('同时间码再说一句，仍选原段专名，沿用本机订正及撤销', () => {
  const desk = meeting(intro)
  const first = desk.scene()
  const row = first.session.records[0]
  assert.equal(first.hearing.get(row)?.name, '青山书院')
  const before = JSON.stringify([first.session, first.projection.graph])
  const pin = review.reviewTargets(first).get(row)
  assert.ok(pin)
  assert.deepEqual(Object.keys(pin), ['index'])
  assert.equal(JSON.stringify([first.session, first.projection.graph]), before)
  desk.append(plain)
  const next = desk.scene()
  const draft = review.reviewDraft(pin, review.reviewTargets(next), ready)
  assert.equal(draft.original, row)
  assert.equal(draft.index, 0)
  assert.equal(draft.text.slice(...draft.nameRange), '青山书院')
  const undo = correctionUndo(next.session)
  const replacement = intro.replace('青山', '青杉')
  const edited = correctionPatch(next.session, { ...draft, text:replacement })
  assert.equal(edited.records[0].text, replacement)
  assert.equal(edited.records[1], next.session.records[1])
  assert.equal(undo.records[0], row)
  assert.equal(next.session.records[0].text, intro)
})

test('公开普通发言选中整句。实时、收尾、历史查看、非讲者界面均不自动跳转', () => {
  const live = meeting(plain).scene()
  const row = live.session.records[0]
  const targets = review.reviewTargets(live)
  const pin = targets.get(row)
  assert.ok(pin)
  for (const issue of [{idle:false},{following:false},{presenter:false}]) {
    assert.equal(review.reviewDraft(pin, targets, {...ready,...issue}), undefined)
  }
  assert.equal(review.reviewDraft(pin, targets, {}), undefined)
  assert.equal(review.reviewDraft(null, targets, ready), undefined)
  assert.deepEqual(review.reviewDraft(pin, targets, ready), {
    index:0, original:row, text:plain, speaker:'', nameRange:[0,plain.length]
  })
  assert.equal(review.reviewDraft(pin, targets, { ...ready, following:false, explicit:true }).original, row)
  assert.equal(review.reviewDraft(pin, targets, { ...ready, idle:false, explicit:true }), undefined)
  assert.equal(review.reviewDraft(pin, targets, { ...ready, presenter:false, explicit:true }), undefined)
})

test('撤回、未发表、改署名、换场、来源版本变化和相同文本替换均使旧标记失效', () => {
  const live = meeting(intro).scene()
  const { session, projection, shadow } = live
  const row = session.records[0]
  const pin = review.reviewTargets(live).get(row)
  assert.ok(pin)
  function invalid(change) {
    const targets = review.reviewTargets({ ...live,...change })
    assert.equal(review.currentReview(pin, targets), false)
    assert.equal(review.reviewDraft(pin, targets, {...ready, explicit:true}), undefined)
  }
  for (const patch of [{id:'other'},{speech:'aliyun'},{writer:'local'},{accountPause:true},
    {showcase:true},{needsReview:true},{summaryReview:true},{records:[]},{records:[{...row}]},
    {records:[row,row]}]) invalid({session:{...session,...patch}})
  invalid({epoch:5})
  invalid({notes:new Map([[row,{}]])})
  invalid({hearing:new Map()})
  for (const patch of [{failed:true},{sessionId:'other'},{blocked:new Set([0])},
      {withdrawn:new Set([0])},{graph:{...projection.graph,branches:[]}},{publicIds:new Map()}]) {
    invalid({projection:{...projection,...patch}})
  }
  const reopened = createShadow(session.id, () => 0)
  reopened.sync(session.records)
  invalid({shadow:reopened})
  row.speaker = '另一人'
  invalid({})
  delete row.speaker
  shadow.sync([{...row,text:plain}])
  shadow.sync([row])
  invalid({projection:projectStage(stageView(session),shadow)})
})

test('未定稿、非公开、私有、导入与补录既不出现入口也不恢复旧标记', () => {
  const live = meeting(plain).scene()
  const row = live.session.records[0]
  const pin = review.reviewTargets(live).get(row)
  assert.ok(pin)
  for (const flag of ['withdrawn','revoked','noRecord','draft','imported','typed','hidden','redacted',
      'partial','private','unverified','review','needsReview','repair','captionCheck','gapReview',
      'speakerReview','checking','provisional','replayed','removed','suppressed','blocked','pending',
      'masked','temporary','deleted','superseded','withheld','retired','preview']) {
    row[flag] = true
    const targets = review.reviewTargets(live)
    assert.equal(targets.size, 0, flag)
    assert.equal(review.currentReview(pin, targets), false)
    delete row[flag]
  }
  for (const patch of [{visibility:'private'},{visible:false},{public:false},{allowed:false},
      {status:'pending'},{final:false},{recorded:false}]) {
    Object.assign(row,patch)
    assert.equal(review.reviewTargets(live).size, 0)
    delete row[Object.keys(patch)[0]]
  }
})

test('不回退到屏上摘要、隐藏的同名点、旧时间段或序列化后的标记', () => {
  const live = meeting(intro).scene()
  const row = live.session.records[0]
  const targets = review.reviewTargets(live)
  const pin = targets.get(row)
  assert.ok(pin)
  assert.equal(review.currentReview(JSON.parse(JSON.stringify(pin)), targets), false)
  for (const change of [{detail:''},{detail:'这只是摘要。'},{revoked:true},{public:false},{hidden:true}]) {
    const graph = structuredClone(live.projection.graph)
    for (const b of graph.branches) for (const g of b.groups) for (const item of g.items)
      Object.assign(item, change)
    const projection = {...live.projection, graph}
    assert.equal(review.currentReview(pin, review.reviewTargets({...live,projection})), false)
  }
  row.at = '00:02'
  assert.equal(review.currentReview(pin, review.reviewTargets(live)), false)
})

test('口头撤回后即使原对象和转写仍在也不允许跳回', () => {
  for (const command of ['请撤回上一句。','刚才那句话我撤回。','上一句不要公开。']) {
    const desk = meeting(intro)
    const first = desk.scene()
    const row = first.session.records[0]
    const pin = review.reviewTargets(first).get(row)
    assert.ok(pin)
    desk.append(command)
    const after = desk.scene()
    assert.equal(after.session.records[0], row)
    assert.equal(after.projection.withdrawn.has(0), true, command)
    assert.equal(review.reviewDraft(pin, review.reviewTargets(after), ready), undefined)
  }
})

test('疑似撤回只使讲者预约失效，不据此判定已从投影撤回', () => {
  const desk = meeting(intro)
  const first = desk.scene()
  const row = first.session.records[0]
  const pin = review.reviewTargets(first).get(row)
  assert.ok(pin)
  desk.append('刚才那句话撤回。')
  const after = desk.scene()
  assert.equal(after.session.records[0], row)
  assert.equal(review.reviewDraft(pin, review.reviewTargets(after), ready), undefined)
  const other = meeting(intro)
  const open = other.scene()
  const keep = review.reviewTargets(open).get(open.session.records[0])
  other.append('这里讲的是撤回规则。')
  assert.ok(review.reviewDraft(keep, review.reviewTargets(other.scene()), ready))
})

test('标记和未提交改字不改变会话、公开图、文字导出、纪要输入或事件记录', () => {
  const live = meeting(plain, intro).scene()
  const { session, projection, shadow } = live
  const snapshot = () => JSON.stringify([session, projection.graph, transcriptText(session.records),
    publicReport(session), shadow.report(), correctionUndo(session)])
  const before = snapshot()
  const targets = review.reviewTargets(live)
  const selected = targets.get(session.records[1])
  assert.ok(selected)
  assert.equal(snapshot(), before)
  const draft = review.reviewDraft(selected, targets, ready)
  assert.equal(draft.original, session.records[1])
  draft.text = '测试中的未保存输入'
  draft.speaker = '测试中的未保存署名'
  assert.equal(snapshot(), before)
})
