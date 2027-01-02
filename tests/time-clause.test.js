import assert from 'node:assert/strict'
import test from 'node:test'
import { spokenExcerpt } from '../src/spokenExcerpt.js'
import { spokenPair } from '../src/spokenPair.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { fieldTextLimits } from '../src/outlineText.js'

function pick(text, extra={}, limit=fieldTextLimits.point) {
  const r={text, recorded:true, final:true, ...extra}
  return spokenExcerpt(r,limit,[r],0)
}
test('同一段发言里的时间范围和结果作为完整的原文出现',()=>{
  for (const text of [
    '货车到了以后，大家就把货搬到门口',
    '小水库放水之后，村民才能开始播种',
    '成绩公布以前，队员们都不能离开现场',
    '高铁正式开通后，途中只需要两个小时',
    '售票开始前，站台上已经排了两行队伍',
    '每当警铃响起，人们就会离开大楼',
    '自从换了照明系统，图书馆每天节省了两度电',
    '当名单念完的时候，全场都安静了',
    '发完稿件,我们才发现标题写反了',
    '去年秋天，工程结束之后，工地变成了花园',
    '阵雨一停，孩子们就都跑回了操场',
    '更换轮胎以后，噪声并没有减小',
    '展会开始后，门票从十二元下调到十元',
    '假如大风持续，施工还要继续延期',
  ]) {
    assert.equal(pick(text+'。')?.point,text,text)
    const r={text:text+'。',recorded:true}
    const out=recordedExcerpt({records:[],writer:'excerpt',speech:'local',outline:[],sources:{}},r,0)
    assert.deepEqual(out.outline[0]?.points,[text],text)
    assert.deepEqual(out.outline[0]?.pointSources,[0])
    assert.equal(out.outline[0]?.links,undefined)
  }
})
test('时间提示、空间方位、提问和复合词不要被解释成新结论',()=>{
  for(const t of ['运到以后。','装完车以后，呃。','门口铺好地毯以后，才。','门打开之前，就能。'])assert.equal(pick(t),undefined,t)
  for(const [before,after] of [
    ['他站在窗前','花猫跑到了墙后'],['海报粘在门后','桌子在客厅里'],
    ['茶点吃完了','就医政策没有改变'],['这是最后','我还想再谈一句'],
    ['你刚才说','到站以后我来接'],['听众吃完了','她就职于一家医院'],
    ['客人坐下了','人才市场很拥挤'],['开学以后','升学率会变吗？'],
  ]) assert.equal(spokenPair(before,after),false,before+after)
  const question='如果没听到铃声，下一次会提前吗？'
  assert.equal(pick(question)?.point,question)
})
test('不会按时间关系更改状态、跨定稿拼词或补写没说过的结尾',()=>{
  const t='两组排练结束之后，领队宣布了第二天的安排'
  for(const k of ['private','withdrawn','partial','speakerReview','draft'])assert.equal(pick(t,{[k]:true}),undefined)
  assert.equal(pick(t,{final:false}),undefined)
  assert.equal(pick(t+'，这句不能公开。'),undefined)
  assert.equal(pick(t+'，刚才说错了。'),undefined)
  assert.equal(pick(t,{},8),undefined)
  const sentence='她把信封好以后。老师从另一扇门进来了。'
  assert.equal(pick(sentence)?.point,'老师从另一扇门进来了')
})
