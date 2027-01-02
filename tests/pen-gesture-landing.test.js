import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { layoutLocks } from '../src/fieldCamera.js'
import { fieldIllustrations, plainHeadings } from '../src/fieldIllustrations.js'
import { stagePerformances } from '../src/motion/score.js'
import { illustrationCue, inkSubject, spreadDrawing } from '../src/pen/library.js'
import { mapTextPanel, motionPoint } from '../src/motionScore.js'
import { penDrawing, stampDrawing } from '../src/pen/drawing.js'
import gestures from '../src/pen/library/gesturePairs.js'
import landings from '../src/pen/library/gestureLandings.js'
import { landingDrawing } from '../src/pen/gestureArrival.js'

const transitions = [
  ['keyLoopPass','邻居把钥匙递给了我。','钥匙已经落在我的掌心里了。','钥匙落在妈妈的手里了。'],
  ['teaRefill','妈妈给姐姐续了一杯茶。','姐姐的茶杯已经满了。','姐姐的茶杯还差一点才满。'],
  ['kittenTransfer','叔叔把小猫交给朋友。','小猫安静地趴在朋友怀里。','小猫在朋友怀里叫个不停。'],
  ['bouncePartner','教练给我击地传球。','我双手稳稳地接住了弹起的篮球。','我准备接住弹起的篮球。'],
]

function project(lines,{split=true,step=1,mode='talk',change,graphFields={},scenes=true}={}) {
  const items=lines.map((line,i)=>({id:'p'+i,role:'claim',...(typeof line==='string'?{text:line}:line)}))
  const branch=(i,items)=>({id:'b'+i,label:'片段 '+(i*step+1),groups:[{id:'g'+i,label:'',items}]})
  const graph={id:'g',theme:'ink',sceneMode:mode,engineVersion:2,narrated:true,reactions:true,
    title:'',activeId:items.at(-1).id,links:[],branches:split?items.map((p,i)=>branch(i,[p])):[branch(0,items)],...graphFields}
  stagePerformances(graph,items.map(p=>p.id))
  change?.(graph.branches.flatMap(b=>b.groups.flatMap(g=>g.items)),graph)
  const source=structuredClone(graph)
  const world=layoutField(graph,{simpleMotion:true,scenes})
  const art=fieldIllustrations(world.nodes,plainHeadings(world))
  assert.deepEqual(graph,source)
  return items.map(({id,text})=>{
    const node=mapTextPanel(world.byId.get(id))
    assert.equal(node.label,text)
    const ill=art.get(id)
    const draw=node.image?'image':node.artSlot?'slot':node.penKey || spreadDrawing(node.performance)?.[0] ||
      node.performance?.picture || ill?.kind || ill?.landscape
    const cue=node.penKey && illustrationCue(node)
    return {node,draw,cue,part:cue?.landed===true,box:[node.x,node.y,node.w,node.h]}
  })
}

test('说清转交和新结果，两张独立图共用动作编号，原句、手选项和第一张的占位不倒改',()=>{
  for (const mode of ['auto','talk']) for (const split of [false,true]) {
    for (const [id,start,end] of transitions) {
      const opts={mode,split}
      const [first]=project([start],opts)
      const [a,b]=project([start,end],opts)
      assert.deepEqual([a.draw,a.part,b.draw,b.part],[id,false,id,true],start+end)
      assert.equal(b.cue.id,id)
      assert.ok(b.cue.word && end.includes(b.cue.word))
      assert.equal(inkSubject(id),gestures.find(row=>row[0]===id))
      assert.deepEqual(first.box.slice(2),a.box.slice(2))
      assert.equal(first.node.penWord,a.node.penWord)
      for (const {node} of [a,b]) {
        const shot=motionPoint(node,{id:node.owner,label:'片段 1'})
        assert.equal(shot?.parts.join(''),node.label)
      }
      assert.deepEqual(project([start,end],opts).map(n=>[n.box,n.part]),[[a.box,false],[b.box,true]])
    }
  }
})

test('重复、停顿、角色和对象歧义不足以换图，改写或撤回后没有可重放的许可',()=>{
  for (const [id,start,end,wrong] of transitions) {
    for (const split of [false,true]) {
      const opts={split}
      const [a,b,c,d]=project([start,end,end,end],opts)
      assert.deepEqual([a.draw,b.draw,c.draw,d.draw],[id,id,undefined,undefined],end)
      assert.deepEqual([a.part,b.part,c.part,d.part],[false,true,false,false])
      assert.deepEqual(project([start,start],opts).map(r=>r.draw),[id,undefined])
      const twice=project([start,end,start,end],opts)
      assert.deepEqual(twice.map(r=>r.draw),[id,id,undefined,undefined])
      assert.deepEqual(twice.map(r=>r.node.label),[start,end,start,end])
      assert.equal(project([end],opts)[0].part,false)
      for (const next of [wrong,'我听说'+end,'如果'+end,'《'+end.slice(0,-1)+'》',end.slice(0,-1)+'吗？',
        end+'不，刚才说反了。',end+'请保留原件。',end+'这张图不能公开。'])
        assert.equal(project([start,next],opts)[1].part,false,next)
      assert.equal(project([start,'接着介绍另一个环节。',end],opts).at(-1).part,false)
    }
    assert.equal(project([start,end],{step:2})[1].part,false)
    const {node:b}=project([start,end])[1]
    for (const change of [{label:wrong,text:wrong},{detail:'请保留原图。'+end},{private:true},
      {allowArt:false},{paperSober:true},{reactions:false},{penKey:'key'},{penWord:'旧的'}])
      assert.ok(!illustrationCue({...b,...change})?.landed)
    const stale=JSON.parse(JSON.stringify(b))
    assert.ok(!illustrationCue({...stale,landed:true,penPose:'landed'})?.landed)
    // In-memory copies keep symbols. A fresh layout still needs both
    // public turns and must not trust the projected point by itself.
    const copy={...b}
    const detached=layoutField({id:'g',engineVersion:2,title:'',theme:'ink',sceneMode:'talk',narrated:true,
      activeId:b.id,links:[],branches:[{id:'b1',label:'片段 2',groups:[{id:'g1',label:'',items:[copy]}]}]},
      {simpleMotion:true,scenes:true})
    assert.ok(!illustrationCue(detached.byId.get(b.id))?.landed)
    assert.deepEqual(copy,b)
  }
})

test('两个点各自满足公开、档案、讲者与投影条件，保护原件和指定素材',()=>{
  const [,start,end]=transitions[0]
  for (const key of ['speaker','speakerId','who']) {
    const pair=value=>project([{text:start,[key]:'甲'},{text:end,[key]:value}])[1].part
    assert.equal(pair('甲'),true)
    assert.equal(pair('乙'),false)
    assert.equal(pair(undefined),false)
  }
  for (const graphFields of [{reactions:false},{speakerReactions:false},{bridge:true}])
    assert.equal(project([start,end],{graphFields})[1].part,false)
  assert.equal(project([start,end],{scenes:false})[1].part,false)
  for (const i of [0,1]) for (const extra of [
    {image:{id:'photo'}},{artSlot:{state:'pending'}},{private:true},{withdrawn:true},{hidden:true},
    {manual:true},{live:true},{allowArt:false},{partial:true},{final:false},{captionCheck:true},
    {gapReview:true},{public:false},{role:'question'},{paperProof:true},{paperSober:true},
    {paperQuiet:true},{replyTo:'q'},{detail:'按原图显示。'+[start,end][i]},
  ]) {
    const rows=project([start,end],{change:items=>Object.assign(items[i],extra)})
    assert.equal(rows[1].part,false,JSON.stringify(extra))
    if (extra.image || extra.artSlot) assert.equal(rows[i].draw,extra.image?'image':'slot')
  }
})

test('四个新笔顺只在结果时使用，不把变体加入手选或改变原动作',()=>{
  assert.equal(landings.length,4)
  for (const entry of landings) {
    assert.ok(!inkSubject(entry[0]))
    const shape=penDrawing(entry)
    const svg=stampDrawing(entry)
    assert.deepEqual(shape.strokes.map(p=>p.d),svg.strokes.map(p=>p.d))
    let time=0
    for (const s of shape.strokes) {
      assert.ok(s.at>=time && s.span>0 && s.len>0)
      assert.ok(s.line.every(p=>p.x>s.size && p.x<240-s.size && p.y>s.size && p.y<210-s.size))
      time=s.at+s.span
    }
    assert.ok(time>.9 && time<1)
  }
})

test('结果在下一片段时，锁定后多次发布、JSON 重开和相邻改字不回跳',()=>{
  for (const [id,start,end] of transitions) {
    function make(current,revision) {
      const graph={id:'g',theme:'ink',sceneMode:'talk',engineVersion:2,narrated:true,title:'',
        revision,activeId:'n1',links:[],branches:[start,current].map((text,i)=>({
          id:'b'+i,label:'片段 '+(i+1),groups:[{id:'g'+i,label:'',items:[{id:'n'+i,role:'claim',text}]}],
        }))}
      stagePerformances(graph,['n0','n1'])
      return graph
    }
    const render=graph=>layoutField(graph,{simpleMotion:true,scenes:true})
    let graph=stabilizeField(make(end,1)), world=render(graph)
    const xy=w=>['x','y'].map(k=>w.byId.get('n1')[k])
    const fixed=xy(world)
    for (let i=2;i<=4;i++) {
      const locks=layoutLocks({focusId:'n1'},{world})
      graph=stabilizeField(make(end,i),graph,locks)
      world=render(graph)
      const remote=render(JSON.parse(JSON.stringify(graph)))
      for (const w of [world,remote]) {
        assert.deepEqual(xy(w),fixed,id)
        assert.equal(illustrationCue(w.byId.get('n1'))?.landed,true)
      }
    }
    const revoked=make(end,5)
    revoked.branches[0].groups[0].items[0].withdrawn=true
    for (const changed of [revoked,make('接着又换了一个人。',6)]) {
      assert.ok(!illustrationCue(render(stabilizeField(changed,graph)).byId.get('n1'))?.landed)
    }
  }
})

test('人、物和接手方式都要清楚，已经讲过的落点不再画一次',()=>{
  for (const [a,b,c] of [
    ['哥哥击地把篮球传给妹妹。','妹妹双手接住了从地上弹起来的球。','妹妹双手接住了从地上弹起来的排球。'],
    ['店员给顾客倒了杯茶。','顾客的这杯茶续满了。','顾客的这杯奶茶续满了。'],
    ['爷爷把小猫递给了姐姐。','小猫在姐姐怀里安稳地睡着了。','小猫在她怀里安稳地睡着了。'],
    ['房东把车钥匙交给客人。','客人把那把车钥匙接稳了。','客人把那把门钥匙接稳了。'],
  ]) {
    assert.equal(project([a,b])[1].part,true,b)
    assert.equal(project([a,c])[1].part,false,c)
  }
  for (const [a,b] of [
    ['同事把钥匙放进我手心。','钥匙已经落在我手心了。'],
    ['老师给学生击地传球。','学生接住了弹起的球。'],
    ['经理给他倒茶。','他的茶杯满了。'],
    ['老师把小猫交给我。','我已经接稳了钥匙。'],
  ]) assert.equal(project([a,b])[1].part,false,b)
})

test('手选、原件、带讲解和其他持有者的材料不能触发交接结果',()=>{
  const [,start,end]=transitions[0]
  for (const i of [0,1]) for (const guard of [
    {manual:true},{cover:true},{live:true},{image:{id:'source'}},{items:[{}]},
    {owner:'other'},{private:true},{action:'revise'},{artSlot:{state:'pending'}},
  ]) {
    const rows=project([start,end],{change:items=>{
      const {id,text}=items[i]
      items[i].performance={id,owner:id,action:'introduce',kind:'spread',picture:'verse',
        phrase:text,source:text,items:[],...guard}
    }})
    assert.equal(rows[1].part,false,JSON.stringify(guard))
  }
  const map={keyLoopPass:'keyInPalm',teaRefill:'teaToRim',kittenTransfer:'kittenCradle',bouncePartner:'bounceSecured'}
  for (const [id,result] of Object.entries(map)) assert.equal(landingDrawing(id)?.[0],result)
  assert.equal(landingDrawing('camera'),undefined)
})
