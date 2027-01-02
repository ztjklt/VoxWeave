import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { nameReviews } from '../src/nameReview.js'
import { spokenExcerpt } from '../src/spokenExcerpt.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { motionFocus } from '../src/motionScore.js'

test('两句之间停一下，说话人先讲物件再报名字，字形核对只挂到原句', () => {
  for (const [lead, name] of [
    ['这套织法我也想了个新名字。','竹影'],
    ['这款印章我起了个名字。','方寸山'],
    ['我们试了好几遍，这套动作我也琢磨了个词。','叠浪'],
    ['我已经贴好了,这种配色我也想了个名字。','小鹿晨光'],
    ['这门乐器，我想了一个新名称。','风簧琴'],
    ['这项技艺我们提出了一个新术语。','回锋'],
    ['我们做完了。这本手册我也起了一个名字。','夏日工作簿'],
  ]) {
    const p = streamProjector('whisper-speakers')
    p.advance({time:3900, at:0, to:3.9, final:lead, speaker:2})
    const phrase='叫'+name
    const {graph}=p.advance({time:6400, at:4, to:6.4, final:phrase+'。', speaker:2})
    const s=p.session()
    const topic=s.outline.find(b=>b.label===name)
    assert.deepEqual(topic?.points,[phrase],lead)
    assert.deepEqual(topic.pointSources,[1])
    const view=layoutField(stabilizeField(graph),{simpleMotion:true})
    assert.equal(motionFocus(view)?.naming?.label,name,lead)
    const reviews=nameReviews(s,graph)
    assert.equal(reviews.size,1)
    assert.equal(reviews.has(s.records[1]),true)
    assert.equal(reviews.has(s.records[0]),false)
    assert.equal(s.records[1].text,phrase+'。')
  }
})

test('不能把指令、人名、未定或跨身份的句子变成新名称', () => {
  const current={text:'叫回锋。', recorded:true, at:4, to:6, speaker:'甲'}
  const label=(lead,patch={},change={})=>{
    const rows=[{recorded:true,at:0,to:4,speaker:'甲',text:lead,...patch},{...current,...change}]
    return spokenExcerpt(rows[1],40,rows,1)?.label
  }
  const lead='这套针法我也想了个名字。'
  for(const other of [
    '这套针法我也没起名字。','这种办法我希望你起个名字。','这门课的老师我也想了个名字。',
    '这套针法我也让人想了个名字。','我们开口说了，这套针法我也想了个名字。',
    '这套针法我也给自己的女儿取了个名字。','我还没弄清楚，这套针法我也想了个名字。',
    '这套针法的传人我也想了个名字。','我们如果完成了，这套针法我也想了个名字。',
    '我们听说了，这套针法我也想了个名字。','这套针法，建议我也想了个名字。',
    '这款杯子的设计师我也想了个名字。','假如我起了个名字。',
  ]) assert.equal(label(other),undefined,other)
  for(const patch of [
    {private:true},{replayed:true},{typed:true},{speaker:'乙'},{withdrawn:true},
    {captionCheck:true},{review:true},{to:0},{speakerReview:'short'},{pending:true},{revoked:true},
  ]) assert.equal(label(lead,patch),undefined,JSON.stringify(patch))
  for(const text of ['叫司机回来。','叫我出去。','叫朋友帮忙。','叫回锋吗？','叫回锋，还是叫舒展。'])
    assert.equal(label(lead,{},{text}),undefined,text)
})
