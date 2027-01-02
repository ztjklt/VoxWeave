import assert from 'node:assert/strict'
import test from 'node:test'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'

function projected(final, item={}, shot={}, simpleMotion=true) {
  const graph = streamProjector('whisper-speakers').advance({final,speaker:1,time:4600,at:0,to:4.6}).graph
  const row = graph.branches[0].groups[0].items[0]
  if (row.performance) Object.assign(row.performance,shot)
  Object.assign(row,item)
  const before = structuredClone(graph)
  const f = layoutField(stabilizeField(graph),{simpleMotion})
  assert.deepEqual(graph,before)
  return f.byId.get(row.id)
}

test('空白的海报介绍能呈现贴海报的动作，印刷内容和已经开始的操作不能被替换',()=>{
  const text = '哥哥把海报贴到了墙上。'
  const result = projected(text)
  assert.equal(result?.penKey,'posterCorners')
  assert.equal(result.penWord,'把海报贴到了墙上')
  assert.equal(projected(text,{},{},false)?.performance?.kind,'print')
  const tool='我用印章在卡片上盖章。'
  assert.equal(projected(tool)?.penKey,'paperStamp')
  assert.deepEqual(projected(tool,{},{},false)?.performance?.items,[])
  for (const design of ['卡片上有印章。','卡片的图层有印章和标题。']) {
    const item=projected(design,{},{},false)
    assert.ok(item.performance?.items.some(layer=>layer.value==='印章'),design)
    assert.notEqual(projected(design)?.penKey,'paperStamp')
  }
  for (const final of ['海报。','同学递给我一张海报。','我还没贴海报。','讲义的题目是贴海报。','老师给我们看了一张海报。'])
    assert.notEqual(projected(final)?.penKey,'posterCorners',final)
  for (const flags of [
    {action:'inspect'},{action:'revise'},{flip:1},{inspectIndex:0},{main:'海报介绍'},
    {label:'另一张海报'},{expected:1},{unit:'张'},{statedTotal:2},{items:[{id:'f',label:'这是原图'}]},
    {separated:true},{priorSeparated:true},{relabelled:['f']},{changed:['f']},{manual:true},
    {content:'正文'},{sourceRecord:3},{image:'photo'},{caption:'已有说明'},{extra:true},
  ]) assert.notEqual(projected(text,{},flags)?.penKey,'posterCorners',JSON.stringify(flags))
})

test('盖章只替换空白卡片，后续翻面、手动选择和原稿优先',()=>{
  const text='我在卡片上盖了一个章。'
  assert.equal(projected(text)?.penKey,'paperStamp')
  assert.equal(projected(text,{},{},false)?.performance?.kind,'print')
  for (const suffix of ['卡片。','她在卡片上写了字。','我在卡片上盖章吗？','谁在卡片上盖章？','我没有在卡片上盖章。'])
    assert.notEqual(projected(suffix)?.penKey,'paperStamp',suffix)
  for (const flags of [{action:'inspect'},{flip:1},{label:'海报',accent:'海报'},{main:'原稿'},
    {items:[{id:'stamp',label:'原图'}]},{generated:true},{sourceRecord:'original'},{changed:['f']},{unknown:true}])
    assert.notEqual(projected(text,{},flags)?.penKey,'paperStamp',JSON.stringify(flags))
})

test('原位置有来源或解绑时保留禁止标记，不把清理出的空白当作新证据',()=>{
  for (const [text,id] of [['小吴在教室里贴海报。','posterCorners'],['姐弟俩在湖里划船。','boatInStep'],
    ['老师在卡片上盖章。','paperStamp']]) {
    assert.equal(projected(text)?.penKey,id,text)
    for (const change of [
      {source:'其他原话'},{phrase:'其他原话'},{owner:'other'},{id:'other'},{manual:true},{live:true},
      {poster:true},{artSlot:{state:'pending'}},{changed:['another']},{image:'source'},
    ]) assert.notEqual(projected(text,{},change)?.penKey,id,JSON.stringify(change))
    for (const row of [
      {image:'user.png'},{artSlot:{state:'pending'}},{poster:true},{asset:{id:'a'}},{sourceId:'b'},
      {source:'doc'},{captionCheck:true},{paperQuiet:true},{manual:true},{paperSober:true},{allowArt:false},
    ]) assert.notEqual(projected(text,row)?.penKey,id,JSON.stringify(row))
  }
})
