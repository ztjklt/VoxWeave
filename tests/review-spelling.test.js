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


import { spellingClue, applySpellingClue } from '../src/spellingClue.js'

const pairs=[
  ['走廊里贴满了海抱。', '学生今天在张贴海报。','海抱','海报'],
  ['他送来一架刚琴。', '舞台上需要一架钢琴。','刚琴','钢琴'],
  ['带好雨散，明天要下雨。','大家记得带雨伞。','雨散','雨伞'],
  ['晚上的礼堂响起了掌生。','大厅里掌声不断。','掌生','掌声'],
  ['铅比在舞台旁边。','请把铅笔放下。','铅比','铅笔'],
]
function check(scene, index = 0) {
  const original=scene.session.records[index]
  const draft={ index, original, text:original.text, speaker:original.speaker||'' }
  return { draft, hint:spellingClue(scene,draft) }
}
for(const [heard, source, a, b] of pairs) test('只在本机校对时提示同场有出处的写法 · '+b,()=>{
  for(const reverse of [true,false]){
    const lines=[heard,source]
    const scene=meeting(...(reverse ? lines.reverse() : lines)).scene()
    const before=JSON.stringify(scene.session)
    const {draft,hint}=check(scene,+reverse)
    assert.ok(hint)
    assert.equal(hint.heard,a)
    assert.equal(hint.spelling,b)
    assert.equal(hint.index,+!reverse)
    const patch=applySpellingClue(scene,draft,hint)
    assert.equal(patch,heard.replace(a,b))
    assert.equal(JSON.stringify(scene.session),before)
    assert.equal(draft.text,heard)
    assert.equal(check(scene,+!reverse).hint,undefined)
    const reviewed=correctionPatch(scene.session,{...draft,text:patch})
    assert.equal(reviewed.records[+reverse].text,patch)
    assert.deepEqual(correctionUndo(scene.session).records,scene.session.records)
    assert.equal(/spellingClue|alternateSpelling/.test(JSON.stringify(reviewed)),false)
  }
})

test('私下、未定稿、改口、非同一发言人和异常图均不供校对旁证',()=>{
  const [text,other] = pairs[1]
  for (const patch of [
    {private:true},{withdrawn:true},{redacted:true},{pending:true},{revoked:true},{needsReview:true},
    {review:true},{visible:false},{speakerReview:true},{final:false},{gapReview:true},{speaker:'第二人'},
    {verifiedShort:true},{imported:true},{replayed:true},{masked:true},{heard:'原句'},{nameEdited:true},
    {blocked:true},{captionCheck:true},{typed:true},{recorded:false},{allowed:false},{closing:true, checked:false, public:false}
  ]) for(const i of [0,1]) {
    const scene=meeting(text,other).scene()
    Object.assign(scene.session.records[i],patch)
    assert.equal(check(scene).hint,undefined,JSON.stringify(patch))
  }
  for(const change of [x=>x.projection.blocked.add(1),x=>x.projection.withdrawn.add(0),
    x=>x.notes=new Map([[x.session.records[1],{}]]),x=>x.session.showcase=true,
    x=>x.session.accountPause=true,x=>x.session.needsReview=true,x=>x.projection.failed=true,
    x=>x.projection.publicIds=new Map(), x=>x.hearing.set(x.session.records[0], {name:'钢琴'})]) {
    const scene=meeting(text,other).scene()
    change(scene)
    assert.equal(check(scene).hint,undefined)
  }
})

test('完整词、人名提示、原句反复、引述、疑问和多解不提供单一替换项',()=>{
  for (const lines of [
    ['我喜欢看电影。','我们买了一张船票。'],
    ['她的名字叫刚琴。','他买了一架钢琴。'],
    ['他买了一架刚琴。','我叫钢琴。'],
    ['他买了一架刚琴。','是否需要钢琴？'],
    ['他买了一架刚琴。','之前的不是钢琴。'],
    ['他买了一架刚琴。','她说“钢琴”。'],
    ['礼堂有刚琴和雨散。','这里有一架钢琴和一把雨伞。'],
    ['刚琴前面还有一架刚琴。','这里有一架钢琴。'],
    ['他买了一架刚琴。', ...Array(12).fill('今天按时演出。'), '这里有一架钢琴。'],
    ['这里摆着两台钢琴。','他买了一架刚琴。'],
  ]) assert.equal(check(meeting(...lines).scene()).hint,undefined,lines[0])
})
test('本地标记可以取整段，专名选区不被覆盖',()=>{
  const [a,b]=pairs[1], scene=meeting(a,b).scene()
  const {draft}=check(scene)
  assert.ok(spellingClue(scene,{...draft,nameRange:[0,a.length]}))
  for(const fields of [{nameRange:[4,6]},{second:''},{all:true},{text:a+'补充。'},{speaker:'他人'},{original:{...draft.original}}])
    assert.equal(spellingClue(scene,{...draft,...fields}),undefined)
})
test('点选时已换版本、撤权、调换说话人或正在编辑，丢弃旧建议',()=>{
  const [a,b]=pairs[1]
  for (const change of [
    (scene)=>scene.epoch++, (scene)=>scene.projection.blocked.add(1),
    (scene)=>scene.session.records[1].speaker='第三人',(scene)=>scene.session.records[0].private=true,
    (scene)=>scene.session.id+='别处',(scene)=>scene.session.records[1]={...scene.session.records[1]},
    (scene,draft)=>draft.text=a+'正文', (scene,draft,hint)=>hint.spelling='别字',
  ]) {
    const scene=meeting(a,b).scene()
    const {draft,hint}=check(scene)
    assert.ok(hint)
    change(scene,draft,hint)
    assert.equal(applySpellingClue(scene,draft,hint),undefined)
  }
})

const splitWords = [
  ['山里新建了一座观测战。','我们先在山上盖好了观测站。','今天这座观测站已经投入使用。','观测战','观测站'],
  ['这款测量移很准。','我们需要调整测量仪。','第二台测量仪也准备好了。','测量移','测量仪'],
]
for (const [a,b,c,heard,spelling] of splitWords) test('复合词只提示两处同场原句共同支持的近音写法 · '+spelling,()=>{
  for(const lines of [[a,b,c],[b,a,c],[c,b,a]]){
    const scene=meeting(...lines).scene()
    const before=JSON.stringify(scene.session)
    const {draft,hint}=check(scene,lines.indexOf(a))
    assert.equal(hint?.heard,heard)
    assert.equal(hint.spelling,spelling)
    assert.deepEqual([hint.source.index,hint.support.index].sort(),[lines.indexOf(b),lines.indexOf(c)].sort())
    assert.equal(applySpellingClue(scene,draft,hint),a.replace(heard,spelling))
    assert.equal(JSON.stringify(scene.session),before)
    assert.equal(draft.text,a)
  }
  for(const lines of [[a,b],[a,c],[a,b,b],[a,b,b.replace('。','！')],[a,b,c,'这里还有一处'+heard+'。']])
    assert.equal(check(meeting(...lines).scene()).hint,undefined,lines.join('|'))
})

test('复合词旁证不可跨身份、重复加权、换版本、过期或拼出另一条建议',()=>{
  const [a,b,c]=splitWords[0]
  for(const change of [
    scene=>scene.projection.blocked.add(2), scene=>scene.session.records[2].private=true,
    scene=>scene.session.records[2].speakerId='乙', scene=>scene.hearing.set(scene.session.records[2],{}),
    scene=>scene.epoch++,scene=>scene.session.records[1].withdrawn=true,
    scene=>scene.session.records[2].speaker='甲',scene=>scene.session.records[1].nameEdited=true,
    scene=>scene.session.records[1].text='观测站开始运行。',scene=>scene.shadow.rows[2].revision++,
  ]){
    const scene=meeting(a,b,c).scene()
    const {draft,hint}=check(scene)
    assert.ok(hint?.support)
    change(scene)
    assert.equal(applySpellingClue(scene,draft,hint),undefined,String(change))
  }
  for (const lines of [[a,b,'我叫观测站。'],[a,b,'请勿公开观测站。'],[a,b,c,'这里还有一个观测栈。']])
    assert.equal(check(meeting(...lines).scene()).hint,undefined,lines.join('|'))
})
