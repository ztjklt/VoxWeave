import assert from 'node:assert/strict'
import test from 'node:test'
import { narrationView, resolveFieldView, insideFrame } from '../src/fieldCamera.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { motionFocus, soloName } from '../src/motionScore.js'
import { stageView } from '../src/editorial.js'
import { identifyTopics } from '../src/topicFlow.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
const defaults=['清晨船只离开了码头。','河面上的风很大。','很快就下起了大雨。','靠岸后大家修补了船帆。']
function sample(lines) {
 let live={id:'island',title:'现场',theme:'ink',writer:'excerpt',speech:'whisper',outline:[],sources:{},records:[],photos:{}}
 const shadow = createShadow(live.id, () => 0)
 for(const [i,text] of lines.entries()){
  const row = { text, recorded:true, at:'00:0'+i, to:'00:0'+(i+1) }
  const records = [...live.records,row]
  shadow.sync(records)
  const patch = recordedExcerpt(live,row,i,shadow.rows)
  live = { ...live, ...patch, outline: identifyTopics(patch.outline), records }
 }
 const graph=stabilizeField(projectStage(stageView(live),shadow).graph)
 return layoutField(graph,{simpleMotion:true})
}

const intro = '大家给这个项目起了个名字，叫星海计划。'
test('已有前文时新命名仍只读一遍，回看原位置与连线不丢',()=>{
  for (const k of [1,3,4]) {
    const world = sample([...defaults.slice(0,k),intro])
    const note = world.byId.get(world.activeId), core = world.byId.get(note.owner)
    assert.equal(soloName(world),true)
    assert.equal(motionFocus(world).naming.label,'星海计划')
    const before = JSON.stringify([world.nodes,world.wires])
    for (const [w,h] of [[390,650],[1280,624],[1920,940]]) {
      const zoom = narrationView(world,w,h)
      assert.deepEqual([zoom.x,zoom.y],[note.x,note.y])
      assert.ok(insideFrame(note,zoom,w,h))
      const overview = resolveFieldView(world,{fit:true},w,h)
      assert.ok(insideFrame(core,overview,w,h,1.001))
      assert.ok(insideFrame(note,overview,w,h,1.001))
    }
    assert.equal(JSON.stringify([world.nodes,world.wires]),before)
  }
})
test('跨段证据、待确认或其他内容不能藏到独立标题后面',()=>{
  const world = sample([...defaults,intro])
  const node=world.byId.get(world.activeId)
  const root=world.byId.get(node.owner)
  const old=world.nodes[0]
  for (const kind of ['reference','local','rebut','timeline']) for (const target of [node,root])
    for (const [from,to] of [[target.id,old.id],[old.id,target.id]]) {
      assert.equal(soloName({...world,wires:[...world.wires,{kind,from,to}]}),false)
    }
  for (const n of [root,node]) for (const patch of [
    {private:true},{withdrawn:true},{public:false},{hidden:true},{revoked:true},
    {captionCheck:true},{draft:true},{noRecord:true},{removed:true},{visible:false},
    {speakerReview:true},{redacted:true},{mask:true,masked:true},{image:'photo'},
    {hasNotes:true},{artSlot:{state:'pending'}},
  ]) {
    const copy = {...n,...patch}
    const byId = new Map(world.byId).set(n.id,copy)
    const nodes = world.nodes.map(v=>v===n?copy:v)
    assert.equal(soloName({...world,nodes,byId}),false,JSON.stringify(patch))
  }
  assert.equal(soloName({...world,previewFocus:node.id}),false)
  assert.equal(soloName({...world,bridge:{}}),false)
  assert.equal(soloName({...world,nodes:[...world.nodes,old]}),false)
  assert.equal(soloName(sample([...defaults,intro,'项目采用双层结构。'])),false)
})
