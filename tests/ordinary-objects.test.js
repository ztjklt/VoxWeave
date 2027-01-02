import assert from 'node:assert/strict'
import test from 'node:test'
import { layoutField } from '../src/fieldLayout.js'
import { illustrationCue, literalSubject, penCatalog } from '../src/pen/library.js'

const note = label => ({id:'p', panel:true, kind:'note', w:640, role:'claim', text:label, label, detail:label})
const cases = [
  ['motorcycle', '山路上开过一辆摩托车', '修理铺刚修好了一辆摩托车', '我换了一个摩托车头盔'],
  ['raincoat', '上学路上他穿着雨衣', '露营前我买了件雨衣', '镇上的雨衣厂搬走了'],
  ['walkieTalkie', '保安拿起了对讲机', '登山前我们试了试对讲机', '我们在开发对讲机软件'],
  ['thermosCup', '早班车上我拧开了保温杯', '课间她把热茶倒进保温杯', '我要换个保温杯盖'],
  ['deskLamp', '她打开台灯看书', '工位上放着一盏台灯', '剧场正在调试舞台灯光'],
  ['deskFan', '宿舍里的电风扇还在转', '修理铺收到一台台式风扇', '我换了电风扇的扇叶'],
  ['pocketCalculator', '收银员拿起了计算器', '上课前我把计算器装进书包', '我打开了手机里的计算器'],
  ['documentPouch', '我把讲义装进文件袋', '报到时她递来一个档案袋', '平台开通了电子档案袋'],
]

test('日常实物在不同场合都能用，复合名词和软件保留本来的主体', () => {
  for (const [id, a, b, other] of cases) {
    for (const label of [a,b]) {
      const cue = illustrationCue(note(label))
      assert.equal(cue?.id, id, label)
      assert.ok(label.includes(cue.word))
      assert.equal(penCatalog.search(cue.word)[0].entry[0], id)
    }
    const word = penCatalog.spokenFor(id).find(w => other.includes(w))
    assert.ok(word)
    assert.equal(literalSubject(id,other,word), false, other)
    assert.notEqual(illustrationCue(note(other))?.id, id, other)
  }
})

test('断词、补全的上下文和展示限制都在选图时生效', () => {
  assert.notEqual(illustrationCue(note('摩托车手正在领奖'))?.id, 'motorcycle')
  assert.equal(illustrationCue(note('我打开了文件夹'))?.id, 'fileFolder')
  assert.equal(illustrationCue(note('我们修理了显卡风扇'))?.id, 'graphicsBoard')
  assert.equal(illustrationCue(note('今天台灯坏了'))?.id, 'deskLamp')
  assert.equal(illustrationCue(note('把保温杯盖好'))?.id, 'thermosCup')
  assert.equal(illustrationCue(note('剧场正在调试舞台灯光'))?.id, 'theater')
  assert.notEqual(illustrationCue(note('维修工拿来一台落地电风扇'))?.id, 'deskFan')
  assert.notEqual(illustrationCue({...note('计算器'), detail:'打开手机自带的计算器'})?.id, 'pocketCalculator')
  assert.equal(illustrationCue(note('我没带雨衣')), undefined)
  const row = note('他骑摩托车上班')
  for (const veto of [{private:true}, {allowArt:false}, {paperBlank:true}, {image:{}}])
    assert.equal(illustrationCue({...row,...veto}), undefined)
})

test('简洁讲述地图保留来源词、旧图和空位', () => {
  const items = ['山路上开过一辆摩托车','工位上放着一盏台灯','我换了一个摩托车头盔','我打开了手机里的计算器']
    .map((text,i) => ({id:'p'+i, role:'claim', text, detail:text}))
  const graph = {engineVersion:2, narrated:true, theme:'ink', sceneMode:'talk', links:[],
    branches:[{id:'b', label:'片段 1', groups:[{id:'g', items}]}]}
  const { nodes } = layoutField(graph, {simpleMotion:true})
  const byId = new Map(nodes.map(n => [n.id,n]))
  assert.deepEqual(items.map(({id}) => [byId.get(id).penKey,byId.get(id).penWord]), [
    ['motorcycle','摩托车'], ['deskLamp','台灯'], [undefined,undefined], ['phone','手机'],
  ])
})
