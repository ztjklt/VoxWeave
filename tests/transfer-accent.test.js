import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { motionFocus, motionPoint } from '../src/motionScore.js'
import { illustrationCue } from '../src/pen/library.js'
import { lineGroups } from '../src/motion/wordJoins.js'

const marked = shot => shot?.parts?.[shot.anchor]
function finalCard(text) {
  const stream = streamProjector('whisper-speakers')
  const {graph} = stream.advance({ final: text + '。', speaker: 2, at: 0, to: 3, time: 3300 })
  const copy = structuredClone(graph)
  const world = layoutField(stabilizeField(graph), {simpleMotion:true})
  const n = world.byId.get(world.activeId)
  const before = structuredClone(n)
  const shot = motionFocus(world)
  assert.deepEqual(motionPoint(n, world.byId.get(n.inside) || world.byId.get(n.owner)), shot)
  assert.deepEqual(n, before)
  assert.deepEqual(graph, copy)
  if (shot?.parts) assert.equal(shot.parts.join(''), text)
  return {n, shot}
}

test('交接的红线标出当前主句的动作，保留同一物件、姿势和逐字分组', () => {
  for (const [text, verb, key, noun, pose] of [
    ['我接过同学递给我的书','接过','book','书','handBook'],
    ['同事从队长手里接过了这台相机','接过','camera','相机','handCamera'],
    ['我把书还给同事','还给','book','书','handBook'],
    ['编辑把一本书交给记者','交给','book','书','handBook'],
    ['我递给老师一本书','递给','book','书','handBook'],
    ['我把一本书转交给老师','转交给','book','书','handBook'],
  ]) {
    const {n, shot} = finalCard(text)
    assert.equal(marked(shot), verb, text)
    assert.deepEqual([n.penKey,n.penWord,illustrationCue(n)?.pose], [key,noun,pose])
    assert.equal(shot.parts.slice(0,shot.anchor).join('').length, text.indexOf(verb))
    assert.equal(lineGroups(shot.parts,5).flat().map(i=>shot.parts[i]).join(''),text)
  }
})

test('陌生物品只改变文本重音，关系从句中的送、递与外层主谓分开', () => {
  const repeated = '我把同事递给我的滤片递给了技师'
  const {shot:outer} = finalCard(repeated)
  assert.equal(marked(outer),'递给')
  assert.equal(outer.parts.slice(0,outer.anchor).join('').length,repeated.lastIndexOf('递给'))
  for (const [text,verb] of [
    ['编辑接过同事递来的校样','接过'],
    ['同事送给我一枚胸针','送给'],
    ['姐姐递给我一把银勺','递给'],
    ['我把接力棒递给了同学','递给'],
    ['我把胶条递到师傅手里','递到'],
    ['我归还了同学的标尺','归还'],
    ['我把信递交给编辑','递交给'],
    ['我接送同伴上下班','接送'],
    ['我接过技师递给我的样片','接过'],
    ['她把木牌送给邻居','送给'],
    ['我将铭牌交给了队长','交给'],
    ['姐姐把票夹送还给了志愿者','送还'],
    ['我把笔交还给同学','交还'],
    ['我把样片递给同学','递给'],
    ['我把调焦环还给技师','还给'],
    ['他把护目镜归还给队长','归还'],
    ['我把同事送给我的徽章转交给了朋友','转交给'],
    ['我接过了管理员手里的徽章','接过'],
  ]) {
    const {n, shot} = finalCard(text)
    assert.equal(marked(shot),verb,text)
    assert.equal(n.penKey,undefined)
    assert.equal(n.performance?.picture,'verse')
  }
})

const card = (label,extra={},chapter='片段 1') => motionPoint({
  id:'n', text:label, label, kind:'note', panel:true, role:'claim', w:632, h:280, compact:true, ...extra,
}, {id:'b',label:chapter})

test('疑问、否定、转述、指令、受体错位与两个独立动作不能借来主句重音', () => {
  for (const text of [
    '我没接过同学递给我的书','我没有接过同学递来的书','我接过技师递来的样片吗？',
    '她说我接过了同事递来的校样','我接过同桌递给他的书','我接过同桌递给自己的书',
    '我从队友手里接过了样片并折好','我接过同伴递来的书，不对，是图纸','如果我接过老师递来的书','我接过书又递给老师',
    '我从厂房接过了信号','程序从平台接过请求','我接过同伴递来的书的照片',
  ]) assert.notEqual(marked(card(text)),'接过',text)
  for (const text of ['我把样片递给同事了吗？','我不把样片递给同事','请把样片递给老师',
    '我把样片递给我','我把样片递给书架','我把样片递给软件','我把样片递给机器人',
    '我把样片递给同事后又转交给老师','他建议我把样片递给同事','待会我把样片递给同事',
    '我把样片递给同学，不对，是朋友']) assert.notEqual(marked(card(text)),'递给',text)
})

test('数字、名称、明确题图、场景、手动指定和来源限制保留原来的选择', () => {
  for (const text of ['我接过编辑递来的两张底片','我接过编辑递来的12张底片','我接过同学递来的《晨光》',
    '我接过同学递给我的ＭＩＣ','我接过同伴递来的K7版样片','我接过同伴递来的30元代金券'])
    assert.notEqual(marked(card(text)),'接过',text)
  for (const label of ['我接过小林递给我的书','小林从我手上接过了书','我接过同伴递来的第一个样品'])
    assert.notEqual(marked(finalCard(label).shot), '接过',label)
  assert.equal(marked(finalCard('我把一张票交给同学').shot),'一张')
  const text='我接过同学递给我的书'
  for (const veto of [{manual:true},{live:true},{locked:true},{image:'local'},{artSlot:{}},{sceneLabel:'教室'},
    {visualLabel:'书单'},{dictatedName:true},{paperProof:true},{paperQuiet:true},{private:true},{withdrawn:true},
    {draft:true},{partial:true},{provisional:true},{allowArt:false},{speakerReview:'uncertain'},
    {role:'question'},{detail:'刚才说错了，'+text},{detail:'有人说，'+text},{detail:text+'，后来又改了。'},
    {penKey:'map'},{penWord:'别的内容'}])
    assert.notEqual(marked(card(text,{penKey:'book',penWord:'书',...veto})),'接过',JSON.stringify(veto))
  assert.equal(marked(card(text,{penKey:'book',penWord:'同学',manual:true})),'同学')
  assert.equal(marked(card(text,{},'同学')),'同学')
  for(const [s,expected] of [['爸爸把孩子送到学校','学校'],['老师把钥匙交给了邻居','把钥匙交给了邻居'],
    ['阿姨送给我一束花','一束花']]) assert.equal(marked(finalCard(s).shot),expected,s)
})
