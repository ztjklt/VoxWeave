import test from 'node:test'
import assert from 'node:assert/strict'
import { captureReview, shortReading } from '../src/captureReview.js'

const options = { speech: 'whisper-speakers', review: true, elapsed: 38.8 }
const empty = { emptyFinal: true, at: 3.8, to: 7.5 }
const answer = { review: '明早第一班轮渡从西岸出发。', at: 3.8, to: 7.5, gapReview: true }
function bind(s, patch = {}) {
  const message = { ...answer, ...patch }
  const row = { text: message.review, gapReview: message.gapReview }
  s.observe(message)
  s.bind(message, row)
  return row
}

test('短句只在同一次本机收音结束和时段完整匹配后，优先于末尾静音和整组复听', () => {
  const s = captureReview(options)
  s.observe(empty)
  const paragraph = bind(s, { at: 1, to: 11.1, gapReview: false, review: '河边施工。明早第一班轮渡从西岸出发。' })
  const exact = bind(s)
  const all = [paragraph, exact]
  s.observe({ ...empty, at: 12, to: 15 })
  assert.equal(s.find(all).status, 'waiting')
  assert.equal(s.find(all).short, undefined)
  s.finish()
  const hit = s.find(all)
  assert.deepEqual([hit.short,hit.index,hit.number,hit.count,hit.status,hit.reviewTime], [true,1,1,2,'exact','00:42.6–00:46.3'])
  assert.equal(hit.conflict, undefined)
  assert.equal(JSON.stringify(hit).includes('轮渡'),false)
  assert.equal(s.find(all,hit.next).status,'missing')
  assert.equal(s.find(all,hit.next).short,undefined)
  assert.equal(s.find([paragraph,{...exact}],hit.ticket).short,undefined)
  assert.equal(s.find([paragraph,{...exact}],hit.ticket).status,'group')
  assert.equal(shortReading(exact),answer.review)
})

test('重叠段、相邻时段、带限制的回包、重复候选均不能冒充唯一补听',()=>{
  for (const patch of [
    {at:3.7999},{to:7.5001},{at:3.8001},{to:7.4999},{gapReview:false},
    {warning:'另有分歧'},{reviewReason:'unknown'},{omittedReview:true},{draft:true},{private:true},
    {review:'下一句别投。'},{review:'不要记录这句话。'},{review:'请把这句话撤回。'},{review:'一句。\n二句。'},
  ]) {
    const s=captureReview(options)
    s.observe(empty)
    const hit=bind(s,patch)
    s.finish()
    assert.equal(s.find([hit]).short,undefined,JSON.stringify(patch))
  }
  const s=captureReview(options)
  s.observe(empty)
  const rows=[bind(s),bind(s)]
  s.finish()
  assert.equal(s.find(rows).status,'ambiguous')
  assert.equal(s.find(rows).short,undefined)
})

test('已核对的短句遇到撤销、重连、中断或混入别的收音，清除单句操作',()=>{
  const s=captureReview(options)
  const hit=bind(s)
  s.observe(empty)
  s.finish()
  for(const key of ['private','withdrawn','speakerReview','captionCheck','provisional','draft','checking','cancelled','omittedReview','replayed','imported']){
    hit[key]=true
    assert.equal(shortReading(hit),undefined,key)
    assert.equal(s.find([hit]).short,undefined,key)
    delete hit[key]
  }
  for(const text of ['','   ','课间。\n午休。','这句话别记录。','下一句别投。']){
    hit.text=text
    assert.equal(shortReading(hit),undefined,text)
    assert.equal(s.find([hit]).short,undefined,text)
  }
  for(const mode of ['reconnect','interrupt','clone','file','cloud','off']){
    const stream=captureReview({...options,review:mode!=='off',speech:mode==='cloud'?'aliyun':'whisper'},mode!=='file')
    stream.observe(empty)
    const row=bind(stream)
    if(mode==='reconnect')stream.observe({reconnecting:true})
    stream.finish(mode==='interrupt')
    assert.equal(stream.find([mode==='clone'?{...row}:row])?.short,undefined,mode)
  }
})

test('有明确分歧的票保留优先级，同一时刻不能用短句覆盖，更不能隐式采纳',()=>{
  const s=captureReview(options)
  s.observe(empty)
  const short=bind(s)
  const conflict=bind(s,{reviewReason:'conflict',review:'从渡口出发。\n从路口出发。'})
  s.finish()
  const picked=s.find([short,conflict])
  assert.deepEqual([picked.index,picked.short,picked.conflict,picked.count],[1,undefined,true,1])
  assert.equal(s.find([short]).status,'missing')
})
