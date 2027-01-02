import test from 'node:test'
import assert from 'node:assert/strict'
import { noRecord, privateWithdrawal, withholdNextScreen, withholdScreen } from '../src/withdrawal.js'
import { screenSources } from '../src/engine/project.js'
import { createShadow } from '../src/engine/adapters.js'
import { modelSource } from '../src/legacyPublication.js'
import { drafts } from '../src/listen.js'
import { restrictedReading } from '../server/speechPrivacy.js'
import { publicRow } from '../server/asrContext.js'
import { reportText } from '../src/reportPolicy.js'
import { spokenExcerpt } from '../src/spokenExcerpt.js'

const past='门口放了一排花盆。',future='桌上还有几件衣服。',last='我们明天见面。'
test('明确禁止把话发给听众时只撤本人的相邻发言，保留提问、引述和物品分发', () => {
  for (const text of ['上一句不要发给观众。', '请不要把上一句话发送给大家。', '上一句，别分享给同学们。', '上一句不要转发给别人。']) {
    assert.ok(withholdScreen(text), text)
    assert.ok(privateWithdrawal({ text, recorded: true }), text)
    assert.deepEqual([...stage(text).withdrawn], [0], text)
    assert.equal(stage(text, '乙').withdrawn.size, 0, text)
    assert.equal(privateWithdrawal({ text, speakerReview: true }), false)
    assert.equal(privateWithdrawal({ text, partial: true }), false)
  }
  for (const text of ['下一句不要发给观众。', '请别把下一句分享给大家。']) {
    assert.ok(withholdNextScreen(text), text)
    assert.deepEqual(stage(text).records, [past, '', '', last])
  }
  for (const text of ['上一句不要发给观众吗？', '上一句不要发给观众？', '他说：“上一句不要发给观众。”',
    '比如，上一句不要发给观众。', '老师说，上一句不要分享给大家。', '不要发给观众过期的门票。',
    '如果上一句不要发给观众，那就跳过去。', '上一句发给观众了。', '上一句不要发给我。']) {
    assert.equal(withholdScreen(text), false, text)
    assert.equal(privateWithdrawal({ text, recorded: true }), false, text)
    assert.equal(stage(text).withdrawn.size, 0, text)
  }
})
function stage(text, speaker='甲') {
  const records=[past,text,future,last].map((t,i)=>({text:t,recorded:true,speaker:i===1?speaker:'甲'}))
  const live={id:'room',speech:'whisper',writer:'excerpt',records,outline:[],sources:{}}
  const shadow=createShadow(live.id)
  shadow.sync(records)
  return { ...screenSources(live,shadow.rows), records:modelSource(live,shadow.rows).records.map(r=>r.text) }
}
test('“不能公开”本句禁投，在字幕与上游服务一致保护，不把前一句当成撤回',()=>{
  for(const text of ['到站以后，这段话不能公开。','这些安排不准公开。','不能把这句话投屏。','这一句不可以对外发布。',
    '别把这一句话公开。','请先不要把这段话对外展示。','这一句，不 可 以 上 大 屏。','下一句话不能公开，序号还没定。']){
    assert.equal(withholdScreen(text),true,text)
    assert(restrictedReading(text))
    assert.equal(reportText(text),false)
    assert.equal(publicRow({text,recorded:true}),false)
    assert.equal(spokenExcerpt({text,recorded:true},40),undefined)
    assert.equal(noRecord.test(text),false)
    assert.equal(privateWithdrawal({text,recorded:true}),false)
    assert.equal(withholdNextScreen(text),false)
    assert.deepEqual(stage(text).records,[past,'',future,last])
  }
})
test('只有独立且指明下一句的命令才延续，草稿、定稿和回访一致',()=>{
  for(const text of ['下一句话不准投屏。','不能公开下一句。','接下来这句话请不要对外公开。','不能把下一句话展示。']){
    assert.ok(withholdNextScreen(text),text)
    assert.deepEqual(stage(text).records,[past,'','',last])
    const shown=[]
    const merge=drafts({clear(){},text:v=>shown.push(v)},()=>({records:[],outline:[],sources:{},speech:"whisper",writer:"excerpt",id:"room"}))
    merge({id:'one',final:text})
    merge({id:'two',partial:future})
    merge({id:'two',final:future})
    merge({id:'three',final:last})
    assert.deepEqual(shown,[last])
  }
})
test('从事后禁投中撤下本人的相邻上一句，不跨说话人',()=>{
  for(const text of ['不能公开上一句。','上一句不准上屏。','上一句话不能投屏。','上一句话请先不要对外公开。']){
    assert(privateWithdrawal({text,recorded:true}))
    assert.deepEqual([...stage(text).withdrawn],[0])
    assert.equal(stage(text,'乙').withdrawn.size,0)
  }
  for(const text of ['能不能公开上一句？','可不可以公开下一句话？','这次投屏能不能显示图片？','投影仪不能开机。','天空不能变成白板。']){
    assert.equal(withholdScreen(text),false,text)
    assert.equal(withholdNextScreen(text),false)
    assert.equal(privateWithdrawal({text,recorded:true}),false)
  }
})

test('简短的“不上屏”也按所指的句子生效，不把反问或合成词当口令', () => {
  for (const text of ['下一句不上屏。', '下面这一句话不投屏', '我后面说的这句不显示。',
    '后面这句话先不上大屏。', '我的下一句先不放出来。', '请别把我的下一句发出去。']) {
    assert.ok(withholdNextScreen(text), text)
    assert.deepEqual(stage(text).records,[past,'','',last])
    assert.equal(noRecord.test(text), false)
  }
  for (const text of ['这一句不显示。', '后面这句不上屏，下午在东侧门集合。', '请把这句话先别放出来。']) {
    assert.deepEqual(stage(text).records,[past,'',future,last])
    assert.equal(privateWithdrawal({text,recorded:true}),false)
  }
  for (const text of ['上一句话不上屏。','刚才那句先不放出来。','刚刚那句话不显示。']) {
    assert.deepEqual([...stage(text).withdrawn], [0], text)
    assert.equal(stage(text,'乙').withdrawn.size,0)
  }
  for (const text of ['下一句不上屏吗？','下一句不能不上屏。','下句话不显示颜色区别。','我没说下一句不上屏。',
    '下一句不投屏幕广告。','屏幕不显示是线坏了。','我今天不投票。','我说的是“下一句不上屏”。',
    '别把鸟放出来。', '先别放出来那只鸟。']) {
    assert.equal(withholdNextScreen(text),false,text)
    assert.equal(privateWithdrawal({text,recorded:true}),false,text)
    assert.equal(withholdScreen(text),false,text)
  }
})
