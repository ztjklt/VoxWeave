import test from 'node:test'
import assert from 'node:assert/strict'
import { alternativeReadings, captureReview } from '../src/captureReview.js'

const opts={speech:'whisper-speakers',review:true,elapsed:1.5}
const disagreement={at:4.5,to:10.9,reviewReason:'conflict',gapReview:true,review:'请把钟放在门口。',warning:'需核对'}
const quiet={at:17,to:18.5,emptyFinal:true}
const entry=(s,packet)=>{
  const row={text:packet.review}
  s.observe(packet)
  s.bind(packet,row)
  return row
}

test('分歧只给讲者定位原候选，优先于尾部静音，用户仍可跳到每处',()=>{
  for (const speech of ['whisper-speakers','whisper']) {
    const s=captureReview({...opts,speech})
    const rows=[
      entry(s,{at:2,to:11,review:'组稿'}),
      entry(s,{at:4.5,to:10.9,review:'同开始时间的另一版'}),
      entry(s,disagreement),
    ]
    s.observe({final:'',id:'last',at:4.5,to:10.9})
    s.observe(quiet)
    const before=s.find(rows)
    assert.equal(before.status,'waiting')
    assert.equal(before.index,undefined)
    assert.equal(before.count,2)
    assert.equal(before.conflict,true)
    assert.ok(!JSON.stringify(before).includes(disagreement.review))
    s.finish()
    const after=s.find(rows)
    assert.equal(after.time,'00:06.0–00:12.4')
    assert.equal(after.index,2)
    assert.equal(after.status,'exact')
    assert.ok(!s.find(rows,after.next).conflict)
    assert.equal(s.find(rows,after.next).number,2)
    assert.equal(s.find(rows.slice(0,2)).status,'missing')
    rows[2].private=true
    assert.equal(s.find(rows).status,'missing')
    assert.equal(s.find(rows).index,undefined)
  }
})

test('普通短段复听、未允许的内容、其他来源和无有效边界不得打开跳转',()=>{
  for (const patch of [
    {gapReview:false},{reviewReason:'other'},{reviewReason:undefined},{review:' '},{private:true},{draft:true},{replayed:true},
    {withdrawn:true},{speakerReview:true},{captionCheck:true},{checking:true},{omittedReview:true},
    {at:11},{at:-1},{to:Infinity},{review:'请不要记录这条文字。'},{review:'别在投影上显示这个数字。'},
    {review:'候选一。\n这条是保密材料。'},
  ]) {
    const s=captureReview(opts)
    const r=entry(s,{...disagreement,...patch})
    s.finish()
    assert.equal(s.find([r]),null,JSON.stringify(patch))
  }
  for (const arg of [{speech:'dashscope'},{review:false},{speech:'manual'}]) {
    const s=captureReview({...opts,...arg})
    const r=entry(s,disagreement)
    s.finish()
    assert.equal(s.find([r]),null)
  }
})

test('已撤销、重新连接、重复或不唯一的分歧单独处理，普通复听不冒充原候选',()=>{
  const s=captureReview(opts)
  s.observe({emptyFinal:true,at:4.5,to:10.9})
  const rows=[entry(s,disagreement),entry(s,{...disagreement,review:'其他版本'})]
  s.observe({emptyFinal:true,at:4.5,to:10.9})
  assert.equal(s.find(rows).count,1)
  s.finish()
  assert.equal(s.find(rows).status,'ambiguous')
  assert.equal(s.find(rows).index,undefined)
  const next=captureReview(opts)
  const previous=entry(next,disagreement)
  next.observe({reconnecting:true})
  next.finish()
  assert.equal(next.find([previous]),null)
})

test('同段复听逐条保留两份原字，不从多句、撤回或受限候选整理新读法',()=>{
  const pair=['点亮了大厅的灯。','我们检查了电路，点亮了大厅的灯。']
  const row={gapReview:true,text:pair.join('\r\n')}
  assert.deepEqual(alternativeReadings(row),pair)
  for(const text of ['','同一句\n同一句','前\n\n后','相同\n相同  ','第一句。第二句。','从头\n\t','甲\n乙\n丙',
    '请不要记录这句话。\n这是今天的第二句话。','这是今天的第一句话。\n下一句别投。']) {
    assert.equal(alternativeReadings({...row,text}),undefined,text)
  }
  for(const extra of [{gapReview:false},{private:true},{replayed:true},{withdrawn:true},{speakerReview:true},{cancelled:true},
    {omittedReview:true},{provisional:true},{captionCheck:true},{text:7},{draft:true}])
    assert.equal(alternativeReadings({...row,...extra}),undefined)
})
