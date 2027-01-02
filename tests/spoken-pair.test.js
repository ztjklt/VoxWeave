import assert from 'node:assert/strict'
import test from 'node:test'
import { spokenPair } from '../src/spokenPair.js'
import { spokenExcerpt } from '../src/spokenExcerpt.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'

function pick(text, p={}, limit=40) {
  const final = { recorded:true, final:true, text, ...p }
  return spokenExcerpt(final,limit,[final],0)?.point
}

test('a small pair preserves the reason, owner or immediate trigger as spoken',()=>{
  for (const text of [
    '窗外正在下雨，于是我们留在室内',
    '大家都看不清，因此换了更大的屏幕',
    '小路开始结冰，大家只好绕行',
    '计划已经定好，我负责布置场地',
    '他来唱歌，我来弹吉他',
    '一到现场，大家就忙着搬桌子',
    '屏幕模糊,所以重新对焦',
    '引用资料太多，因此增加了两页附录',
  ]) assert.equal(pick(text+'。'),text)
})

test('an excerpt remains within one final, has its original reference and no new link',()=>{
  const session={records:[],writer:'excerpt',speech:'local',outline:[],sources:{}}
  for(const text of ['出门的时候下了雨。','我们安排了轮值，我负责开门。']){
    const record={recorded:true,final:true,text}
    const next=recordedExcerpt(session,record,session.records.length)
    Object.assign(session,next)
    session.records.push(record)
  }
  assert.deepEqual(session.outline[0].pointSources,[0,1])
  assert.deepEqual(session.outline[0].points,session.records.map(r=>r.text.slice(0,-1)))
  assert.equal(session.outline[0].links,undefined)
})

test('a passing reference, reported assignment and filler are not a hinge',()=>{
  for (const [a,b] of [
    ['今天天气很好','我来自上海'],['沙滩风景很美','我来过这里'],['这是一个比方','我来介绍一下'],
    ['她对我们说','我来帮忙核对'],['这是交通路线','我来到码头'],
  ]) assert.equal(spokenPair(a,b),false)
  assert.equal(pick('嗯，所以改用纸张。'),'所以改用纸张')
})

test('attribution, withdrawal and length still bound every paired excerpt',()=>{
  const text='样品已经封好，我负责记录尺寸'
  for(const key of ['private','withdrawn','draft','partial','speakerReview'])
    assert.equal(pick(text,{[key]:true}),undefined)
  assert.equal(pick(text,{final:false}),undefined)
  assert.equal(pick(text+'，这句话不要上屏。'),undefined)
  assert.equal(pick('刚才说错了，'+text),undefined)
  assert.notEqual(pick(text,{},8),text)
})
