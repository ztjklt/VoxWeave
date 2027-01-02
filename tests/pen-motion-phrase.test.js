import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutField } from '../src/fieldLayout.js'
import { stagePerformances } from '../src/motion/score.js'
import { illustrationCue, literalSubject, spreadDrawing } from '../src/pen/library.js'
import daily from '../src/pen/library/dailyMotion.js'

const ids = new Set(daily.map(([id])=>id))
const note = label => ({id:'p',label,text:label,kind:'note',role:'claim',panel:true,w:632})
const cases = [
  ['tableLift','两名工人','把木桌抬到了院子里'],
  ['handcartLean','送货员','推着装有几个箱子的手推车'],
  ['umbrellaFold','我们刚一进屋就','收好了雨伞'],
  ['catchBall','在室外，哥哥','用两只手接住了球'],
  ['tinyScrew','弯腰时，师傅','拾起了小螺丝钉'],
  ['planeLaunch','同学','把刚折好的纸飞机掷了出去'],
  ['clothesline','外面有人','晾着一件上衣'],
  ['blockBalance','我家的孩子在地上','摆积木'],
]

function projection(text, sceneMode) {
  const item = {id:'p',text,role:'claim'}
  const graph = {id:'g',theme:'ink',sceneMode,engineVersion:2,reactions:true,narrated:true,
    activeId:'p',title:'',links:[],branches:[{id:'b',label:'片段 1',groups:[{id:'group',label:'',items:[item]}]}]}
  stagePerformances(graph,['p'])
  const row = layoutField(graph,{simpleMotion:true,scenes:true}).byId.get('p')
  return row?.penKey || spreadDrawing(row?.performance)?.[0]
}

test('完成的动作保留定语、补语和原物件，重新显示时必须能核对完整的原文',()=>{
  for (const [id,start,word] of cases) {
    const text = start+word
    const saved = {...note(text),detail:text+'。',penKey:id,penWord:word}
    for (const node of [note(text),note(text+'。'),saved]) {
      const actual = illustrationCue(node)
      assert.equal(actual?.id,id,text)
      assert.equal(actual.word,word)
      assert.equal(illustrationCue(node,new Set([id])),undefined)
    }
    for (const mode of ['auto','talk']) assert.equal(projection(text+'。',mode),id,text)
    for (const change of [
      {paperQuiet:true},{paperSober:true},{paperProof:true},{live:true},{manual:true},
      {partial:true},{private:true},{withdrawn:true},{reactions:false},{speakerReactions:false},
      {image:{id:'own'}},{artSlot:{state:'pending'}},{detail:'照片里，'+text+'。'},
      {detail:'请保留原图，'+text+'。'},{detail:text+'。'+text+'。'},
      {...note(word)},{penWord:word.slice(1)},{penKey:'pedal'},
    ]) assert.equal(illustrationCue({...saved,...change}),undefined,text)
  }
})

test('移动中的物件优先于人、货物和地点，动词必须得到真实的参与者支持',()=>{
  for (const [text,id] of [
    ['我和老师把书桌抬到墙角','tableLift'],['大哥推着一辆装着快递的小推车','handcartLean'],
    ['一到家，哥哥就把伞收起来','umbrellaFold'],['我蹲下身捡起地上的一颗螺钉','tinyScrew'],
    ['有人站在阳台上晾衣服','clothesline'],['小孩围在茶几旁边搭积木','blockBalance'],
    ['球员双手接住了那只皮球','catchBall'],['有人将纸飞机投了出去','planeLaunch'],
  ]) assert.equal(illustrationCue(note(text))?.id,id,text)
  for (const text of [
    '我一起抬起一张桌子','有人把桌子抬到门外','三个工人把书桌抬进屋里','他们把木桌抬到直播间',
    '他推着一辆装有包裹的购物车','没人推着满载货物的平板车','送货员推着一辆手推车模型',
    '希望有人推着满载货物的手推车','请大家一回家就收伞','一进门就收起了伞','有人拿着雨伞',
    '我捡起一颗小螺丝刀','刚刚捡起了一枚螺丝','你要捡起小螺钉吗','她双手接住足球','她在篮球场接住了球',
    '有人在屏幕上晾衣服','机器人站在阳台上晾衣服','明天有人在客厅晾衣服','围着桌子搭积木',
    '我在电脑上摆积木','这个项目就像搭积木','积木','有一盒积木','孩子们在看一座积木塔',
  ]) {
    for (const got of [illustrationCue(note(text))?.id,projection(text,'auto'),projection(text,'talk')])
      assert.ok(!ids.has(got),text)
  }
  assert.equal(literalSubject('handcartLean','我推着小板凳','推着小板凳'),false)
})

test('折纸和提及纸飞机均不暗示起飞，也不会退回客机',()=>{
  for (const text of ['纸飞机','他折了一架纸飞机','她想放飞纸飞机','我没有放飞纸飞机','纸飞机起飞了','这是纸飞机的照片']) {
    const cue = illustrationCue(note(text))
    assert.ok(!['planeLaunch','airplane'].includes(cue?.id),text)
    assert.equal(literalSubject('airplane',text,'飞机'),false)
    assert.equal(illustrationCue({...note(text),penKey:'airplane',penWord:'飞机'}),undefined)
  }
  assert.equal(illustrationCue(note('飞机起飞了'))?.id,'airplane')
  assert.equal(illustrationCue(note('我在纸飞机上画了一架客机'))?.id,'airplane')
})
