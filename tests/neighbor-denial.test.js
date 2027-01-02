import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { stageView } from '../src/editorial.js'
import { projectStage } from '../src/engine/project.js'
import { legacyProjection, presenterSourceNotes } from '../src/legacyPublication.js'
import { publicReport } from '../src/publicReport.js'
import { layoutField } from '../src/fieldLayout.js'

function record(...lines) {
  const live = { id:'voiced', title:'讨论', speech:'whisper-speakers',
    writer:'excerpt', theme:'ink', outline:[], sources:{}, records:[] }
  const journal = createShadow(live.id)
  function say(line) {
    const i = live.records.length
    const record = { speaker:'甲', recorded:true, at:i*3, to:(i+1)*3,
      ...(typeof line==='string' ? {text:line} : line) }
    const records = [...live.records, record]
    journal.sync(records)
    const next = recordedExcerpt(live,record,i,journal.rows)
    for (const name of ['outline','sources','active','spokenEdits']) if (name in next) live[name] = next[name]
    live.records = records
    return view()
  }
  function view(enabled=true) {
    journal.sync(live.records)
    const scene = stageView(live,true,undefined,enabled)
    const {graph} = projectStage(scene,journal)
    const legacy = legacyProjection(scene)
    const notes = presenterSourceNotes(live.records,legacy.pendingClaims)
    return {
      shown:graph.branches.flatMap(b=>b.groups.flatMap(g=>g.items.map(p=>p.text))),
      fallback:legacy.fallback.outline.flatMap(b=>b.points),
      note:i=>notes?.get(live.records[i]),
      drawings:()=>layoutField(graph,{simpleMotion:true}).nodes.map(n=>n.penKey).filter(Boolean),
    }
  }
  lines.forEach(say)
  return {live,say,view}
}

const fact = '水库已经完成自动化改造'
const other = '明天安排志愿者培训'
function withheld(v,origin) {
  for (const output of [v.shown,v.fallback]) assert.ok(!output.some(s=>s.includes(fact)),output)
  assert.ok(v.note(origin)?.reviewOnly)
  assert.equal(v.note(origin).denial,true)
  assert.match(v.note(origin).reason,/否定|否认/u)
  for (const output of [v.shown,v.fallback])
    assert.ok(!output.some(s=>/^(?:我没说|我们并没有说|工作人员否认|这个说法不成立)$/u.test(s)),output)
}

test('前置否定被识别为独立一条时，不把后文变为肯定，单独保留其他原话',()=>{
  for (const prefix of ['我没说，','我们并没有说。','工作人员否认，']) {
    const {say,live} = record(other,prefix)
    const v = say(fact+'。')
    withheld(v,2)
    assert.ok(v.shown.includes(other))
    assert.deepEqual(live.records.map(r=>r.text),[other,prefix,fact+'。'])
    assert.ok(!JSON.stringify(publicReport(live)).includes(fact))
    assert.ok(say('我们准备举办开放日。').shown.some(s=>s.includes('举办开放日')))
  }
})

test('只有新的反指原话确实到达才收回旧断言，重新核对后按当前记录计算',()=>{
  const {say,view,live} = record(other)
  assert.ok(say(fact+'。').shown.includes(fact))
  const saved = structuredClone(live.outline)
  const v = say('这个说法不成立。')
  withheld(v,1)
  assert.ok(v.shown.includes(other))
  assert.deepEqual(live.outline[0].points.slice(0,2),saved[0].points)
  assert.ok(!JSON.stringify(publicReport(live)).includes(fact))
  live.records[2] = {...live.records[2],text:'设备每年保养一次。'}
  assert.ok(view().shown.includes(fact))
})

test('另一位讲者、过久停顿、待核、引用问题或资料边界不支配前一个事实',()=>{
  for (const patch of [{speaker:'乙'},{at:8},{partial:true},{draft:true},{private:true},
    {speakerReview:true},{withdrawn:true},{imported:true},{replayed:true},
    {text:'这个说法不成立吗？'},{text:'这个说法不对称。'},{text:'展板上写着“这个说法不成立”。'}]) {
    const {say} = record(fact+'。')
    const v = say({text:'这个说法不成立。',...patch})
    assert.ok(v.shown.includes(fact),JSON.stringify(patch))
    assert.doesNotMatch(v.note(0)?.reason || '',/否定|否认/u)
  }
})

test('转折先后均不能从一次无关的短停顿借走说话人或覆盖后来另起的话题',()=>{
  const {say} = record('我没说，')
  assert.ok(say({speaker:'乙',text:fact+'。'}).shown.includes(fact))
  assert.ok(record('我没有说那句话。',fact+'。').view().shown.includes(fact))
  assert.ok(record('我没说。','换个话题。',fact+'。').view().shown.includes(fact))
  withheld(record('我没说，','嗯。',fact+'。').view(),2)
  withheld(record(fact+'。','呃，','这个说法不成立。').view(),0)
})

test('公开动作只从独立可见原话重新选取，开关关闭、隐藏记录和撤回继续静默',()=>{
  const {view,say} = record('朋友递给我一杯水。')
  assert.deepEqual(view().drawings(),['waterHandoff'])
  assert.ok(!say('我没说，').shown.includes('我没说'))
  const v = say('我们参加拔河比赛。')
  assert.ok(!v.shown.some(s=>s.includes('拔河')))
  assert.deepEqual(v.drawings(),['waterHandoff'])
  assert.deepEqual(view(false).drawings(),[])
  assert.deepEqual(say('哥哥给车胎打气。').drawings(),['waterHandoff','onePump'])
  assert.deepEqual(say({private:true,text:'大家一起种树。'}).drawings(),[])
  const b=record('朋友递给我一杯水。','同学们堆雪人。')
  assert.deepEqual(b.say('这句话不对。').drawings(),['waterHandoff'])
  assert.deepEqual(b.say('撤回上一句。').drawings(),[])
})
