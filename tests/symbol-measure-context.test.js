import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { stageView } from '../src/editorial.js'
import { stabilizeField, layoutField } from '../src/fieldLayout.js'
import { motionPoint } from '../src/motionScore.js'
import { readAmount } from '../src/engine/spokenValues.js'

function play(...rows) {
  const source = streamProjector('whisper-speakers')
  let state
  for (const [i, row] of rows.entries()) {
    const next = source.advance({ time: (i + 1) * 4000, speaker: 1, at: i * 4, to: i * 4 + 3.8,
      ...(typeof row === 'string' ? { final: row } : row) })
    state = stabilizeField(next.graph, state)
  }
  const raw = source.session()
  assert.deepEqual(raw.records.map(r => r.text),rows.map(r => typeof r === 'string' ? r : r.final))
  const result = layoutField(state, { simpleMotion: true })
  const notes = result.nodes.filter(n => n.kind === 'note')
  return { raw, notes, labels: notes.map(n => n.label) }
}

const samples = [
  ['乐器租价为€8.35','服装租价为€12.50'],
  ['烤箱温度是140°C','蒸箱温度是85°C'],
  ['甲站检修时间为6:10–8:40','乙站检修时间为9:45–12:10'],
  ['前院值班是7点至13点','后门值班是8点至18点'],
  ['亮室设置是+21℃','冷库设置是-16℃'],
  ['脚架要£12','转接件要£5'],
  ['年票收费是¥92','月票收费是¥16'],
]

test('two labelled amounts with the same explicit symbol or two clock intervals stay verbatim in either order', () => {
  for (const [a,b] of samples) for (const text of [a+'，'+b, b+'，'+a]) {
    const { raw, notes, labels } = play(text + '。')
    assert.deepEqual(labels,[text],text)
    assert.ok(!notes[0].mark && !notes[0].paired && !notes[0].formula)
    assert.ok(!raw.spokenEdits?.length)
    assert.equal(raw.outline.flatMap(b => b.points).length,1)
    assert.ok([a,b].includes(raw.outline[0].points[0]),text)
    const shot = motionPoint({ label:text, role:'observation', panel:true, kind:'note' }, { label:'现场' })
    assert.equal(shot.parts.join(''),text)
    assert.equal(shot.amounts.length,0)
    if (/[时点:：]/u.test(text)) assert.doesNotMatch(shot.parts[shot.anchor] || '',/\d/u)
  }
})

test('a nearby colon, changed unit, unrecognised time or speculative context cannot grant a second value', () => {
  for (const text of [
    '入场收费为¥16，租借费用为$19', '甲区温度为16℃，乙区温度为14℉',
    '结论：入场费是￥14，停车费是￥16',
    '日班为17:63至18:00，夜班为20:00至22:41', '预约为9:20至10:00，尚未确定为19:20至20:00',
    '先付€12，改为€15','或许前排要€15，后排要€19',
    '打样设备型号为X6，备用设备型号为X7','样品编号为£12，存货编号为£24',
    '先买总价为¥16，然后是私密资料别投¥15',
  ]) assert.ok(!play(text+'。').labels.includes(text),text)
  // A pre-existing full quote or condition remains whole. It is never
  // a clipped point that needs reconstruction or a second transaction.
  for (const text of ['申报“单价是£6”，发货是£6','如果南门门票为€9，西门门票为€8']) {
    const { raw, labels, notes } = play(text+'。')
    assert.deepEqual(raw.outline.flatMap(b => b.points),[text])
    assert.deepEqual(labels,[text])
    assert.ok(!notes[0].paired && !notes[0].mark)
  }
})

test('published text extension remains one speaker and one source, and does not change application of a revision', () => {
  const [a,b] = samples[0]
  const text = a + '，' + b
  for (const flag of ['private','draft','withdrawn','speakerReview'])
    assert.ok(!play({final:text+'。',[flag]:true}).labels.includes(text),flag)
  const split = play(a+'。',{ final:b+'。',speaker:2 })
  assert.ok(!split.labels.includes(text))
  assert.equal(split.raw.records.length,2)
  assert.equal(readAmount(a,true)?.unit,'')
  for (const correction of ['服装租价更正为€14。','我刚才说错了。','请撤回上一句。']) {
    const changed = play(text+'。',correction)
    assert.ok(!changed.labels.includes(text),correction)
    assert.ok(!changed.raw.spokenEdits?.length)
  }
  assert.ok(play(text+'。',{ final:'刚才说错了。', speaker:2 }).labels.includes(text))
})

test('an automatically enlarged clock pair cannot be reconstructed by loading or editing an old record', () => {
  const text=samples[2].join('，')
  const base = { id:'interval', writer:'excerpt', speech:'whisper-speakers', title:'试讲',
    sceneMode:'auto', theme:'ink', outline:[], sources:{}, records:[], page:0 }
  const record = { text:text+'。', speaker:'讲者', recorded:true }
  const shadow = createShadow(base.id)
  shadow.sync([record],[],{ begin:0,end:5 })
  const { outline, sources } = recordedExcerpt(base,record,0,shadow.rows)
  const session = { ...base,records:[record],outline,sources }
  const first = projectStage(stageView(session),shadow)
  const contains = p => p.graph.branches.some(b => b.groups.some(g => g.items.some(n => n.text === text)))
  assert.ok(contains(first))
  const blocked = (live,src=shadow) => assert.ok(!contains(projectStage(stageView(live),src,{},first)))
  for (const flag of ['corrected','summaryReview','hideNames']) blocked({ ...session,[flag]:true })
  blocked({ ...session,outline:[{ ...outline[0],points:['讲者手动选择'] }] })
  const copy = createShadow(base.id)
  copy.sync([record])
  blocked(session,copy)
  const privateRows = [{ ...record,private:true }]
  shadow.sync(privateRows)
  blocked({ ...session,records:privateRows })
  shadow.sync([record])
  blocked(session)
})

test('an accent cannot strip currency signs, temperature polarity or minutes in a time range', () => {
  for (const [text,values] of [
    ['餐包价格为₹12.40，饮料价格为₹6.50',['₹12.40','₹6.50']],
    ['车间温度为零下3℃，展厅温度为零上4℃',['零下3℃','零上4℃']],
    ['中厅值守为6时20分到7时40分，后厅值守为8时到9时',[]],
    ['夜间整理为21点半至23点半，白天整理为13点至16点',[]],
  ]) {
    const shot = motionPoint({ kind:'note', panel:true, label:text, role:'observation' }, { label:'讲解' })
    assert.equal(shot.parts.join(''),text)
    const word=(shot.parts[shot.anchor] || '').replace(/[，,]$/u,'')
    assert.ok(!/\d/u.test(word) || values.includes(word),word)
    assert.equal(shot.featured,null)
    assert.deepEqual(play(text+'。').labels,[text])
  }
})
