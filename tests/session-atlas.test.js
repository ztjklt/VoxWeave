import test from 'node:test'
import assert from 'node:assert/strict'
import { readAtlas, branchAt, currentQuote, composeAtlas } from '../src/engine/sessionAtlas.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { sectionIndex, sectionGraph } from '../src/engine/longSession.js'

// Synthetic scope only. No source audio, service, credentials, UI, network or parser fixtures.
const items='门厅清扫 大门上漆 展台搭建 窗帘更换 廊柱修缮 水池清淤 座椅修复 餐桌翻新 大厅布置 木墙打磨 坡道冲洗 海报印刷 信箱上锁 街灯检修 雕像运达 门铃试响 铃铛挂起 走廊照明 厨房通风 地板铺装 礼堂开放 花坛补种 石桥通车 台阶清理 长凳加固 路牌立起 停车场扩建 胶片显影 投影校准 乐器调律 书柜组装 舞台验收 钢琴搬迁 天窗封边 白板悬挂 毛毯送洗 幕布拉开 水箱装满 教室扩容 樱花绽放 铁轨焊接 电线接通 挂图中修 竹林疏浚 网格拉紧 玻璃擦亮 鱼缸换水 游船停泊 车队出发 散场分流 公园封闭 照片放大 地图定稿 气球充气 风筝起飞 花灯点亮 纪念品打包 纸张裁切 草坪修剪 竹筐编织 说明书折叠 画册上架 帐篷展开 工具收好 看台落成'.split(' ')
if(items.length!==65)throw Error('expected 65 subjects')
function scene({kind,extra=false,correct=false,withdraw=false,empty=false}) {
 const outline=[],records=[],sources={}
 const long=kind==='objects',total=empty?0:long?16:64+Number(extra)
 for(let i=0;i<total;i++){
  const label=items[i].slice(0,-2),max=long?9+Number(!!extra&&i===15):1
  const branch={label,topicId:'t'+(i+1),points:[],pointSources:[]}
  for(let j=0;j<max;j++){
   const last=i===total-1&&j===max-1
   const p=long?label+'的'+['门牌','资料','照明','图表','窗框','标本','灯罩','说明','画框','地垫'][j]+'已核对完毕':label+'已'+items[i].slice(-2)
   const text=correct&&last?label+'的地垫正在重新打包':p
   const n=records.length
   branch.points.push(text);branch.pointSources.push(n)
   records.push({recorded:true,text:text+'。',begin:n*3,end:n*3+2,...(correct&&last?{original:p+'。'}:{}),...(withdraw&&last?{withdrawn:true}:{})})
  }
  outline.push(branch);sources[label]=branch.pointSources.slice()
 }
 return {id:'scope-'+kind,title:'展览筹备',theme:'ink',sceneMode:'auto',writer:'deepseek',speech:'whisper',autoArt:false,startExploring:true,review:true,saving:false,recordNow:false,records,outline,sources}
}

function run(kind) {
  const out=[]
  function check(label,test,metric) {
   if (out.some(r=>r.label===label)) throw Error('duplicate '+label)
   let ok=false, failure=''
   try {ok=test()===true} catch(e) {failure=e.name}
   out.push({label,ok,...metric,...(failure?{failure}:{})})
  }
  function fixture(n,options={}) {
   // A load fixture with public points. No private data enters the projection.
   const rows=[], branches=[], publicIds=new Map(), nodes=[], records=[], links=[]
   const points=80
   for(let page=1;page<=n;page++){
    const name=options.repeat?'文创工坊':options.long?'冰雪艺术文化研讨展览研究室':options.anonymous?'片段 '+page:'展馆'+page
    const bh='b'+page, key='t'+page, label=name
    const items=[]
    const branch={role:'topic',label,id:bh,groups:[{id:'a'+page,items}]}
    branches.push(branch)
    const text=label+'已迎来新访客', row={sourceId:'r'+page,revision:1,text:text+'。'}
    const ref={sourceId:row.sourceId,revision:1,start:0,end:row.text.length}
    publicIds.set(key,bh)
    nodes.push({id:key,label,refs:options.sparse&&page!==1?[]:[ref]})
    records.push({text:row.text});rows.push(row)
    for(let j=1;j<=points;j++) {
     const id='q'+page+'-'+j
     items.push({id,text:j===1?text:'公开活动已经结束'})
     if(j===1) {
      const address='p:r'+page+':1'
      publicIds.set(address,id);nodes.push({id:address,label:text,refs:[ref]})
     }
    }
   }
   const end=options.back?1:n
   if(options.related)links.push({from:'q1-1',to:'q'+n+'-1',verified:true})
   const graph={engineVersion:2,branches,activeId:'q'+end+'-1',links}
   const session={id:'qa',records,outline:[]}
   const projection={sessionId:session.id,publicIds,blocked:new Set(),withdrawn:new Set(),knowledge:{nodes},graph}
   const data={session,projection,graph,rows}
   return data
  }
  function select(data,page,explicit) {
   const {graph,projection,rows}=data, index=sectionIndex(graph,projection,rows)
   const visible=index?sectionGraph(graph,index,page):graph
   const section=index&&{total:index.pages.length,index:page,latest:index.latest}
   return {...data,visible,section,view:explicit?{focusId:explicit}:null}
  }
  function main(n,opt={}) {
   const raw=fixture(n,opt), prior=select(raw,0,'q1-1'), focus=select(raw,n-1,'q'+n+'-1')
   const here=branchAt(focus), before=branchAt(prior)
   const card=composeAtlas(focus,here,before)
   return {raw,focus,here,before,card}
  }
  if(kind==='base'){
   for(const category of ['objects','topics']){
    const shadow=createShadow('scope-'+category)
    let previous
    for(const [step,spec] of [{empty:true},{},{extra:true},{extra:true,correct:true},{extra:true,correct:true,withdraw:true}].entries()){
     const session=scene({kind:category,...spec}), pre=category+'-'+step
     shadow.sync(session.records,session.outline.map(t=>({id:t.topicId,label:t.label})))
     const projection=projectStage(session,shadow,{},previous)
     previous=projection
     const data={session,projection,graph:projection.graph,rows:shadow.rows}
     const index=sectionIndex(data.graph,projection,data.rows)
     const expected=step===2||step===3
     check(pre+'-threshold',()=>!!index===expected)
     let last
     for(const page of index?.pages||[{index:0}]){
      const input=select(data,page.index),current=branchAt(input), quote=currentQuote(input), card=composeAtlas(input,current,last)
      const id=pre+'-'+page.index
      check(id+'-place',()=>!!current===expected)
      check(id+'-lookup',()=>!!quote===expected&&(!quote||session.records[quote.number-1].text.startsWith(quote.text)))
      check(id+'-preview',()=>!!card===expected&&(!card||JSON.stringify(readAtlas(card))===JSON.stringify(card)))
      if(card){
       check(id+'-counts',()=>card.groups.reduce((n,g)=>n+g.notes,0)===session.records.length)
       check(id+'-noRaw',()=>session.records.every(r=>!JSON.stringify(card).includes(r.text.slice(0,-1))))
       check(id+'-prior',()=>!last||card.here.page===card.prior?.page&&card.here.topic!==card.prior.topic||card.here.page!==card.prior?.page&&!!card.prior)
      }
      last=current
     }
    }
   }
  }
  if(kind==='scale'){
   for(const [n,opt] of [[2,{}],[6,{}],[7,{}],[13,{repeat:true}],[73,{back:true}],[200,{sparse:true}],[13,{long:true}],[6,{anonymous:true}],[6,{related:true}]]){
    const {raw,focus,here,before,card}=main(n,opt)
    const id=n+'-'+(Object.keys(opt)[0]||'regular'),body=JSON.stringify(card),bytes=Buffer.byteLength(body)
    check(id+'-positions',()=>card.here.page===n && card.prior.page===1 && card.live===(opt.back?1:n) && card.total===n)
    check(id+'-cover',()=>card.groups.length===Math.min(n,6)&&card.groups.flatMap(g=>Array.from({length:g.to-g.from+1},(_,i)=>i+g.from)).every((v,i)=>v===i+1)&&card.groups.at(-1).to===n)
    check(id+'-totals',()=>card.groups.reduce((s,g)=>s+g.notes,0)===n*80&&card.groups.reduce((s,g)=>s+g.topics,0)===n)
    check(id+'-text',()=>!body.includes('新访客')&&!body.includes('公开活动')&&!body.includes('分段说明')&&!body.includes('片段')&&!body.includes('艺术文化')&&(!opt.anonymous&&!opt.long||card.groups.every(g=>!g.title)))
    check(id+'-previous',()=>card.prior.topic===1&&(!opt.repeat||card.prior.title===card.here.title&&card.here.title.length>0))
    check(id+'-compact',()=>bytes<1600&&JSON.stringify(readAtlas(card))===body,{bytes})
    check(id+'-quote',()=>currentQuote(focus)?.number===n)
    check(id+'-unrecoverable',()=>!composeAtlas(focus,{...here,branch:'dropped'},before))
   }
  }
  if(kind==='shape'){
   const {card}=main(7)
   const edits={
    null:o=>null,version:o=>({...o,v:2}),missing:o=>{delete o.here},sections:o=>o.total=10000,zero:o=>o.total=0,
    extra:o=>o.extra='value',positionLeak:o=>o.here.record='value',titleLeak:o=>o.groups[0].text='value',
    gap:o=>o.groups[1].from++,overlap:o=>o.groups[2].from--,end:o=>o.groups.at(-1).to--,
    deficit:o=>o.groups[0].topics=0,tooMany:o=>o.groups[0].notes=121,negative:o=>o.groups[0].notes=-1,
    validTopicCount:o=>o.here.topic=18,fraction:o=>o.groups[0].to=1.2,overlong:o=>o.groups[0].title='这是无关原句不应进入整场目录',
    redacted:o=>o.here.title='仅限内部',link:o=>o.prior.title='http abc',zeroWidth:o=>o.groups[0].title='隐\u200b名',
    placeholder:o=>o.groups[0].title='原文片段 9',address:o=>o.here.title='123456',phone:o=>o.groups[0].title='１５９１５８４',
    unsafe:o=>o.here.title='账号口令',separator:o=>o.groups[0].title='   ',same:o=>o.prior={...o.here},few:o=>o.groups=[{from:1,to:7,topics:7,notes:560,title:''}],
    label:o=>o.here.title='t1',wrongArray:o=>o.groups={},roles:o=>o.prior.page=-1,extraGroup:o=>o.groups.push(o.groups.at(-1)),
    guessed:o=>o.here.title='未确认',unstable:o=>o.here.title='待核',name:o=>o.here.title='郑先生',
   }
   check('accept',()=>JSON.stringify(readAtlas(card))===JSON.stringify(card))
   for(const [id,fn]of Object.entries(edits)){
    const test=structuredClone(card),replaced=fn(test)
    check(id,()=>readAtlas(id==='version'||id==='null'?replaced:test)===null)
   }
  }
  if(kind==='proof'){
   const make=()=>main(2)
   const mutations={
    draft:x=>x.rows[1].draft=true,pending:x=>x.session.records[1].checking=true,
    private:x=>x.session.records[1].visibility='private',speaker:x=>x.rows[1].speakerReview=true,
    unverified:x=>x.rows[1].unverified=true,hidden:x=>x.session.records[1].hidden=true,
    nocomplete:x=>x.rows[1].final=false,removed:x=>x.session.records[1].withdrawn=true,
    old:x=>x.rows[1].revision++,blocked:x=>x.projection.blocked.add(1),withdrawn:x=>x.projection.withdrawn.add(1),
    duplicate:x=>x.rows[0].sourceId=x.rows[1].sourceId,privateSame:x=>x.session.records[0].speaker='展馆',
    rawChanged:x=>x.session.records[1].text='其他公开项目',newBit:x=>x.projection.knowledge.nodes[3].generated=true,
    many:x=>x.projection.knowledge.nodes[3].refs.push(x.projection.knowledge.nodes[1].refs[0]),
    stale:x=>x.projection.knowledge.nodes[3].refs[0].start=2,raced:x=>x.visible.shortFocus='temporary',
    wrongPage:x=>x.section.index=0,noGrant:x=>x.graph.closing=true,
    anonymous:x=>x.projection.knowledge.nodes[3].names=['尚未授权'],conflict:x=>x.projection.knowledge.nodes[3].requires=[{sourceId:'other'}],
    mismatch:x=>x.projection.knowledge.nodes[3].label='场内演练',duplicatePublic:x=>x.projection.publicIds.set('other','q2-1'),
    assembly:x=>x.graph.branches[1].groups[0].items[0].formula='x',photo:x=>x.graph.branches[1].groups[0].items[0].poster=true,
    tour:x=>x.view.tour='play',fit:x=>x.view={fit:true},unknown:x=>x.view={focusId:'unknown'},wrongSession:x=>x.session.id='elsewhere',
    activity:x=>x.rows[1].event='draft',mic:x=>{x.session.records[1].recorded=false;x.session.records[1].audio='private'},
    ambiguous:x=>{x.session.records[1].text=x.rows[1].text=x.rows[1].text.repeat(2);x.projection.knowledge.nodes[3].refs[0].end=x.rows[1].text.length},
    unsafe:x=>x.rows[1].text=x.session.records[1].text=x.rows[1].text+'仅限内部',
   }
   for(const [key,fn]of Object.entries(mutations)){
    const {focus}=make();fn(focus)
    if(key==='raced')focus.view=null
    if(key==='mic'){
     const quote=currentQuote(focus)
     check(key,()=>!!quote&&!JSON.stringify(quote).includes('private')&&!('audio' in quote))
    }else check(key,()=>!currentQuote(focus))
   }
   const yes=make()
   check('direct',()=>currentQuote(yes.focus).number===2)
   check('whole',()=>currentQuote(yes.focus).whole===true)
   check('reference',()=>currentQuote(yes.focus).revision===1)
   check('public-words',()=>Object.keys(currentQuote(yes.focus)).sort().join(',')==='id,number,revision,start,text,whole')
  }
  if(kind==='change'){
   const edits={
    priorGone:x=>x.projection.publicIds.delete('t1'),priorSourceGone:x=>x.projection.publicIds.delete('p:r1:1'),
    priorMoved:x=>x.projection.publicIds.set('p:r1:1','q2-2'),branchAlias:x=>x.projection.publicIds.set('alt-id','b1'),
    priorBlocked:x=>x.projection.blocked.add(0),priorHidden:x=>x.rows[0].private=true,
    priorRetired:x=>x.rows[0].revision++,priorWithdrawn:x=>x.projection.withdrawn.add(0),
   }
   for(const [name,fn]of Object.entries(edits)){
    const {focus,here,before}=main(2)
    fn(focus)
    const card=composeAtlas(focus,here,before)
    check(name,()=>!card||!card.prior)
   }
   for(const n of ['currentGone','addressReused','missingActive','crossed','wrongSelection','staleOwner']){
    const {focus,here,before}=main(2)
    if(n==='currentGone')focus.projection.publicIds.delete('t2')
    if(n==='addressReused')focus.projection.publicIds.set('p:r2:1','q2-2')
    if(n==='missingActive')focus.graph.activeId='q1-1'
    if(n==='crossed')focus.visible.sessionSection=0
    if(n==='wrongSelection')focus.view={focusId:'q2-2'}
    if(n==='staleOwner')focus.projection.blocked.add(1)
    check(n,()=>!composeAtlas(focus,here,before))
   }
  }
  assert.ok(out.length)
  assert.deepEqual(out.filter(v => !v.ok), [])
}

test('同场达到上限、拆段、改口和撤下时只允许明确的公开证据', () => run('base'))
test('跨 2 到 200 段仅发布有边界的目录摘要及所在位置', () => run('scale'))
test('拒绝多余字段、矛盾位置、错位范围与不可公开的标题', () => run('shape'))
test('讲者查原话时逐一检查原记录、可见内容、来源和当前修订', () => run('proof'))
test('活动位置和上次位置都不能复用已撤回、已更换或不再唯一的地址', () => run('change'))
