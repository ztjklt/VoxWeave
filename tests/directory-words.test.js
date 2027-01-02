import test from 'node:test'
import assert from 'node:assert/strict'
import { directoryWords, directoryTabs, directoryBadges, detailDrawings } from '../src/pen/directoryWords.js'
import { fieldIndex } from '../src/fieldIndex.js'

function sample(label='晚风', options={}) {
  const base = {x:0,y:0,w:600,h:250}
  const topic = {...base,kind:'core',id:'c1',owner:'c1',label:'气象',x:-940}
  const point = {...base,kind:'note',id:'p1',owner:'c1',label,...options}
  const second = {...base,kind:'core',id:'c2',owner:'c2',label:'餐厅',x:940,y:800}
  const other = {...base,kind:'note',id:'p2',owner:'c2',label:'水果',y:800}
  const nodes=[topic,point,second,other]
  const world={simpleMotion:true,engineVersion:2,extent:{x:0,y:0,w:6300,h:7100},nodes,
    byId:new Map(nodes.map(n=>[n.id,n]))}
  const layout=fieldIndex(world,{width:1440,height:800,top:0},{current:other})
  const read=(pins=[],locators=[])=>directoryWords(world,layout,[layout.rows[0]],pins,locators)
  return {point,topic,other,nodes,world,layout,read}
}

test('缩图路标来自该页当前可见的字，标题、页码、点和图均原样保留',()=>{
  const {world,layout,point,read}=sample()
  const original=structuredClone({world,layout})
  assert.deepEqual(read().map(w=>w.word),['晚风'])
  assert.deepEqual({world,layout},original)
  point.label='下班后我们乘坐列车经过农田。'
  const [a]=read()
  assert.ok(a.word.length>=2 && point.label.includes(a.word))
  assert.ok(a.size>=14 && a.w<=point.w*layout.scale && a.h<=point.h*layout.scale)
  assert.equal(a.id,'p1')
  assert.deepEqual(directoryWords(world,layout,[{...layout.rows[0]}]),[])
  const second=directoryWords(world,layout,[layout.rows[1]])
  assert.deepEqual(second.map(w=>w.word),['水果'])
})

test('隐藏材料和歧义不会在缩放或换页时出现，撤掉上级时连同下级清空',()=>{
  const {topic,point,nodes,world,read}=sample()
  point.performance={kind:'spread',picture:'verse'}
  assert.equal(read().length,1)
  delete point.performance
  for(const key of ['redacted','partial','revoked','provisional','private','draft','review','removed','masked',
    'gapReview','speakerReview','captionCheck','withdrawn','hidden','needsReview','checking']){
    for(const n of [topic,point]){
      n[key]=true
      assert.deepEqual(read(),[],key)
      delete n[key]
    }
  }
  for(const key of ['allowed','visible','public','final']){
    point[key]=false
    assert.deepEqual(read(),[],key)
    delete point[key]
  }
  nodes.push({...point})
  assert.deepEqual(read(),[])
  nodes.pop()
  world.byId.set(point.id,{...point})
  assert.deepEqual(read(),[])
  world.byId.set(point.id,point)
  nodes.shift()
  assert.deepEqual(read(),[])
})

test('不缩写改口、否认、问题、引述、单位、账号和型号，也不碰小图、已有图和待补图',()=>{
  for(const phrase of ['没有结果','我刚才说错了回程日期','你会做饭吗？','“换一张图”','从未付款','假如摘花',
    '每台499美元','-7小时','ZX-16','ABC123','No payment','有图@example.test','三亿元','收回刚才的结论'])
    assert.deepEqual(sample(phrase).read(),[],phrase)
  for(const x of [{poster:true},{image:'自带'},{w:155},{h:80},{formula:{}},{hasNotes:true},{artSlot:{}},
    {performance:{kind:'spread'},h:350},{h:350,penKey:'rain'},{annotation:true},{sceneLabel:'插话'},{allowArt:false}])
    assert.deepEqual(sample('晨雾',x).read(),[])
})

test('避让当前、上一点、编号与它们的引线，视图变窄时直接留白',()=>{
  const {layout,world,read}=sample()
  const {x,y}=read()[0]
  assert.deepEqual(read([{x,y,w:22,h:20}]),[])
  assert.deepEqual(read([],[{x,y,radius:15}]),[])
  assert.deepEqual(read([{x:x+50,y,origin:{x:x-50,y},w:22,h:20}]),[])
  layout.scale/=2
  assert.deepEqual(read(),[])
  layout.scale*=2
  world.simpleMotion=false
  assert.deepEqual(read(),[])
  world.simpleMotion=true
  world.bridge={}
  assert.deepEqual(read(),[])
})

test('定位只用公开卡片，不读原音、说明、历史或私密附件',()=>{
  const {point,world,read}=sample()
  for(const key of ['detail','source','records','transcript','secret','privateNote'])
    for(const target of [point,world])
      Object.defineProperty(target,key,{ get(){throw Error('不得读取')} })
  assert.equal(read()[0].word,'晚风')
})

test('窄窗能放下十四像素的完整词时不把整页留空',()=>{
  const {layout,read}=sample('岩石')
  layout.type=14
  assert.equal(read()[0].size,14)
  assert.equal(read()[0].word,'岩石')
  layout.scale=.049
  assert.deepEqual(read(),[])
})

function miniature(label = '公交车进站。', props = { penWord:'公交车', penKey:'bus' }) {
  const {point,topic,other,world,nodes} = sample(label, props)
  world.extent.h = 26000
  topic.label = '片段 12'
  const layout = fieldIndex(world,{width:1440,height:800,top:0},{current:other})
  const [row] = layout.rows
  const anchor = {x:layout.map/2,y:layout.height/2}
  const pins = [{row,...anchor,w:26,h:21,origin:anchor}]
  const tabs = (stamps=[],blocks=[]) => directoryTabs(world,layout,[row],pins,blocks,stamps)
  const badges = (out=[],labels=[]) => directoryBadges(world,layout,[row],pins,out,labels)
  return {point,topic,other,world,nodes,layout,row,pins,tabs,badges}
}

test('长图空白页边标出同一处已发表的完整物件名，不截成后两字',()=>{
  const {row,tabs,layout,world,pins,point}=miniature()
  const before = structuredClone({world,layout,pins})
  const [m]=tabs()
  assert.equal(m.word,'公交车')
  assert.equal(m.id,point.id)
  assert.equal(m.ink,'bus')
  assert.equal(m.row,row)
  assert.ok(m.size>=14 && m.w/2<m.x && m.x+m.w/2<layout.map &&
    m.y-m.h/2>0 && m.y+m.h/2<layout.height)
  assert.deepEqual({world,layout,pins},before)
  assert.deepEqual(tabs([{id:point.id,word:'进站'}]),[])
  assert.deepEqual(directoryTabs(world,layout,[row],[]),[])
  assert.deepEqual(directoryTabs(world,layout,[{...row}],pins),[])
  assert.deepEqual(directoryTabs(world,layout,[layout.rows[1]],pins),[])
  assert.deepEqual(tabs([], [{x:m.x,y:0,origin:{x:m.x,y:layout.height},radius:layout.map}]),[])
  layout.scale=layout.map/world.extent.w
  assert.deepEqual(tabs(),[])
})

test('页边与索引图只复用有效的词和题名，错配、旧图及相近词都不借用',()=>{
  const {point,row,badges,tabs}=miniature()
  assert.equal(badges().get(row),'bus')
  assert.equal(badges(tabs()).size,0)
  assert.equal(badges([],[{id:point.id}]).size,0)
  point.penKey='bike'
  assert.ok(tabs().every(t=>!t.ink))
  assert.equal(badges().size,0)
  point.penKey='bus'
  row.label='新路线'
  assert.equal(badges().size,0)
  for(const phrase of ['公交车模型图。','不再展示公交车','公交车？','“公交车”','撤回公交车','公交车售票10元']){
    const m=miniature(phrase)
    assert.ok(m.tabs().every(t=>!t.ink),phrase)
    assert.equal(m.badges().size,0,phrase)
  }
})

test('隐藏、更正、重复编号、留给原件的位子都不绘制第二份',()=>{
  const {point,topic,world,tabs,badges,nodes,layout}=miniature()
  for(const key of ['redacted','partial','revoked','private','withdrawn','masked','draft','needsReview','review']){
    for(const n of [point,topic]){
      n[key]=true
      assert.deepEqual(tabs(),[],key)
      assert.equal(badges().size,0,key)
      delete n[key]
    }
  }
  for(const key of ['image','artSlot','manual','paired','annotation','actorId','generated','hasNotes','poster']){
    point[key]=true
    assert.deepEqual(tabs(),[],key)
    assert.equal(badges().size,0,key)
    delete point[key]
  }
  nodes.push({...topic})
  assert.deepEqual(tabs(),[])
  nodes.pop()
  point.performance={action:'revise'}
  assert.deepEqual(tabs(),[])
  delete point.performance
  for(const key of ['detail','source','records','transcript','privateNote'])
    for(const obj of [world,point])
      Object.defineProperty(obj,key,{get(){throw Error('不能拿私有字段')} })
  assert.equal(tabs().length,1)
  assert.equal(badges().size,1)
  layout.hidden=true
  assert.deepEqual(tabs(),[])
  assert.equal(badges().size,0)
})

test('不为添加索引图缩窄长标题，不占原图位置，不因视口切换恢复失效图',()=>{
  const m=miniature()
  m.layout.room=130
  assert.equal(m.badges().size,0)
  m.layout.room=730
  m.row.evidence=true
  assert.equal(m.badges().size,0)
  m.row.evidence=false
  m.world.bridge={}
  assert.equal(m.badges().size,0)
  assert.deepEqual(m.tabs(),[])
  delete m.world.bridge
  m.point.label='自行车'
  assert.equal(m.badges().size,0)
  assert.ok(m.tabs().every(t=>t.word==='自行车' && !t.ink))
})

test('全图边签不单独摘出数量、序数、指示词与量词，保留有意义的整词',()=>{
  const numbers=['十六','第一百','第三十五','零四','几百','这位','那些','下一页','下一个','前两本','某几个','上一条','更多','若干','第几个','这几个','前一位']
  for (const fragment of numbers) {
    const {read} = sample(fragment)
    assert.deepEqual(read().map(q=>q.word),[],fragment)
  }
  for (const word of ['森林','三明治','星期一','十字路口','天文台','下一代电池','第一作者','二胡','一体机']) {
    const {read} = sample(word, {w:1420})
    assert.deepEqual(read().map(q=>q.word),[word],word)
  }
})

test('长句中孤立量词不替代附近可读的完整词',()=>{
  for (const [text, wanted] of [
    ['这位读者等了一阵','读者'],
    ['有好几百辆巴士过来了','巴士'],
    ['上个周末大家都出来了','周末'],
  ]) {
    const {read}=sample(text,{w:1420})
    assert.deepEqual(read().map(q=>q.word),[wanted],text)
  }
})

test('明确含有数量的原句仍逐句保护，不能为了出现路标而局部摘取',()=>{
  for (const label of ['前一个周末大家都出去了','今天卖出一百个橙子。','昨日的河水下降了五米。']) {
    assert.equal(sample(label,{w:1420}).read().length,0,label)
  }
})

test('原文详情只复用该点明确可见的笔迹，页眉、其他摘录与撤下的素材不能提供插图',()=>{
  const content = miniature()
  const {world, layout, row, topic, point, nodes}=content
  const shown=()=>detailDrawings(world,layout,row)
  const before=structuredClone({world,layout})
  assert.deepEqual([...shown()], [[point.id,{key:'bus',word:'公交车'}]])
  assert.deepEqual({world,layout},before)
  assert.equal(detailDrawings(world,layout,{...row}).size,0)
  assert.equal(detailDrawings(world,{...layout,hidden:true},row).size,0)
  assert.equal(detailDrawings(world,layout,layout.rows[1]).size,0)
  assert.equal(detailDrawings({...world,bridge:{}},layout,row).size,0)
  for(const key of ['withdrawn','suppressed','redacted','removed','review','partial','draft','private','needsReview',
    'masked','revoked','hidden','captionCheck','speakerReview','provisional','gapReview','checking']) {
    for(const n of [topic,point]){
      n[key]=true
      assert.equal(shown().size,0,key)
      delete n[key]
    }
  }
  for(const key of ['public','visible','allowArt','allowed','final']){
    for(const n of [topic,point]){
      n[key]=false
      assert.equal(shown().size,0,key)
      delete n[key]
    }
  }
  for(const key of ['image','generated','poster','manual','live','formula','hasNotes','artSlot','paperBlank',
    'paperSober','paperProof','actorId','paired','sceneLabel','annotation','paperQuiet']){
    point[key]=true
    assert.equal(shown().size,0,key)
    delete point[key]
  }
  point.detail='我说的不是公交车进站。'
  assert.equal(shown().size,0)
  delete point.detail
  nodes.push({...point})
  assert.equal(shown().size,0)
  nodes.pop()
  point.penKey='bike'
  assert.equal(shown().size,0)
  point.penKey='bus'
  point.label='两辆公交车都不是我们的。'
  assert.equal(shown().size,0)
})
