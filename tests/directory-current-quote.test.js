import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutField } from '../src/fieldLayout.js'
import { fieldOrientation } from '../src/fieldOrientation.js'
import { fieldIndex, indexPage, indexPins, locationPins, indexDestination } from '../src/fieldIndex.js'
import { compactDirectory } from '../src/pen/directoryMarks.js'
import { directoryWords, directoryTabs, bookmarkTarget } from '../src/pen/directoryWords.js'

function tour(retained = false) {
  const objects = '印刷厂 邮筒 自行车 面包 横梁 茶馆 布料 书店 钢琴 火车 壁画 照相馆 捐赠箱 大钟 打印机 幼苗 灯笼 停车场 小提琴 剪刀 消防车 公交车'.split(' ')
  const branches = objects.map((object,i) => ({
    id: 'b'+i, label: '片段 '+(i+1), groups: [{ label: '', items: [
      {id:'a'+i,role:'claim',text:'从街角可以看到'+object,cue:i*3+1},
      {id:'m'+i,role:'claim',text:'场地已经重新布置好了',cue:i*3+2},
      {id:'z'+i,role:'claim',text:i===20?'访客从北门进场':i===21?'行人改走南侧通道':'工作人员正在等候',cue:i*3+3},
    ] }],
  }))
  const graph={engineVersion:2,theme:'ink',narrated:true,sceneMode:'auto',activeId:'z21',branches,links:[]}
  const initial=layoutField(graph,{simpleMotion:true})
  if(!retained)return initial
  const placements=Object.fromEntries(branches.map(({id})=>{
    const core=initial.byId.get(id)
    const nodes=initial.nodes.filter(n=>n.owner===id)
    const l=Math.min(...nodes.map(n=>n.x-n.w/2)),r=Math.max(...nodes.map(n=>n.x+n.w/2))
    return [id,{side:core.side,x:(l+r)/2*1.22,y:core.y*1.44,w:1120,h:1050}]
  }))
  return layoutField({...graph,placements},{simpleMotion:true})
}

function read(world, width, height=357, previous='z20', page, inset=0) {
  const orientation = fieldOrientation(world, previous)
  const layout = indexPage(fieldIndex(world,{width,height,top:0},orientation),inset)
  const first = (page ?? layout.page)*layout.count
  const rows = layout.hidden ? [] : layout.rows.slice(first, first + layout.count)
  const pins = indexPins(world,layout,rows,orientation)
  const spots = locationPins(world,layout,orientation)
  const words = directoryWords(world,layout,rows,pins,spots)
  const compact = compactDirectory(world,layout)
  const render = guide => directoryTabs(world,layout,rows,pins,spots,words,compact,guide)
  return { world,layout,orientation,rows,pins,spots,words,compact,render,tabs:render(orientation) }
}

function check(page) {
  const {tabs,world,layout,rows,pins,spots,words} = page
  const {scale,map,height} = layout
  const x = n => (n.x-world.extent.x)*scale+map/2
  const y = n => (n.y-world.extent.y)*scale+height/2
  const blocks = world.nodes.map(n=>[x(n),y(n),n.w*scale,n.h*scale])
  for(const wire of world.wires)for(let i=1;i<wire.points.length;i++){
    const a=wire.points[i-1], b=wire.points[i]
    blocks.push([(x(a)+x(b))/2,(y(a)+y(b))/2,Math.abs(x(a)-x(b)),Math.abs(y(a)-y(b))])
  }
  for(const p of [...pins,...spots,...words]){
    const q=p.origin||p
    blocks.push([(p.x+q.x)/2,(p.y+q.y)/2,(p.w||2*p.radius)+Math.abs(p.x-q.x),
      (p.h||2*p.radius)+Math.abs(p.y-q.y)])
  }
  for(const tab of tabs){
    const {x,y,w,h,id,label,word,ink,row}=tab
    assert.ok(x-w/2>=0&&x+w/2<=map&&y-h/2>=0&&y+h/2<=height)
    assert.ok(row.members.includes(id)&&rows.includes(row)&&pins.some(p=>p.row===row))
    assert.ok(label===world.byId.get(id).label&&label.includes(word))
    for(const [cx,cy,cw,ch] of blocks) assert.ok(Math.abs(x-cx)>=(w+cw)/2+2||Math.abs(y-cy)>=(h+ch)/2+2)
    blocks.push([x,y,w,h])
    const target=bookmarkTarget(world,layout,rows,tab)
    assert.deepEqual(target,{id,mark:row.mark})
    assert.equal(indexDestination({current:{mode:{fit:true},world}},world,target),id)
    if (tab.guide) {
      assert.equal(page.orientation[tab.guide].id, id)
      assert.equal(page.orientation[tab.guide].label,label)
      assert.ok(tab.size>=16)
      if (tab.lines) {
        assert.equal(tab.lines.join(''),label)
        assert.ok(!ink)
      }
    }
  }
}

for(const width of [872,1840])test('矮窗不能把同章另一句的小图标成当前或上一项 '+width,t=>{
  const page=read(tour(),width)
  assert.ok(page.compact)
  t.diagnostic(JSON.stringify(page.tabs.map(t=>[t.row.number,t.id,t.word,t.shape,t.guide])))
  for (const [kind,point] of Object.entries(page.orientation)){
    const bookmark=page.tabs.find(t=>t.guide===kind)
    assert.equal(bookmark?.id,point.id)
    assert.equal(bookmark.word,point.label)
    assert.equal(bookmark.label,point.label)
    assert.equal(bookmark.row.id,kind==='current'?'a21':'a20')
  }
  check(page)
})

test('全部卡片均容不下任何原词和小画时，仍能找到两个真实落点',t=>{
  const world=tour(true)
  for(const width of [872,1840]){
    const page=read(world,width)
    const plates=world.nodes.filter(n=>n.penKey&&Math.min(n.w,n.h)*page.layout.scale>=28)
    const cues=page.tabs.filter(t=>t.guide)
    t.diagnostic(JSON.stringify({width,compact:page.compact,words:page.words.length,plates:plates.length,
      cues:cues.map(t=>[t.guide,t.id,t.word,t.shape,t.size])}))
    assert.deepEqual([page.words.length,plates.length],[0,0])
    assert.deepEqual(cues.map(t=>t.id),['z20','z21'])
    assert.ok(cues.every(t=>t.lines&&t.word===t.label))
    check(page)
  }
})

test('同一列两个同尺寸的位置签不可倒置，与上下两句的实际次序一致',()=>{
  for(const retained of [false,true]){
    const page=read(tour(retained),872)
    const [a,b]=page.tabs.filter(t=>t.lines)
    assert.ok(a&&b&&Math.abs(a.x-b.x)<a.size)
    assert.ok((a.y-b.y)*(page.world.byId.get(a.id).y-page.world.byId.get(b.id).y)>0)
    check(page)
  }
})

test('同名章节仍按独有原句消歧，标题和旁签可分别跳到同枝不同的原句',()=>{
  const world=tour(true)
  world.byId.get('a21').label=world.byId.get('a20').label='街区走访'
  world.byId.get('m20').label='渡轮离开东岸'
  world.byId.get('m21').label='路灯重新亮起'
  const page=read(world,1840)
  const look={current:{world,mode:{fit:true}}}
  for(const guide of ['current','previous']){
    const suffix=guide==='current'?'21':'20'
    const tab=page.tabs.find(t=>t.guide===guide)
    assert.equal(tab.row.locatorLabel,'街区走访 · '+world.byId.get('m'+suffix).label)
    assert.equal(indexDestination(look,world,tab.row),'m'+suffix)
    assert.equal(indexDestination(look,world,bookmarkTarget(world,page.layout,page.rows,tab)),'z'+suffix)
  }
  check(page)
})

test('分页、窄屏、二维码避让和同枝前后句均不越界，普通比例和完整旧调用不变',()=>{
  const world=tour()
  const before=structuredClone(world)
  Object.setPrototypeOf(before.order,Object.getPrototypeOf(world.order))
  for(const [w,h,inset] of [[470,245,0],[740,311,0],[872,357,40],[1840,357,27],[1380,524,0],[1440,587,0]]) {
    const {layout}=read(world,w,h,'z20',undefined,inset)
    for(let i=0;i<layout.pages;i++){
      const p=read(world,w,h,'z20',i,inset)
      if(!p.compact)assert.deepEqual(p.tabs,p.render())
      else check(p)
    }
  }
  check(read(world,872,357,'m21'))
  assert.deepEqual(world,before)
})

test('已公开的定位依据失效、换页、碰到私密字段或重复项均保守退回',()=>{
  const world=tour()
  const {layout,rows,render,orientation,tabs}=read(world,1840)
  const current=tabs.find(t=>t.guide==='current')
  assert.ok(current)
  const point=world.byId.get(current.id), owner=world.byId.get(point.owner)
  const still=()=>render(orientation).some(t=>t.guide==='current')
  const target=()=>bookmarkTarget(world,layout,rows,current)
  for(const obj of [world,owner,point])
    for(const field of ['transcript','privateNote','source','records'])
      Object.defineProperty(obj,field,{get(){throw Error('不读取私有字段')}})
  assert.ok(still()&&target())
  for(const obj of [point,owner])for(const flag of ['revoked','private','withdrawn','noRecord','masked','speakerReview','draft','needsReview']){
    obj[flag]=true
    assert.equal(target(),undefined)
    assert.ok(!still())
    delete obj[flag]
  }
  assert.equal(bookmarkTarget(world,layout,rows.filter(r=>r!==current.row),current),undefined)
  world.nodes.push({...point})
  assert.equal(target(),undefined)
  assert.ok(!still())
  world.nodes.pop()
  point.label='换了新路线'
  assert.equal(target(),undefined)
  assert.ok(!still())
  point.label=current.label
  for(const text of ['真的走南门吗？','请不要去南门','“大家改走东门”','每位三十元']){
    point.label=text
    assert.ok(!read(world,1840).tabs.some(t=>t.guide==='current'))
  }
})
