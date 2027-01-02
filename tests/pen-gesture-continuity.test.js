import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutField } from '../src/fieldLayout.js'
import { fieldIllustrations, plainHeadings } from '../src/fieldIllustrations.js'
import { stagePerformances } from '../src/motion/score.js'
import { illustrationCue, repeatsAction, spreadDrawing } from '../src/pen/library.js'
import { mapTextPanel, motionPoint } from '../src/motionScore.js'

function read(lines,mode='talk',split=true,step=1) {
  const items = lines.map((line,i)=>({id:'n'+i,role:'claim',...(typeof line==='string'?{text:line}:line)}))
  const branch = (i,points)=>({id:'b'+i,label:'片段 '+(i*step+1),groups:[{id:'g'+i,label:'',items:points}]})
  const graph = {id:'g',theme:'ink',sceneMode:mode,engineVersion:2,narrated:true,reactions:true,
    title:'',activeId:items.at(-1).id,links:[],branches:split?items.map((p,i)=>branch(i,[p])):[branch(0,items)]}
  stagePerformances(graph,items.map(p=>p.id))
  const snapshot = structuredClone(graph)
  const world = layoutField(graph,{simpleMotion:true,scenes:true})
  const art = fieldIllustrations(world.nodes,plainHeadings(world))
  assert.deepEqual(graph,snapshot)
  return items.map(item=>{
    // The stage converts an owned text quotation to a normal panel.
    const n=mapTextPanel(world.byId.get(item.id))
    assert.equal(n.label,item.text)
    const ill=art.get(item.id)
    const draw=n.image?'image':n.artSlot?'slot':n.penKey || spreadDrawing(n.performance)?.[0] ||
      n.performance?.picture || ill?.kind || ill?.landscape
    return {n,draw,box:[n.x,n.y,n.w,n.h]}
  })
}

const pairs=[
  ['keyLoopPass','舅舅把钥匙还给了我。','昨天，朋友递给我一把钥匙。'],
  ['kittenTransfer','哥哥把猫咪递给我。','回到家，母亲把小猫抱给邻居。'],
  ['teaRefill','同事给朋友斟了茶。','中午，他给我倒茶。'],
  ['bouncePartner','教练击地把篮球传给我。','比赛时，选手给同学做了个击地传球。'],
  ['kittenTransfer','同事把猫咪抱给我。','午饭后，志愿者把小猫交给领养人。'],
  ['windowGust','我打开了窗户。','奶奶打开了窗户。'],
]
test('同一讲者的相邻动作同图只画一次，后句完整，不拿地点或时段补位',()=>{
  for (const mode of ['auto','talk']) for (const [id,a,b] of pairs) {
    for (const split of [false,true]) {
      const [first,second] = read([a,b],mode,split)
      assert.equal(first.draw,id,a)
      assert.equal(second.draw,undefined,b)
      assert.deepEqual([first.n.label,second.n.label],[a,b])
      const shown=motionPoint(second.n,{id:'parent',label:'片段 2'})
      assert.equal(shown?.parts.join(''),b,b)
    }
    const separate = read([{text:a,speakerId:'甲'},{text:b,speakerId:'乙'}],mode)
    assert.deepEqual(separate.map(x=>x.draw),[id,id],b)
    assert.deepEqual(read([a,b],mode).map(x=>x.box),separate.map(x=>x.box))
    assert.deepEqual(read([a,b],mode,true,2).map(x=>x.draw),[id,id])
    assert.equal(read([a,'换个话题。',b],mode)[2].draw,id)
    assert.equal(read([a,'客人拿起相机。',b],mode)[2].draw,id)
  }
})

test('不同动作、不同器物表述、明确回看、手选原件、未许可项分别处理',()=>{
  const a='店主把小猫抱给我。', b='同事把猫咪抱给我。'
  assert.deepEqual(read(['客人给我倒茶。',a]).map(x=>x.draw),['teaRefill','kittenTransfer'])
  assert.deepEqual(read(['我举起了相机。','我又举起了相机。']).map(x=>x.draw),['camera','camera'])
  for (const fields of [{image:{id:'x'}},{artSlot:{state:'pending'}}]) {
    const key=fields.image?'image':'slot'
    assert.deepEqual(read([a,{text:b,...fields}]).map(x=>x.draw),['kittenTransfer',key])
  }
  for (const fields of [{withdrawn:true},{private:true},{public:false},{allowArt:false},{partial:true}]) {
    assert.deepEqual(read([{text:a,...fields},b]).map(x=>x.draw),[undefined,'kittenTransfer'])
  }
  assert.equal(repeatsAction({label:'再看她把小猫抱给我。',penKey:'kittenTransfer'},'kittenTransfer'),false)
  const spread={kind:'spread',action:'introduce',id:'x',owner:'x',picture:'meal',word:'午饭',source:pairs[4][2],phrase:pairs[4][2]}
  const card={kind:'note',id:'x',role:'claim',w:640,panel:true,label:spread.phrase,performance:spread}
  assert.equal(repeatsAction(card,'kittenTransfer'),true)
  for (const extra of [{live:true},{cover:true},{manual:true},{owner:'y'},{source:'旧稿'},{items:[{}]},
    {image:{id:'p'}},{artSlot:{state:'pending'}},{withdrawn:true},{private:true},{action:'revise'}])
    assert.equal(repeatsAction({...card,performance:{...spread,...extra}},'kittenTransfer'),false)
})

test('明确手持设备完成维修才消解零件抢主体，原始电池和未确认状态不适用',()=>{
  const direct=(label,extra)=>illustrationCue({id:'n',text:label,label,role:'claim',panel:true,kind:'note',w:640,...extra})
  for (const [label,id] of [
    ['我手里的相机换上了新电池。','camera'],['老师手里的键盘更换了电池。','keyboard'],
    ['同学手里的鼠标换过电池。','mouse'],['她手里的手机刚换了电池。','phone'],
    ['朋友手中的闹钟换了电池。','clock'],['朋友手里的麦克风换了电池。','microphone'],
  ]) {
    assert.equal(direct(label)?.id,id,label)
    for (const mode of ['auto','talk']) assert.equal(read([label],mode)[0].draw,id,label)
  }
  for (const label of ['我拿着电池。','那个相机的电池坏了。','我给相机换了电池。'])
    assert.equal(direct(label)?.id,'battery',label)
  for (const label of ['我手里的手机没换电池。','队员手里的相机换电池了吗？','照片上同事手里的麦克风换了电池。'])
    assert.equal(direct(label),undefined,label)
  for (const fields of [{private:true},{withdrawn:true},{allowArt:false},{image:{id:'p'}},{artSlot:{state:'pending'}}])
    assert.equal(direct('老师手里的键盘更换了电池。',fields),undefined)
})
