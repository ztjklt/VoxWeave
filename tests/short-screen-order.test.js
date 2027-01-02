import { EventEmitter, once } from 'node:events'
import { setImmediate as tick } from 'node:timers/promises'
import assert from 'node:assert/strict'
import test from 'node:test'
import { noRecord, privateWithdrawal, withholdNextScreen, withholdScreen } from '../src/withdrawal.js'
import { screenSources } from '../src/engine/project.js'
import { createShadow } from '../src/engine/adapters.js'
import { modelSource } from '../src/legacyPublication.js'
import { drafts } from '../src/listen.js'
import { restrictedReading } from '../server/speechPrivacy.js'
import { publicRow } from '../server/asrContext.js'
import { connectSpeech, phraseWindow } from '../server/speech.js'

const previous = '上午开通石桥。', target = '图纸放在陶壶旁。', after = '周五正常开放。'
const row = (text, speaker = '甲') => ({ text, recorded:true, speaker })
const meeting = (...records) => ({ id:'synthetic', speech:'whisper', writer:'excerpt', records, outline:[], sources:{} })
function stage(...records) {
  const live = meeting(...records), shadow = createShadow(live.id)
  shadow.sync(records)
  return { ...screenSources(live,shadow.rows), model:modelSource(live,shadow.rows) }
}

test('明确句位和短禁投不等于删除，后一句临时和正式字幕都受限', () => {
  for (const text of ['下一句别投。','下句不投','下一句话，请不要投！','下 一 句 ， 先 别 投 。',
    '接下来这句别投。','下一句，不投：','下一句别投.']) {
    assert.ok(withholdNextScreen(text), text)
    assert.equal(noRecord.test(text),false)
    assert.equal(privateWithdrawal(row(text)),false)
    const live = meeting(), shown = []
    const merge = drafts({clear(){},text:value=>shown.push(value)},()=>live)
    merge({id:'a',final:text})
    merge({id:'b',partial:target})
    merge({id:'b',final:target})
    merge({id:'c',final:after})
    assert.deepEqual(shown,[after])
    const state = stage(row(previous),row(text),row(target),row(after))
    assert.deepEqual([...state.blocked],[1,2])
    assert.deepEqual(state.model.records.map(x=>x.text),[previous,'','',after])
  }
})

test('这句不追溯，同一次定稿已带后文不再压后一句', () => {
  for (const text of ['这句别投。','这一句不投','这句话，不要投：'+target,
    '下一句别投，'+target,'下一句，不投。'+target,'上一句别投，'+target]) {
    assert.ok(withholdScreen(text),text)
    assert.equal(withholdNextScreen(text),false)
    assert.equal(privateWithdrawal(row(text)),false)
    assert.ok(restrictedReading(text))
    assert.equal(publicRow(row(text)),false)
    assert.deepEqual([...stage(row(previous),row(text),row(after)).blocked],[1])
  }
})

test('明确上句只追撤本人的紧邻一句', () => {
  for (const text of ['上句别投。','上一句不要投','上一句话，先不投。','上 一 句 ， 别 投 ！']) {
    assert.ok(privateWithdrawal(row(text)),text)
    assert.equal(withholdNextScreen(text),false)
    assert.deepEqual([...stage(row(previous),row(text),row(after)).withdrawn],[0])
    assert.equal(stage(row(previous),row(text,'乙')).withdrawn.size,0)
  }
})

test('投的宾语、复合词、财务或球赛上下文、转述、否认、疑问都不是短禁投', () => {
  for (const text of ['别投。','不要投。','不投。','下一句不要投票。','这句不投篮。','上一句别投标。',
    '下一句话别投稿。','这句不要投入感情。','下一句不投资。','这句别投给评委。','这次融资不要投。',
    '这个项目不投。','这轮资本不投。','下一轮别投。','资本开支先不投，等融资。','这球别投。','这局不投。',
    '融资建议是下一句别投。','他说上一句别投。','我没说下一句别投。','下一句别投吗？','这句不投？',
    '下一句要不要投？','“下一句别投。”','例句中的上句不要投。']) {
    assert.equal(withholdScreen(text),false,text)
    assert.equal(withholdNextScreen(text),false,text)
    assert.equal(privateWithdrawal(row(text)),false,text)
    assert.equal(restrictedReading(text),false,text)
  }
})

test('听写的多组读法逐行保护，不凭复听备选追撤或延伸禁令', () => {
  for (const text of [previous+'\n下一句别投。','这句别投\n'+target,after+'\r\n上一句别投']) {
    assert.ok(restrictedReading(text),text)
    assert.equal(publicRow(row(text)),false)
    assert.equal(withholdNextScreen(text),false)
    assert.equal(privateWithdrawal(row(text)),false)
  }
  assert.equal(publicRow({...row(target),heard:'下一句别投'}),false)
})

test('真实转发器处理原始读法与候选，不把明确禁投当无争议内容或分歧提示', async t => {
  const packets = [], reads = [
    {text:'下一句要投。', heard:'下一句别投。'}, {text:target},
    {text:'',gapReview:previous+'\n这句不投。'}, {text:after},
  ]
  const client = new EventEmitter()
  client.readyState = 1
  client.send = data => packets.push(JSON.parse(data))
  client.close = () => {
    if (client.readyState !== 1) return
    client.readyState = 3
    client.emit('close')
  }
  t.after(client.close)
  const closed = once(client,'close')
  connectSpeech(client,{},'whisper','',undefined,{
    preview:true, rehearsal:true, review:false,
    worker(_hints,_separate,ready) {
      ready()
      return {stop(){},run(_pcm,mode){return mode==='final'?reads.shift():{text:''}}}
    },
  })
  for (let n=0;n<4;n++) {
    for (let i=0;i<7;i++) client.emit('message',Buffer.alloc(4800,9),true)
    await tick()
    for (let i=0;i<phraseWindow('whisper',true)[0];i++) client.emit('message',Buffer.alloc(4800),true)
    await tick()
  }
  client.emit('message',Buffer.from('stop'),false)
  await closed
  const finals=packets.filter(x=>'final' in x)
  assert.ok(finals[0].private && finals[1].private)
  assert.equal(finals[1].final,target)
  assert.ok(packets.some(x=>x.gapReview && x.review?.includes('这句不投。')))
  assert.ok(!packets.some(x=>x.reviewReason))
  assert.equal(finals[3].final,after)
  assert.ok(!finals[3].private)
})
