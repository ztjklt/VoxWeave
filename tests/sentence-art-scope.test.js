import test from 'node:test'
import assert from 'node:assert/strict'
import { stagePerformances } from '../src/motion/score.js'
import { directSpeech } from '../src/motion/director.js'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { illustrationCue } from '../src/pen/library.js'

const pairs = [
  ['妹妹把钥匙递给了我', 'keyLoopPass'],
  ['爷爷给客人倒茶', 'teaRefill'],
  ['摄影师把猫咪交到同事怀里', 'kittenTransfer'],
  ['队长击地把篮球传给了我', 'bouncePartner'],
]

function byFrame(sentence) {
  const stream = streamProjector('whisper-speakers')
  const { graph } = stream.advance({ time: 4200, at: 0, to: 4.2, final: sentence, speaker: 1 })
  const world = layoutField(stabilizeField(graph), {simpleMotion:true})
  return world.byId.get(world.activeId)
}

function delivered(label,detail,flags) {
  return illustrationCue({id:'a',role:'claim',kind:'note',panel:true,w:638,label,detail,...flags})?.id
}

test('同一次定稿含前后两件事时，不用上一句没有金额的单据挡住第二件事', () => {
  const pass = byFrame('我们今天核对账单。妹妹把钥匙递给了我。')
  assert.equal(pass.penKey,'keyLoopPass')
  assert.equal(pass.label,'妹妹把钥匙递给了我')
  assert.equal(pass.detail,'我们今天核对账单。妹妹把钥匙递给了我。')
  const tea = byFrame('他去找发票。爷爷给客人倒茶。')
  assert.equal(tea.penKey,'teaRefill')
  const delivery = byFrame('早上有人对账。我点外卖的时候还多要了双筷子。')
  assert.equal(delivery.performance?.picture,'delivery')
})

test('明细、查找、指示、金额和回访仍归原来的单据', () => {
  for (const [lead, phrase] of [
    ['我拿出小票','我们现在仔细看一下'],['我打开了账单','上面写着129元'],
    ['我们打开了发票','我们现在查看明细'],['我找到一张账单','我把它交给邻居'],
    ['我打开了收据','我又看了一眼第一笔'],['我们核对账单','这一笔的价格是18块钱'],
    ['账单总价五十元','接着我们去了学校'],['我们看过了账单','把这张纸拿给大家看'],
  ]) {
    const [shot] = directSpeech([{id:'a',text:lead+'。'+phrase+'。',excerpt:phrase}])
    assert.equal(shot?.kind,'receipt',phrase)
  }
  const [a,b]=directSpeech([{id:'a',text:'一张账单。'}, {id:'b',text:'我们再对账。第一笔是50元。',excerpt:'第一笔是50元'}])
  assert.equal(b.owner,a.id)
  assert.equal(b.items[0].value,'50')
})

test('第二件事只用自己句内的动作和参与者，完整原话随时可以否决', () => {
  for (const [label,id] of pairs) {
    for (const intro of ['我放下了背包','他整理了书桌','我们已经关上了房门','我核对了小票']) {
      const context = intro+'。'+label+'。'
      assert.equal(delivered(label,context),id,context)
      for (const flags of [{paperProof:true},{manual:true},{speakerReactions:false},{paperSober:true},
        {private:true},{live:true},{poster:true},{artSlot:{state:'ready'}},{image:'mock:selected'}]) {
        assert.notEqual(delivered(label,context,flags),id)
      }
    }
    for (const intro of ['听说他放下了背包','这是一个假设','我还没核对账单','明天我要核对收据',
      '老师在讲故事','请不要把它画出来','不要发图','先核对原图','这句是引语','我打开了房门。这里是剧本']) {
      assert.notEqual(delivered(label,intro+'。'+label+'。'),id,intro)
    }
    assert.notEqual(delivered(label,'我放下了背包。'+label+'。但是我说错了。'),id)
    assert.notEqual(delivered(label,'我放下了背包。'+label+'。'+label+'。'),id)
  }
  assert.notEqual(delivered('把钥匙递给了我','哥哥放下了背包。把钥匙递给了我。'),'keyLoopPass')
})

test('重投时自动选图不改动讲者所选图片', () => {
  const item={id:'a',role:'claim',text:'妹妹把钥匙递给了我',detail:'我们核对账单。妹妹把钥匙递给了我。',image:'mock:user'}
  const graph={id:'g',sceneMode:'talk',theme:'ink',narrated:true,activeId:'a',
    branches:[{id:'b',label:'片段 1',groups:[{id:'g',items:[item]}]}]}
  stagePerformances(graph,['a'])
  const world=layoutField(graph,{simpleMotion:true})
  assert.equal(world.byId.get('a').image,item.image)
  assert.equal(world.byId.get('a').penKey,undefined)
})
