import test from 'node:test'
import assert from 'node:assert/strict'
import { collections, penCatalog, illustrationCue } from '../src/pen/library.js'
import { headingEdges, paperRole } from '../src/pen/headingEdges.js'
import { sourceOnly } from '../src/pen/intent.js'
import { spokenExcerpt } from '../src/spokenExcerpt.js'
import { layoutField } from '../src/fieldLayout.js'
import { stagePerformances } from '../src/motion/score.js'

function map(text, extra = {}, detail = text) {
  const p = { id:'p', text, detail, role:'claim', ...extra }
  const graph = { theme:'ink', engineVersion:2, sceneMode:'talk', narrated:true, activeId:'p',
    branches:[{id:'b', label:'片段 1', groups:[{id:'g', label:'', items:[p]}]}], links:[] }
  stagePerformances(graph,['p'])
  return { raw:graph.branches[0].groups[0].items[0], ...layoutField(graph,{simpleMotion:true}) }
}
const pick = label => illustrationCue({ id:'p', label, panel:true, w:640, kind:'note', role:'claim' })?.id

test('手选接受短词、类别和大小写，手动索引不能反向允许自动选图', () => {
  const all = collections.flatMap(([,pack])=>pack)
  assert.ok(all.length >= 400)
  assert.deepEqual(penCatalog.search('').map(row=>row.entry),all)
  for (const [name,pack] of collections) for (const entry of pack) {
    assert.ok(penCatalog.search(entry[1],name).some(row=>row.entry===entry))
    for (const word of penCatalog.spokenFor(entry[0])) assert.ok(word.length>=2)
  }
  const contains = (word,id)=>penCatalog.search(word).some(row=>row.entry[0]===id)
  assert.ok(contains('猫','cat') && contains('ＭiＣ','microphone'))
  assert.ok(!penCatalog.spokenFor('microphone').includes('MIC'))
  assert.ok(!penCatalog.spokenFor('camera').includes('照片'))
  assert.notEqual(pick('请把照片传给我。'),'camera')
  assert.notEqual(pick('系统的钥匙串权限要核实。'),'keychain')
  assert.notEqual(pick('我们准备更新代码仓库。'),'warehouse')
  assert.notEqual(pick('一批待维修的电脑配件。'),'laptop')
  assert.equal(pick('我把琴架靠在木吉他的旁边。'),'guitar')
})

test('一张空白票据讲的是纸本，金额和展开明细仍然可核对', () => {
  const physical = map('柜员递给他一张购物小票')
  assert.equal(physical.raw.performance.kind,'receipt')
  assert.equal(physical.byId.get('p').penKey,'receiptRoll')
  const amount = map('这张发票金额是125.30元')
  assert.equal(amount.byId.get('p').penKey,undefined)
  assert.equal(amount.byId.get('p').performance.kind,'receipt')
  const evidence = map('这张发票',{},'这张发票是现场唯一的凭证')
  assert.equal(evidence.byId.get('p').penKey,undefined)
  assert.equal(sourceOnly('不是摹本，是作为证物保存的原图。'),true)
})

test('短句整体留住前一个物件和随后动作，切片不拼接、越界或捡回私密句', () => {
  const text = '小明推开玻璃门，顺手打开了灯'
  const choose = (max, over={})=>spokenExcerpt({text,recorded:true,final:true,...over},max)?.point
  assert.equal(choose(20),text)
  const part = choose(10)
  assert.ok(!part || text.includes(part) && Array.from(part).length<=10)
  for(const key of ['draft','private','withdrawn','partial','speakerReview'])
    assert.equal(choose(24,{[key]:true}),undefined)
  const g = map('我突然忘词了',{},'走到这里，我突然忘词了，哈哈。')
  assert.equal(g.byId.get('b').label,'片段 1')
  assert.equal(g.byId.get('p').label,'我突然忘词了')
})

test('小标题边缘按同一节点和尺寸复现，图、公式、批注保持原版式', () => {
  const hub={kind:'core',w:190,h:90}
  assert.equal(paperRole(hub,true),'tab')
  for (const key of ['image','variable','formula','performance','annotation','artSlot','manual','hasNotes'])
    assert.equal(paperRole({...hub,[key]:true},true),undefined)
  for(const role of ['tab','title','section','heading','line','last','leaf']) {
    const run=()=>headingEdges(role,352,124,'node-x')
    const art=run()
    assert.deepEqual(art,run())
    assert.match(art.ink,/^M/u)
    assert.doesNotMatch(JSON.stringify(art),/undefined|NaN|Infinity/u)
  }
})

test('两个并列的编号保留原物和顺序，不从文外补单位或渲染成价格', async () => {
  const { measurePair } = await import('../src/motion/measurePair.js')
  const pair = (text,detail)=>measurePair({id:'id',role:'claim',text,detail})
  for (const line of ['一组32的样本，一组48的样本','一套7的扳手、一套16的扳手','一张30的卡片,一张24的卡片']) {
    const excerpt = spokenExcerpt({recorded:true,text:line+'。',final:true},40)?.point
    assert.equal(excerpt,line)
    const data = pair(line)
    assert.equal(data.labelsOnly,true)
    assert.equal(data.cells.map(c=>c.before+c.digits+c.space+c.unit+c.after).join(''),line)
    assert.deepEqual(data.cells.map(c=>c.unit),['',''])
    assert.equal(map(line).byId.get('p').paired,true)
  }
  const exact = '一件12的外套，一件15的衬衫'
  assert.equal(pair(exact,'我不确定，'+exact),undefined)
  for (const phrase of ['一件12元的外套，一件15的衬衫','一组4的样本，一组8的样本，一组9的样本',
    '一张20的图，一个35的箱子','一组负3的样本，一组6的样本','一组3的样本，一组8的样本？'])
    assert.equal(pair(phrase),undefined)
})

test('书名里的条件不决定正文，给作品起名也不会画出同名实物',()=>{
  for (const phrase of ['我把画命名为“手套”。','本页标题是水杯。','假如门口有一把吉他。'])
    assert.equal(pick(phrase),undefined)
  assert.equal(pick('《假如》旁放了一个水杯。'),'glassWater')
})
