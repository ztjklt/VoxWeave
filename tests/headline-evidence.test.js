import test from 'node:test'
import assert from 'node:assert/strict'
import {createShadow} from '../src/engine/adapters.js'
import {stageView} from '../src/editorial.js'
import {projectStage} from '../src/engine/project.js'
import {judgeTurn} from '../src/engine/liveTurns.js'
import {analysisInput} from '../src/meetingGraph.js'
import {writerContext,identifyTopics} from '../src/topicFlow.js'
import {legacyProjection,modelSource,presenterSourceNotes} from '../src/legacyPublication.js'
import {publicReport,transcriptTopics} from '../src/publicReport.js'
import {publicMap} from '../src/publicMap.js'
import {spokenRevision,resolveSpokenChoice} from '../src/engine/spokenEdits.js'
import {snapshotFor} from '../src/engine/storage.js'
import {canvasData} from '../src/sessions.js'

function source(lines) {
  const records=lines.map((text,i)=>({text,recorded:true,speaker:'',at:'00:0'+i,to:'00:0'+(i+1)}))
  return {id:'isolatedHeadings',speech:'aliyun',title:'录音画布',subtitle:'',theme:'ink',page:0,records,
    outline:[],sources:{},photos:{},writer:'deepseek'}
}
function synced(live) {
  const shadow=createShadow(live.id,()=>1)
  shadow.sync(live.records,live.outline.map(t=>({id:t.topicId,label:t.label})),
    live.engineV2?{restoring:true,snapshot:live.engineV2}:{})
  return shadow
}
function append(live,label,ref=0,useAudit=true) {
  const shadow=synced(live)
  const refs=[ref],ticket=shadow.batch(refs),context=analysisInput(live,refs)
  const text=live.records[ref].text
  const previous=writerContext(live.outline,text)
  const result={outline:[{label,points:[text.replace(/。$/u,'')]}]}
  if(useAudit) result.audit={accepted:[{ref,start:0,end:text.length}]}
  const turn=judgeTurn({live,shadow,refs,ticket,context,previous,result,writerModel:'deepseek-flash'})
  if(!turn?.change?.outline?.length)return live
  return {...live,...turn.change,outline:identifyTopics(turn.change.outline)}
}
function projection(live) {
  const shadow=synced(live)
  const stage=stageView(live)
  const frame=projectStage(stage,shadow,{editorProjection:legacyProjection})
  const values=[frame.graph,publicMap(frame.editor.fallback,false),publicMap(frame.editor.fallback,true),
    publicReport(live),transcriptTopics(live,true),modelSource(live)]
  return {values,frame,shadow}
}
const cases=[
  ['有人说仓库已经清空。','仓库已清空'],
  ['场馆尚未开放。','场馆开放'],
  ['社团希望延长报名时间。','延长报名时间'],
  ['如果雪量过大，南门就会关闭。','南门关闭'],
  ['门卫问水电是否已经接通。','水电已接通'],
  ['通道没有安装监控。','安装监控'],
  ['志愿者表示导览暂时取消。','导览取消'],
]
test('误导性标题降级后保留完整原话和可追溯来源',()=>{
  for(const [text,label] of cases) for(const audit of [true,false]) {
    const live=append(source([text]),label,0,audit)
    assert.equal(live.outline.length,1,label)
    assert.match(live.outline[0].label,/^片段 \d+$/u,label)
    assert.equal(live.outline[0].points[0],text.slice(0,-1))
    assert.deepEqual(live.sources[live.outline[0].label],[0])
    const {frame}=projection(live)
    assert.equal(frame.graph.branches.length,1,label)
    assert.match(frame.graph.branches[0].label,/^片段 \d+$/u,label)
    assert.ok(JSON.stringify(frame.graph).includes(text.slice(0,-1)),label)
  }
})
test('词中截断、重名及同标签照片不转交给匿名项',()=>{
  const live=source(['本周开始安装雨棚。','临时讲台进入维护阶段。'])
  live.photos['片段 1']={src:'private-thumbnail'}
  live.citations={'片段 2':{name:'不应继承'}}
  const first=append(live,'本周开',0)
  const second=append(first,'临时讲台进',1)
  assert.equal(second.outline.length,2)
  assert.deepEqual(second.outline.map(b=>b.label),['片段 3','片段 4'])
  assert.deepEqual(second.outline.map(b=>second.sources[b.label]),[[0],[1]])
  const {values}=projection(second)
  assert.doesNotMatch(JSON.stringify(values),/private-thumbnail|不应继承/u)
})
test('名词主题与整句限定保留，未定稿和隐私记录不因题名降级而发布',()=>{
  for(const [text,title] of [
    ['社团尚未定下会议时间。','社团'],
    ['公交线路是否需要调整？','公交线路'],
    ['没有新增座位。','没有新增座位'],
    ['激光雷达启用新模式。','激光雷达'],
    ['设备版本启用 HTTP2 协议。','HTTP2'],
    ['每次采样间隔为1.5秒。','采样间隔'],
  ]) {
    const live=append(source([text]),title)
    assert.equal(live.outline[0]?.label,title,title)
  }
  for(const flag of ['private','speakerReview','draft','withdrawn','checking','captionCheck']){
    const live=source(['采访称已完成登记。'])
    live.records[0][flag]=true
    assert.equal(append(live,'完成登记').outline.length,0,flag)
  }
  for(const text of ['学生的联系方式是123456。','未成年人身份证号123456。','此项不要公开。','发布口令是13579。']){
    const live=append(source([text]),'已经发布')
    assert.equal(live.outline.length,0)
    assert.ok(!JSON.stringify(projection(live).values).includes(text))
  }
})
test('旧自动提纲无需改变原件即可阻断误导标题，人工签认仍须遵守撤权',()=>{
  const [text,label]=cases[0]
  const live=source([text])
  live.outline=[{topicId:'t1',label,points:[text.slice(0,-1)],pointSources:[0]}]
  live.sources={[label]:[0]}
  live.photos={[label]:{src:'pending-illustration'}}
  const saved=structuredClone(live)
  const {values,frame,shadow}=projection(live)
  assert.deepEqual(live,saved)
  for(const v of values)assert.doesNotMatch(JSON.stringify(v),/仓库已清空|pending-illustration/u)
  const notes=presenterSourceNotes(live.records,frame.editor.pendingClaims)
  assert.match(notes.get(live.records[0]).reason,/标题/u)
  const archive=canvasData({...live,engineV2:snapshotFor(live,shadow,[],[],frame)})
  assert.equal(archive.outline[0].label,label)
  for(const v of projection(archive).values)assert.doesNotMatch(JSON.stringify(v),/仓库已清空|pending-illustration/u)
  const signed={...live,corrected:true}
  assert.equal(projection(signed).frame.graph.branches[0]?.label,label)
  signed.records[0].withdrawn=true
  for(const v of projection(signed).values)assert.doesNotMatch(JSON.stringify(v),/仓库已清空|pending-illustration/u)
})
test('显式订正保留归属和最新数值，旧值不再出现',()=>{
  const live=source(['场地费用为42元。','更正为36元。'])
  live.outline=[{label:'场地费用',topicId:'t1',points:['场地费用为42元'],pointSources:[0]}]
  live.sources={'场地费用':[0]}
  const {rows}=synced(live)
  const pending=spokenRevision(live,[1],rows)
  assert.equal(pending?.choices?.length,1)
  assert.equal(pending.outline,undefined)
  const next=resolveSpokenChoice(live,1,rows,pending.choices[0].token)
  assert.ok(next?.outline?.length)
  const {frame}=projection({...live,...next})
  assert.doesNotMatch(JSON.stringify(frame.graph),/42元/u)
  assert.match(JSON.stringify(frame.graph),/36元/u)
  const explicit=source(['场地费用为42元。','场地费用更正为36元。'])
  explicit.outline=live.outline
  explicit.sources=live.sources
  const updated=spokenRevision(explicit,[1],synced(explicit).rows)
  assert.ok(updated?.outline?.length)
  const current=projection({...explicit,...updated}).frame.graph
  assert.match(JSON.stringify(current),/36元/u)
  assert.doesNotMatch(JSON.stringify(current),/42元/u)
})

test('一整项主张也可能是被否定的主语，只保留原话中的限定',()=>{
  for(const [sourceText,label] of [
    ['商场停业是误传。','商场停业'],
    ['票价下降仍未得到证实。','票价下降'],
    ['新车站关闭是否属实？','新车站关闭'],
    ['部分商家提到营业时间延长。','营业时间延长'],
    ['报道指出部分地区即将停电。','部分地区即将停电'],
    ['请别拆掉临时围栏。','拆掉临时围栏'],
    ['预计明天恢复照明。','明天恢复照明'],
  ]) {
    const b=append(source([sourceText]),label)
    assert.match(b.outline[0]?.label,/^片段 \d+$/u,label)
    assert.equal(b.outline[0]?.points[0],sourceText.replace(/。$/u,''),label)
    assert.ok(!projection(b).frame.graph.branches.some(t=>t.label===label))
  }
})

test('同条定稿中的另一句不吞掉独立题名，撤权后不转接旧图',()=>{
  const live=source(['车站还没有开放。河道旁增加两处饮水点。','另一处河道周末开放。'])
  const body='河道旁增加两处饮水点'
  const start=live.records[0].text.indexOf(body),ref=0
  const shadow=synced(live),refs=[ref],context=analysisInput(live,refs)
  const result={outline:[{label:'饮水点',points:[body]}],audit:{accepted:[{ref,start,end:start+body.length}]}}
  const t=judgeTurn({live,shadow,refs,ticket:shadow.batch(refs),context,previous:[],result,writerModel:'deepseek-flash'})
  assert.equal(t.change.outline[0].label,'饮水点')
  const a={...live,...t.change,photos:{'饮水点':{src:'sensitive-label-illustration'}}}
  a.records[0].withdrawn=true
  const b=append(a,'河道周末开',1)
  assert.equal(b.outline.length,2)
  assert.deepEqual(b.sources[b.outline[1].label],[1])
  for(const v of projection(b).values)
    assert.doesNotMatch(JSON.stringify(v),/饮水点|sensitive-label-illustration/u)
})

test('数值和小数仍以带单位原句为准，不因题名处理而自动替换',()=>{
  for(const [sourceText,label] of [
    ['甲班报名人数为23人。','甲班报名人数'],
    ['东门材料费用为9.6元。','东门材料费用'],
    ['乙区绿地面积为1700平方米。','乙区绿地面积'],
  ]) {
    const b=append(source([sourceText]),label)
    assert.equal(b.outline[0]?.label,label,label)
    assert.equal(b.outline[0].points[0],sourceText.slice(0,-1))
    const {frame}=projection(b)
    assert.ok(frame.graph.branches.length)
  }
})

test('两条带限定的无标题定稿不合并，客观量表和其他人的来源不得移位',()=>{
  const initial=source(['春季支出没有获批。','校园照明申请尚未通过。'])
  initial.records[0].speaker='讲者甲'
  initial.records[1].speaker='讲者乙'
  const a=append(initial,'发言要点',0)
  const b=append(a,'发言要点',1)
  assert.equal(b.outline.length,2)
  assert.notEqual(b.outline[0].topicId,b.outline[1].topicId)
  for(const [i,topic] of b.outline.entries()){
    assert.deepEqual(topic.pointSources,[i])
    assert.deepEqual(b.sources[topic.label],[i])
    assert.deepEqual(topic.points,[initial.records[i].text.slice(0,-1)])
  }
  const before=projection(b).frame.graph
  assert.equal(before.branches.length,2)
  b.records[0].withdrawn=true
  const after=projection(b).frame.graph
  assert.doesNotMatch(JSON.stringify(after),/春季支出/u)
  assert.match(JSON.stringify(after),/校园照明申请尚未通过/u)
})
