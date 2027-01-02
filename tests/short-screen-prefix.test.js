import { EventEmitter, once } from 'node:events'
import assert from 'node:assert/strict'
import test from 'node:test'
import { drafts } from '../src/listen.js'
import { connectSpeech } from '../server/speech.js'

const next = '次日按时出发。'
async function stream(t, sequence, final, omitted = false) {
  let remote
  class Wire extends EventEmitter {
    readyState = 1
    packets = []
    send(data) { this.packets.push(JSON.parse(data)) }
    close() {
      if (this.readyState !== 1) return
      this.readyState = 3
      this.emit('close')
    }
  }
  class Remote extends Wire { constructor(){ super(); remote=this } }
  const client = new Wire(), closed=once(client,'close')
  t.after(()=>client.close())
  connectSpeech(client,{DASHSCOPE_WORKSPACE:'in-memory'},'aliyun','',Remote,{preview:true})
  remote.emit('open')
  const send = (event,sentence) => remote.emit('message',JSON.stringify({
    header:{event,task_id:remote.packets[0].header.task_id}, payload:{output:{sentence}},
  }))
  send('task-started')
  for (const text of sequence) send('result-generated',{sentence_id:0,begin_time:0,text,sentence_end:false})
  send('result-generated',{sentence_id:0,begin_time:0,end_time:700,text:final,sentence_end:true})
  send('result-generated',{sentence_id:1,begin_time:900,end_time:1800,text:next,sentence_end:true})
  client.emit('message',Buffer.from('stop'),false)
  send('task-finished')
  await closed
  const shown = [], live = {id:'test',records:[],outline:[],sources:{}}
  const merge = drafts({clear(){},text:value=>shown.push(value)},()=>live)
  for (const item of client.packets) {
    if ('final' in item || item.partial) merge(item)
    if (item.partial) assert.deepEqual(shown,[])
  }
  const partials = client.packets.filter(x=>x.partial)
  assert.ok(partials.length && partials.every(x=>x.private))
  const finals = client.packets.filter(x=>'final' in x)
  assert.deepEqual(finals.map(x=>x.final),[omitted?'':final,next])
  return {shown, held:finals.map(x=>!!x.private)}
}

test('临时识别断在「投」，同号完整定稿明确是投票或投稿，不能吞掉原句',async t=>{
  for (const stem of ['下一句别投','上一句不要投','这句不投']) {
    for (const tail of ['票','篮','标','稿','入','资']) {
      const final=stem+tail+'。'
      const result=await stream(t,[stem,final],final)
      assert.deepEqual(result,{shown:[final,next],held:[false,false]},final)
    }
  }
})
test('明确禁令、重新表述、别的句位和已有私密位不能因后续出现「票」而自动打开',async t=>{
  for (const seq of [['下一句别投。'],['下一句别投，'],['这句别投'],['这段内容保密。','下一句别投']]) {
    assert.deepEqual(await stream(t,seq,'下一句别投票。'),{shown:[next],held:[true,false]})
  }
  assert.deepEqual(await stream(t,['下一句别投'],'补上了普通的原句。'),{shown:[next],held:[true,false]})
  assert.deepEqual(await stream(t,['下一句别投'],'下一句别投。'),{shown:[],held:[true,true]})
})

test('不能放行连带正文、内嵌停顿或禁记，也不能让普通后续定稿受牵连', async t => {
  const held = {shown:[next],held:[true,false]}
  for (const final of ['下一句别投，票在柜顶。','下一句别投票。票在柜顶。','下一句别投票，柜顶有份清单。',
    '下一句别投票吗？','下一句别投票\n票在柜顶。','下一句别投票或投稿。']) {
    assert.deepEqual(await stream(t,['下一句别投'],final),held,final)
  }
  assert.deepEqual(await stream(t,['下一句别投','本句请不要记录。'],'下一句别投票。',true),held)
})
