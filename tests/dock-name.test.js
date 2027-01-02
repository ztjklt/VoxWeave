import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'
import { nameReviews, dockName, currentReview, reviewDraft, reviewTargets } from '../src/nameReview.js'

const start = '这座水塔起名叫朝露。'
function live(...phrases) {
  const p = streamProjector('whisper-speakers')
  phrases.forEach((final,i) => p.advance({time:4200+i*4600, at:i*4.6, to:4.2+i*4.6, final, speaker:1}))
  const session = p.session()
  const shadow = createShadow(session.id, () => 0)
  shadow.sync(session.records)
  const projection = projectStage(stageView(session), shadow)
  return { session, shadow, projection, hearing:nameReviews(session, projection.graph), epoch:2 }
}

test('收音标记与停收后核字定位同一个公开名称，不往画布写入标记',()=>{
  const input = live(start,'附近有一块新的空地。')
  const before = JSON.stringify([input.session, input.projection.graph])
  const first = dockName(input, true)
  assert.equal(first.target.name, '朝露')
  assert.deepEqual(dockName(input, false).target, first.target)
  const ready = { idle:true, presenter:true, explicit:true }
  const draft = reviewDraft(first.pin, reviewTargets(input), ready)
  assert.equal(draft.text.slice(...draft.nameRange),'朝露')
  assert.equal(reviewDraft(first.pin, reviewTargets(input), { ...ready, presenter:false }), undefined)
  assert.equal(reviewDraft(first.pin, reviewTargets(input), { ...ready, idle:false }), undefined)
  assert.equal(JSON.stringify([input.session, input.projection.graph]),before)
})

test('不在多个名称中替人选，也不把几句以前的名字当作正在讲的对象',()=>{
  const many = live(start,'这条新街取名为木棉路。')
  assert.equal(many.hearing.size,2)
  assert.equal(dockName(many,true),undefined)
  assert.equal(dockName(many,false),undefined)
  const older = live(start,'每次到了秋天就去河边。','今天早上霜冻很重。')
  assert.equal(dockName(older,true),undefined)
  assert.equal(dockName(older,false)?.target.name,'朝露')
  assert.equal(dockName(live('还没有想好它叫什么。'),true),undefined)
})

test('名称核对不能借用换场、撤回、校对和换资料以前的标记',()=>{
  const input=live(start), old=dockName(input,true)
  const row=input.session.records[0]
  assert.equal(dockName({...input,notes:new Map([[row,true]])},false),undefined)
  assert.equal(dockName({...input,projection:{...input.projection,withdrawn:new Set([0])}},true),undefined)
  assert.equal(dockName({...input,session:{...input.session,needsReview:true}},false),undefined)
  assert.equal(currentReview(old.pin,reviewTargets(live(start))),false)
  assert.equal(currentReview(old.pin,reviewTargets({...input,epoch:3})),false)
  row.heard = '不要投屏。'
  assert.equal(dockName(input,true),undefined)
})
