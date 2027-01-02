import test from 'node:test'
import assert from 'node:assert/strict'
import { stagePerformances } from '../src/motion/score.js'
import { pictureFor, retainedPicture } from '../src/motion/album.js'
import { layoutField } from '../src/fieldLayout.js'
import { illustrationCue, spreadDrawing } from '../src/pen/library.js'
import { sourceOnly } from '../src/pen/intent.js'
import pairs from '../src/pen/library/gesturePairs.js'

const ids = new Set(pairs.map(([id])=>id))
const card = text => ({id:'p',role:'claim',kind:'note',label:text,text,panel:true,w:632})
function choices(text) {
  const direct = illustrationCue(card(text))
  const selected = [direct?.id]
  for (const sceneMode of ['auto','talk']) {
    const graph = {id:'g',engineVersion:2,narrated:true,reactions:true,activeId:'p',theme:'ink',sceneMode,
      title:'',links:[],branches:[{id:'b',label:'片段 1',groups:[{id:'g',label:'',items:[{id:'p',role:'claim',text}]}]}]}
    stagePerformances(graph,['p'])
    const row = layoutField(graph,{simpleMotion:true,scenes:true}).byId.get('p')
    if (ids.has(row?.penKey)) {
      assert.equal(row.label,text)
      assert.equal(row.penWord,direct?.word)
      assert.ok(row.penWord && text.includes(row.penWord))
    }
    selected.push(row?.penKey ?? spreadDrawing(row?.performance)?.[0])
  }
  return selected
}

test('交接保留动作方向、姿态、接手人和原话',()=>{
  for (const [id,...lines] of [
    ['keyLoopPass','志愿者把一串钥匙轻轻递到管理员的手里。','社工把车钥匙交到了顾客手中。','我把那把钥匙放进了外婆手心。','姐姐把钥匙亲手还给房东。','校工把门钥匙交到老师手里。'],
    ['kittenTransfer','哥哥把小猫咪抱到我怀里。','她把那只猫咪小心地放进志愿者怀中。','店主把小猫轻轻交给了邻居。','领养人把小猫递到儿子的怀里。','摄影师把猫咪轻轻地交到同事怀里。'],
    ['teaRefill','在画社，学徒起身给来客倒了杯热茶。','在茶馆里，主人站起身给朋友倒茶。','休息时，教练给选手续茶。','店主给访客斟了杯茶。','在棋社，她起身给对手续茶。'],
    ['bouncePartner','在场馆里，队员把篮球击地传给队友。','教练朝我做了一次击地传球。','训练快结束时，队长击地把篮球传给了我。'],
  ]) for (const text of lines) assert.deepEqual(choices(text),[id,id,id],text)
})

test('其他物件、计划、比喻、指令、单人和不完整关系不能触发双人画',()=>{
  for (const text of [
    '摄影师把小猫放进篮子里。','我把钥匙放进我手里。','我把小猫送到朋友家。','在画社，弟弟只想起身给老师倒茶。',
    '我把猫咪抱到女儿身边。','他把车钥匙交给了摄影师的助手。','我把钥匙交到弟弟怀里。','他把猫咪放进机器人的怀里。',
    '我把模型车钥匙交到邻居手中。','我把小猫的衣服递到阿姨手里。','店主起身给自己倒了杯茶。','你给选手续茶！',
    '我打算把小猫抱到老师怀里。','在游戏公社，哥哥给访客倒茶。','在读书社，大家给老师续茶。','姐姐把钥匙轻轻交给了妈妈，对不对？',
    '爸爸把小猫抱到邻居怀里，这个动作怎么画？','她说起身给对手倒茶。','在广播剧中，主人起身给客人倒茶。','在插画社，爸爸把钥匙交给妈妈。',
    '爷爷把小猫抱进镜头里。','在球馆，队长把足球击地传给队友。','她把篮球击地传了出去。','他把小猫放到了一把椅子上。',
    '他把小猫抱到了小朋友怀里吗？','照片上，邻居把小猫放进我怀里。','我把钥匙放进了朋友的手套。','同学把钥匙交到三位老师的手里。',
    '帮我拍张递钥匙的照片。','前台介绍的是自动倒茶的功能。','我们明天练习击地传球。','我把小猫的照片发给了朋友。',
    '我给你倒杯茶。','我起身给来客倒杯茶。','我来把小猫交到老师怀里。','我去把钥匙放进妈妈手心。',
  ]) assert.ok(!choices(text).some(id=>ids.has(id)),text)
})

test('人名与职务本身不能激活相机，真实物件与动作按原有边界保留',()=>{
  for (const text of [
    '摄影师在门外等我。','我把纸箱放在摄影师旁边。','摄影记者把扳手递给同事。','摄影师把钥匙放进抽屉。',
    '她把小猫抱给了摄影师。','摄影师关上了窗户。','我把包还到了摄影师手上。','摄影师没有把小猫交给我。',
    '她是位摄影家。','摄影爱好者关上了门。','摄影师没有拍照。','摄影师把小猫抱到邻居怀里。',
    '他准备请摄影师拍张照。','我想叫摄影师来拍照。','摄影师说他拍了张照。',
  ]) {
    assert.ok(!choices(text).includes('camera'),text)
    assert.notEqual(pictureFor(text)?.word,'摄影',text)
    assert.equal(retainedPicture(text,undefined,{picture:'camera',word:'摄影'}),false,text)
  }
  assert.equal(retainedPicture('摄影师关上了窗户。',undefined,{picture:'camera',word:'摄影师'}),false)
  assert.equal(retainedPicture('摄影','摄影师关上了窗户。',{picture:'camera',word:'摄影'}),false)
  for (const text of ['摄影师把相机交给了同事。','请来的摄影师在拍照。','摄影师举起了照相机。','孩子在练习摄影。',
    '同事把镜头递给摄影师。','摄影师拍了张照。','我们讨论了摄影。','阿姨拍了张照。','摄影师按下快门。',
    '摄影师在摄影。','摄影记者拍了张照。','摄影爱好者拍了照。'])
    assert.deepEqual(choices(text),['camera','camera','camera'],text)
  assert.equal(illustrationCue(card('摄影师拍了张照。'))?.word,'拍了张照')
  const proof = '摄影师拍了一张照片。'
  assert.equal(sourceOnly(proof),true)
  assert.deepEqual(choices(proof),[undefined,undefined,undefined])
})

test('补充语法不能覆盖原件、撤销或隐私状态',()=>{
  for (const text of ['摄影师拍了张照。','我把钥匙递到妈妈手里。','哥哥把小猫抱到我怀里。']) {
    const node = card(text)
    assert.ok(illustrationCue(node))
    for (const state of [{image:'local'},{private:true},{withdrawn:true},{artSlot:{}},{detail:'请只保留原图。'+text}])
      assert.equal(illustrationCue({...node,...state}),undefined,text)
  }
})
