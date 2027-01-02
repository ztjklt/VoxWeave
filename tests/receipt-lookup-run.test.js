import assert from 'node:assert/strict'
import test from 'node:test'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { directSpeech, subjectPreview } from '../src/motion/director.js'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'
import { createShadow } from '../src/engine/adapters.js'
import { stageView } from '../src/editorial.js'
import { projectStage } from '../src/engine/project.js'

const opening = '请看这张收据，总额六十元。'
const inspect = '逐笔核对这张收据。'
const lookup = '我从以往的记录中也查不到。'
const amount = '第一笔十八元。'
const lines = [opening, inspect, lookup, amount]
function replay(speech = lines, settings = {}) {
  const live = streamProjector('whisper-speakers')
  return speech.map((final, i) => {
    const at = 1700 * i
    const { graph } = live.advance({ id: 'n' + i, final, at: at / 1000, to: (at + 1400) / 1000, time: at + 1500,
      speaker: 2, ...settings[i] })
    const items = graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
    const receipts = items.map(p => p.performance).filter(p => p?.kind === 'receipt')
    const map = layoutField(graph, { simpleMotion: true })
    return { graph, receipts, shown: map.byId.get(map.activeId)?.performance }
  })
}
const lookupCount = frames => frames.filter(f => f.receipts.some(s => s.lookup)).length
const noBorrow = frames => {
  assert.equal(lookupCount(frames), 0)
  assert.ok(!frames.at(-1).receipts.some(s => s.items?.some(n => n.value === '18')))
}
test('a verified speaker continues the same numbered bill through an objectless history search', () => {
  for (const words of [lookup, '从之前的流水里一直找不到。', '咱们在往日记录内还是搜不到。']) {
    const frames = replay([opening, inspect, words, amount])
    const [first, second, third, fourth] = frames.map(f => f.shown)
    assert.equal(first.kind, 'receipt')
    assert.equal(first.main, '60')
    assert.equal(second.action, 'inspect')
    assert.equal(third?.kind, 'receipt')
    assert.equal(third.owner, first.owner)
    assert.equal(third.action, 'inspect')
    assert.equal(third.lookup, words.match(/[搜查找]不到/u)[0])
    assert.equal(third.main, first.main)
    assert.deepEqual(third.items, second.items)
    assert.equal(fourth.owner, first.owner)
    assert.deepEqual(fourth.items.map(n => n.value), ['18'])
    assert.equal(fourth.main, first.main)
    assert.equal(JSON.stringify(third).includes('发言人'), false)
  }
})
test('an explicit different system, a named object or quoted speech ends the original inspection', () => {
  for (const text of [
    '我在通讯录里找不到。', '我从邮箱里也查不到。', '我在聊天记录里搜不到。', '从后台记录里查不到。',
    '我从后台的历史记录里查不到。', '从历史聊天记录里找不到。', '我们从以前的记录里找不到那个地址。',
    '我在查询历史里查不到他的邮件。', '我从以往的记录中查不到《图册》。',
    '他说我从以往的记录中也查不到。', '“从之前的流水里找不到”是她的原话。',
    '先别核对，我从以往的记录里查不到。', '换成一张海报，历史记录里也找不到。',
  ]) assert.equal(lookupCount(replay([opening, inspect, text, amount])), 0)
  for (const text of ['从邮箱里查不到。', '我在通讯录里找不到。', '我在聊天记录里搜不到。', '我从后台里找不到。'])
    noBorrow(replay([opening, inspect, text, amount]))
})
test('no verified single speaker or continuous public evidence means no new lookup', () => {
  for (const row of [{ private:true }, { withdrawn:true }, { draft:true }, { speakerReview:'uncertain' },
    { speaker:1 }, { speaker:undefined }, { speaker:9 }])
    assert.equal(lookupCount(replay(lines, { 2:row })), 0)
  for (const i of [0,1]) assert.equal(lookupCount(replay(lines, { [i]:{ speaker:3 } })), 0)
  assert.equal(lookupCount(replay(lines, Object.fromEntries(lines.map((_,i)=>[i,{ speaker:undefined }])))), 0)
  assert.equal(lookupCount(replay([opening, inspect, '中间的话保密。', lookup, amount], { 2:{ private:true } })), 0)
  assert.equal(lookupCount(replay([opening, inspect, lookup], { 2:{at:12,to:13.5,time:13600} })), 0)
  assert.equal(lookupCount(replay([opening, lookup, amount])), 0)
  assert.equal(lookupCount(replay(['请看一张收据。', inspect, lookup, amount])), 0)
})
test('after a linked inspection the next speaker cannot attach a naked amount', () => {
  const [,,third,last] = replay(lines, { 3:{speaker:3} })
  assert.equal(third.shown?.action,'inspect')
  assert.ok(!last.receipts.some(s => s.items?.some(n => n.value === '18')))
})
test('manual, preview and unprovenanced text cannot assume a speaker', () => {
  const rows = lines.map((text, i) => ({ id:'r'+i, text, role:'claim' }))
  assert.equal(directSpeech(rows).some(s => s.lookup), false)
  assert.equal(subjectPreview('receipt',lookup,lookup), '')
  const graph = { title:'练习', engineVersion:2, theme:'ink', narrated:true, sceneMode:'talk',
    activeId:rows[2].id, branches:[{ id:'u',label:'片段 1', groups:[{ id:'g',label:'',items:rows.slice(0,3) }] }] }
  stagePerformances(graph)
  assert.equal(graph.branches[0].groups[0].items.some(p => p.performance?.lookup), false)
})

test('a subordinate object of an inspection is not the receipt itself', () => {
  for (const target of ['请查看这张收据上的联系人。', '检查这张收据的收件地址。', '核对这张收据，再看客户邮箱。']) {
    assert.equal(lookupCount(replay([opening, target, lookup, amount])), 0)
  }
})

test('rechecking a source after a withdrawal, relabelling or import leaves no stale lookup', () => {
  const stream = streamProjector('whisper-speakers')
  lines.slice(0, 3).forEach((final, i) => stream.advance({
    id:'entry-'+i, final, speaker:3, at:2*i, to:2*i+1.5, time:2000*i+1600,
  }))
  const session = stream.session()
  const applied = graph => graph.branches.flatMap(b=>b.groups.flatMap(g=>g.items)).some(p=>p.performance?.lookup)
  for (const patch of [
    { withdrawn:true }, { private:true }, { captionCheck:true }, { gapReview:true }, { speakerReview:'uncertain' },
    { speaker:'发言人5' }, { imported:true }, { recorded:false }, { replayed:true },
  ]) {
    const journal = createShadow(session.id, () => 0)
    journal.sync(session.records)
    const first = projectStage(stageView(session,true), journal)
    assert.equal(applied(first.graph), true)
    const edited = { ...session, records:session.records.map((r,i)=>i===1 ? {...r,...patch} : r) }
    journal.sync(edited.records)
    const restored = projectStage(stageView(edited,true),journal,{},first)
    assert.equal(applied(restored.graph), false)
  }
})
