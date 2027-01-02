import assert from 'node:assert/strict'
import test from 'node:test'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField } from '../src/fieldLayout.js'
import { legacyProjection, modelSource } from '../src/legacyPublication.js'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { snapshotFor } from '../src/engine/storage.js'
import { canvasData } from '../src/sessions.js'
import { publicReport } from '../src/publicReport.js'
import { liveMarkdown } from '../src/live.js'
import { directSpeech } from '../src/motion/director.js'

function stage(words) {
  const app = streamProjector('whisper-speakers')
  const frames = words.map((event, i) => {
    const { graph } = app.advance({
      id:'fin'+i, at:2*i, to:2*i+1.5, time:2000*i+1550, speaker:3,
      ...(typeof event === 'string' ? { final:event } : event),
    })
    const map = layoutField(graph, { simpleMotion:false })
    return { shot:map.byId.get(map.activeId)?.performance, graph }
  })
  return { session:app.session(), frames }
}

const index = ['第一笔是八元。','第二笔十三元。']
const command = '第一笔更正为九元。'
const back = '回到第一张收据。'
const total = '这张收据合计21元。'
const prices = s => s?.items?.map(x => x.value)
const search = ['请核对这张收据。','我从之前的流水里还查不到。','查到两笔付款。']
const products = '一把8元的直尺，一支13元的画笔。'
const inspected = ['比较两笔的金额。','核对第二笔明细。']
const list = ['看看这张收据，里面有一笔21元的支出。', ...search, ...index, products, ...inspected]
function unchanged(words) {
  const { session, frames } = stage([...words, command])
  assert.equal(session.spokenEdits?.length || 0, 0, JSON.stringify(words))
  assert(!prices(frames.at(-1).shot)?.includes('9'))
  assert.equal(modelSource(session).available(words.length), false)
}

test('口述单据 · 标题中断句不同仍能就地改单行，原话不改，合计不从明细推算', () => {
  for (const header of [total, '这张收据的合计是二十一元。', '收据，合计21元。', '这张收据总额为21元。']) {
    const words = [header,...index,command,back]
    const { session, frames } = stage(words)
    assert.equal(session.spokenEdits?.length, 1, header)
    assert.deepEqual(session.records.map(r => r.text), words)
    assert.equal(frames.at(-2).shot.action, 'revise')
    assert.equal(frames.at(-1).shot.action, 'return')
    for (const { shot } of frames.slice(-2)) {
      assert.equal(shot.owner, frames[0].shot.owner)
      assert.equal(shot.main, '21')
      assert.deepEqual(prices(shot), ['9','13'])
    }
  }
})

test('口述单据 · 查到付款后能辨认完整同价说明，不因改价重新生成旧的第三笔', () => {
  for (const header of [total, list[0]]) {
    const words = [header,...list.slice(1),command,back,'看一下第一笔明细。']
    const { session, frames } = stage(words)
    assert.deepEqual(session.records.map(r => r.text), words)
    assert.equal(session.spokenEdits?.length, 1, header)
    assert.deepEqual(frames.slice(-3).map(f => f.shot?.action), ['revise','return','inspect'])
    for (const { shot, graph } of frames.slice(-3)) {
      assert.equal(shot.owner, frames[0].shot.owner)
      assert.equal(shot.main, '21')
      assert.deepEqual(prices(shot), ['9','13'])
      assert.deepEqual(shot.items.map(x => x.label), ['直尺','画笔'])
      assert.doesNotMatch(JSON.stringify(graph), /8元的直尺|第一笔是八元/u)
    }
  }
})

test('口述单据 · 不越过其他人、受限内容、另一张单、不同币种、分歧与不明说明', () => {
  for (const gap of ['这张票据不是刚才的收据。','再看一张收据。','检查今天的邮件。','第一笔12元。',
    '比较三笔的金额。','又找到两笔付款。','一个8元的台灯，一个15元的垫子。',
    '一把8美元的直尺，一支13元的画笔。','一把8元的直尺，一支8元的画笔。',
    { final:products, speaker:4 },{ final:products, private:true },{ final:products, withdrawn:true }])
    unchanged([total,...search,...index,gap])
  for (const intro of ['我猜这张收据合计21元。','这张发票和收据合计21元。','这张收据合计是21美元。',
    '看看这张收据，里面可能有一笔21元的支出。','据说收据合计21元。','这张收据合计21元吗？'])
    unchanged([intro,...index])
  for (const searchAt of [0,1,2]) for (const flags of [{speaker:4},{speaker:null},{private:true},{withdrawn:true}]) {
    const run = search.map((final,i) => i === searchAt ? {final,...flags} : final)
    unchanged([total,...run,...index])
  }
})

test('口述单据 · 撤销与不公开让新金额退出既有单据', () => {
  for (const cancel of ['上一句不要公开。','撤回上一句。','撤销这次修改。']) {
    const { session, frames } = stage([...list,command,cancel,back])
    assert.equal(frames.at(-3).shot?.action, 'revise')
    assert.equal(modelSource(session).available(list.length), false)
    assert(!prices(frames.at(-1).shot)?.includes('9'))
  }
})

test('改价后重开、交付和模型输入均不重发旧标价，原始录音记录仍可追溯', () => {
  const { session } = stage([...list,command,back])
  const project = s => {
    const shadow = createShadow(s.id)
    shadow.sync(s.records)
    return { shadow, view:projectStage(stageView(s,true),shadow) }
  }
  const { shadow, view } = project(session)
  const saved = { ...session, engineV2:snapshotFor(session,shadow,[],[],view) }
  for (const s of [session, canvasData(structuredClone(saved))]) {
    const { shadow, view } = project(s)
    const bill = view.graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
      .find(x => x.performance?.kind === 'receipt').performance
    assert.deepEqual(bill.items.map(x => [x.value,x.label]), [['9','直尺'],['13','画笔']])
    for (const out of [view.graph, publicReport(s), modelSource(s), legacyProjection(s,shadow.rows).fallback, liveMarkdown(s)])
      assert(!/8元的直尺|第一笔是八元/u.test(JSON.stringify(out)))
    assert(publicReport(s).rows.some(r => r.text === command))
    assert(s.records.some(r => r.text === products))
  }
})

test('单据 · 被撤回的说明和改口不能经由已保存的商品关系复现', () => {
  const { session } = stage([...list,command,back])
  const shadow = createShadow(session.id)
  shadow.sync(session.records)
  const previous = projectStage(stageView(session,true),shadow)
  for (const patch of [{private:true},{withdrawn:true},{speakerReview:'uncertain'},{speaker:'乙'}]) {
    const next = { ...session, records:session.records.map(r => r.text === products ? {...r,...patch} : r) }
    const journal = createShadow(session.id)
    journal.sync(next.records)
    const { graph } = projectStage(stageView(next,true),journal,{},previous)
    for (const item of graph.branches.flatMap(b => b.groups.flatMap(g => g.items))) {
      if (item.performance?.kind !== 'receipt') continue
      assert(!item.performance.items.some(n => n.label === '直尺' || n.value === '9'), JSON.stringify(patch))
    }
  }
})

test('手写单据 · 明示付款列表可以接续唯一空单，作者不明的查询本身不可借用', () => {
  const words = [total,...search,...index]
  const rows = words.map((text,i) => ({id:'s'+i,text}))
  const shots = directSpeech(rows)
  assert.equal(shots.at(-1).owner, 's0')
  assert.equal(shots.some(s => s.lookup), false)
  assert.deepEqual(prices(shots.at(-1)), ['8','13'])
  const noList = directSpeech(rows.filter(x => x.id !== 's3'))
  assert.equal(noList.some(s => s.items.length), false)
  for (const i of [0,1,2,3]) for (const flag of [{speaker:'甲'},{recorded:true},{imported:true},{replayed:true}]) {
    const copy = rows.map((x,j) => i === j ? {...x,...flag} : x)
    assert(!directSpeech(copy).some(s => s.owner === 's0' && s.items.length))
  }
})
