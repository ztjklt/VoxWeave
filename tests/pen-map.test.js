import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { collections, inkSubject, illustrationCue, spreadDrawing } from '../src/pen/library.js'
import { penDrawing, drawPen } from '../src/pen/drawing.js'
import { availablePlacement, inkPlacement, visiblePoint } from '../src/pen/placement.js'
import { directoryMarks } from '../src/pen/directoryMarks.js'
import { fieldIllustrations } from '../src/fieldIllustrations.js'
import { layoutField } from '../src/fieldLayout.js'
import { motionPoint } from '../src/motionScore.js'
import { manualPen, penImage } from '../src/pen/manual.js'
import { measurePair } from '../src/motion/measurePair.js'
import { passageWords } from '../src/motion/passageWords.js'

const item = (text, fields) => ({ id:'pt', role:'claim', text, ...fields })
const note = (label, fields) => ({ ...item(label), kind:'note', label, panel:true, w:632, h:280, ...fields })
const standard = (text, fields) => illustrationCue(note(text, fields))?.id
const graph = (label, text, fields = {}) => ({
  theme:'ink', narrated:true, engineVersion:2, activeId:'pt', sceneMode:'talk', links:[],
  branches:[{ id:'chapter',label,groups:[{id:'g',label:'',items:[item(text,fields)]}] }],
})
const doc = {createElement:name=>{assert.equal(name,'canvas');return createCanvas(1,1)}}

test('每张原稿都有独立、有效且时序连续的分笔，不截纸边',()=>{
  const keys = new Set(), names = new Set(), strokes = new Set()
  for (const [,pack] of collections) for (const entry of pack) {
    const [key,title,terms,marks] = entry
    assert.equal(inkSubject(key),entry)
    assert.match(key,/^[a-zA-Z]{1,27}$/)
    assert.equal(keys.has(key),false,key)
    assert.equal(names.has(title),false,title)
    const pattern = marks.join('|')
    assert.equal(strokes.has(pattern),false,key)
    strokes.add(pattern); keys.add(key); names.add(title)
    assert.ok(terms.split(/\s+/).every(word=>word.length>=2),key)
    assert.ok(marks.length>=9,key)
    const shape = penDrawing(entry)
    assert.ok(shape.strokes.length >= marks.length,key)
    let last = 0
    for (const {at,span,d,line,len,fill,size,ribbon} of shape.strokes) {
      assert.ok(at >= last && span>0 && at+span<=1 && len>0 && line.length>1 && (fill || size),key)
      assert.match(d,/^M[\d. ]+/)
      assert.doesNotMatch(d+ribbon,/NaN|undefined|Infinity/)
      assert.ok(line.every(p=>p.x>1 && p.x<239 && p.y>1 && p.y<209),key)
      last = at+span
    }
    assert.ok(last>.9,key)
  }
  assert.ok(keys.size >= 400)
})
test('轮廓和上色随各自落笔生长，0 进度留白，完成帧确定',()=>{
  const g = createCanvas(240,210).getContext('2d')
  function frame(t) {
    g.clearRect(0,0,240,210)
    drawPen(g,inkSubject('teapot'),t)
    const img=g.getImageData(0,0,240,210)
    return [img.data, img.data.reduce((sum,n,i)=>sum+Number(i%4===3 && n!==0),0)]
  }
  assert.equal(frame(0)[1],0)
  const [a,n]=frame(.08), [b,m]=frame(.56), [c,k]=frame(1)
  assert.ok(n>0 && m>n && k>m)
  assert.notDeepEqual(a,b)
  assert.deepEqual(frame(1)[0],c)
  assert.equal(g.globalAlpha,1)
})
test('旧场景名与新画同名时，以观众实际看到的词为准',()=>{
  function match(word, patch) {
    return spreadDrawing({id:'p',owner:'p',kind:'spread',layout:'map',action:'introduce',
      word,picture:'engine',source:word,phrase:word,...patch})?.[0]
  }
  assert.equal(match('电脑'),'laptop')
  assert.equal(match('发动机'),'engine')
  assert.equal(match('手机'),'phone')
  assert.equal(match('鼠标'),'mouse')
  assert.equal(match('引擎',{source:'搜索引擎',phrase:'搜索引擎'}),undefined)
  for(const fields of [{source:'旧句'},{manual:true},{owner:'other'},{action:'revise'},{cover:true}])
    assert.equal(match('手机',fields),undefined)
})
test('明确口语允许诙谐反应，医疗、事故、引述、撤回和歧义不能借词逗趣',()=>{
  assert.equal(standard('前排吃瓜，小板凳坐好。'),'melonSeat')
  assert.equal(standard('我只好假装淡定。'),'paddle')
  const jokes = new Set(collections.slice(-2).flatMap(([,p])=>p.map(([key])=>key)))
  for(const label of ['我在医院里假装淡定。','我目睹了连环追尾。','我向审计员假装淡定。','我拍摄了救援现场，快来看前排吃瓜。',
      '引述他的原话，我假装淡定。','他在报告里说表面很稳，发生了事故。','不给大家看，我在前排吃瓜。','患者的心跳加速。'])
    assert.ok(!jokes.has(standard(label)),label)
  for (const fields of [{revoked:true},{allowArt:false},{pending:true,partial:true},{draft:true},{image:'supplied'},
    {detail:'旧稿已经撤回，我假装淡定。'},{artSlot:{term:'占位'}},{private:true},{visible:false},{penKey:'eureka'}])
    assert.equal(standard('我假装淡定。',fields),undefined)
})
test('临时摘录升为正式章节后，同词同图、同一对度量，正式关系和原图仍优先',()=>{
  const text = '在教室使用显微镜。'
  const fares = '一张15元的车票，一张20元的门票。'
  for(const title of ['片段 7','游学安排']) {
    const g = graph(title,text)
    const before = structuredClone(g)
    const map = p=>layoutField(p,{simpleMotion:true}).byId.get('pt')
    const p = map(g)
    assert.deepEqual(g,before)
    assert.equal(p.penKey,'microscope')
    assert.equal(illustrationCue(p)?.id,p.penKey)
    const score=motionPoint(p,{id:'chapter',label:title})
    assert.equal(score.parts[score.anchor],'显微镜')
    assert.equal(score.parts.join(''),text)
    assert.ok(motionPoint(map(graph(title,fares)),{id:'chapter',label:title}).measures)
    for(const patch of [{image:'original'},{artSlot:{id:'a'}},{allowArt:false},{draft:true},{mark:{kind:'other'}}])
      assert.equal(map(graph(title,text,patch)).penKey,undefined)
    assert.equal(layoutField(g,{simpleMotion:false}).byId.get('pt').penKey,undefined)
  }
})
test('时钟与日历不冒充另外一笔钱，含第三项或改口的句子不拆成双栏',()=>{
  const text = '工装18元，手套6元'
  const pair = pre=>measurePair(item(text,{detail:pre+text}))
  for (const a of ['12月9日，','3点05分，','23:45:12，','']) assert.equal(pair(a)?.cells.length,2,a)
  for (const a of ['零件10元，','预估金额8美元，','不是这些钱，','3点5元，','99:95，','取消前面的，'])
    assert.equal(pair(a),undefined,a)
})
test('短英文名称保留原有空白，保留温度、金额和撤回语气',()=>{
  for (const name of ['Paper Lab','Water Air Pro','Blue  Map']) {
    const label='我们参观了'+name+'总部。'
    const parts=motionPoint(note(label),{id:'b',label:'走访'}).parts
    assert.ok(parts.includes(name))
    assert.equal(parts.join(''),label)
    assert.ok(passageWords(label,'总部').some(p=>p.text===name))
  }
  const text='读数不是 47 kg，而是 21 kg。'
  assert.equal(motionPoint(note(text),{id:'b',label:'数据'}).parts.join(''),text)
})
test('手选插图能直接用 PNG 打开，改过像素、伪标记或旧稿只显示原图',async()=>{
  const png = penImage(inkSubject('planet'),doc)
  const other = penImage(inkSubject('bike'),doc)
  assert.equal((await loadImage(png)).width,720)
  assert.equal((await loadImage(png)).height,630)
  assert.equal(manualPen(png,doc),'planet')
  assert.equal(manualPen(png.slice(0,130)+other.slice(130),doc),undefined)
  assert.equal(manualPen(png+'a',doc),undefined)
  assert.equal(manualPen(other.slice(0,72),doc),undefined)
  assert.equal(manualPen('data:image/png;base64,broken',doc),undefined)
  assert.equal(manualPen(other,null),undefined)
})
test('手选画稿仅建议唯一可见且未配图的观点',()=>{
  const label='工作记录', text='整理成档案。', original=graph(label,text)
  const hit=visiblePoint(original,'pt')
  const row={label,points:[text]}
  const proposal=(outline,photos)=>inkPlacement({fallback:{outline,photos}},hit)
  assert.equal(hit,text)
  assert.deepEqual(proposal([row]),{label,anchor:text})
  assert.equal(proposal([row,row]),undefined)
  assert.equal(proposal([row],{[label]:{src:'original'}}),undefined)
  assert.equal(visiblePoint(graph(label,text,{private:true}),'pt'),undefined)
  assert.equal(visiblePoint(graph(label,text,{image:'image'}),'pt'),undefined)
  assert.equal(visiblePoint(graph(label,text,{artSlot:{}}),'pt'),undefined)
})

test('选择后撤回、重复和隐藏同时约束版面、表格与本地配图',()=>{
  const label='路上', text='我拿起手机。'
  const row={label,points:[text]}
  const clean = {fallback:{outline:[row]}}
  assert.equal(availablePlacement(clean,null,label,text),true)
  assert.equal(availablePlacement(clean,null,label,'其他点'),false)
  assert.equal(availablePlacement({failed:true},clean.fallback,label,text),false)
  const clone = graph(label,text)
  clone.branches[0].groups[0].items.push(item('水壶。'))
  assert.equal(visiblePoint(clone,'pt'),undefined)
  for (const key of ['private','revoked','removed','withdrawn','hidden','suppressed','redacted','masked','allowed','visible','public','allowArt']) {
    const fields={[key]:!['allowed','visible','public','allowArt'].includes(key)}
    const session={outline:[{...row,...fields}]}
    assert.equal(availablePlacement({fallback:session},null,label,text),false,key)
    assert.equal(visiblePoint(graph(label,text,fields),'pt'),undefined,key)
    assert.equal(inkPlacement({fallback:session},text),undefined,key)
    assert.equal(measurePair({text:'小号32元，大号48元。',role:'claim',...fields}),undefined,key)
    const old=graph(label,text,{image:'original',penKey:'phone',penWord:'手机',...fields})
    for (const scenes of [true,false]) {
      const w=layoutField(old,{scenes,simpleMotion:true})
      const n=w.byId.get('pt')
      assert.ok(!n.image && !n.penKey && !n.performance,key)
      assert.equal(fieldIllustrations(w.nodes).has('pt'),false,key)
    }
    assert.equal(old.branches[0].groups[0].items[0].image,'original')
  }
})
test('缩略笔痕只用当前索引点的位置，绝不读取原文或盖住照片',()=>{
  const n={x:0,y:0,w:40,h:30,get label(){throw Error('不可读')}}
  const byId = new Map([['only',n],['photo',{x:64,y:72,w:24,h:18,image:'photo'}]])
  const w={byId,extent:{x:0,y:0}}
  const make=(members)=>directoryMarks(w,{map:440,height:180,scale:1,rows:[{number:1,members}]})
  assert.equal(make(['only'])[0].body.startsWith('M201.3 '),true)
  assert.deepEqual(make(['only','only','unknown','photo']),make(['only']))
  assert.deepEqual(make(['unknown','photo']),[])
})
