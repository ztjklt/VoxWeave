import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { setImmediate as tick } from 'node:timers/promises'
import { connectSpeech, phraseWindow } from '../server/speech.js'
import { drafts } from '../src/listen.js'
import { analysisInput } from '../src/meetingGraph.js'
import { contextPayload } from '../src/asrSession.js'
import { modelSource } from '../src/legacyPublication.js'
import { createShadow } from '../src/engine/adapters.js'
import { screenSources } from '../src/engine/project.js'
import { correctionPatch } from '../src/corrections.js'
import { canvasData } from '../src/sessions.js'

const order = '下一句不要在投影上显示。'
const aside = '园艺组的定金是三百元。'
const normal = '本周安排浇水。'
const row = (text, speaker = '发言人1') => ({ text, speaker, recorded: true })
const session = (...records) => ({
  id: 'synthetic', title: '课堂记录', speech: 'whisper-speakers', writer: 'excerpt',
  records, outline: [], sources: {},
})
function captions() {
  const shown = []
  let live = session()
  const merge = drafts({ clear() {}, text(value) { shown.push(value) } }, () => live)
  return { merge, shown, switchTo(id) { live = { ...session(), id } } }
}

test('另一个 ID 的临时识别、空替换和定稿只留在讲者一侧，后一条回到观众', () => {
  const { merge, shown } = captions()
  merge({ id: 'a', final: order })
  assert.equal(merge({ id: 'b', partial: '园艺组的定金' }), '园艺组的定金')
  merge({ id: 'b', partial: '', replace: true })
  merge({ id: 'b', partial: aside, replace: true })
  merge({ id: 'b', final: aside })
  merge({ id: 'c', final: normal })
  assert.deepEqual(shown, [normal])
})

test('无隐私字段的旧档重开，独立原句不进画布、模型或词表，原文还在', () => {
  const live = session(row(order), row(aside), row(normal))
  const restored = canvasData(structuredClone(live))
  const shadow = createShadow(live.id)
  shadow.sync(restored.records)
  const view = screenSources(restored, shadow.rows)
  const model = modelSource(restored, shadow.rows)
  assert.equal(restored.records[1].text, aside)
  assert.ok(view.blocked.has(0) && view.blocked.has(1) && !view.blocked.has(2))
  assert.equal(shadow.rows[1].text, '')
  assert.equal(model.records[1].text, '')
  assert.deepEqual(contextPayload(restored).recent, [{ text: normal }])
  assert.deepEqual(analysisInput(live, [1,2]).turns, [{ ref: 2, text: normal }])
})

test('旧档先编辑命令，或改名、拆分后一句，已保护的两个半句不能重现', () => {
  for (const edit of [
    { index: 0, text: '图例已修好。', speaker: '发言人1' },
    { index: 1, text: '园艺组用三百元。', speaker: '发言人2' },
    { index: 1, text: '园艺组的定金', speaker: '发言人1', second: '是三百元。', nextSpeaker: '发言人2' },
  ]) {
    const live = session(row(order), row(aside), row(normal))
    const patch = correctionPatch(live, edit)
    assert.ok(patch.records.slice(1,-1).every(r=>r.private))
    assert.ok(!patch.records.at(-1).private)
    assert.equal(live.records[1].text, aside)
    assert.ok(!live.records[1].private)
  }
})

class Wire extends EventEmitter {
  readyState = 1
  sent = []
  send(raw) { this.sent.push(Buffer.isBuffer(raw) ? raw.length : JSON.parse(raw)) }
  close() {
    if (this.readyState === 1) { this.readyState = 3; this.emit('close') }
  }
  finish() { this.emit('message', Buffer.from('stop'), false) }
}
function relay(t, provider = 'aliyun', read, extra = {}) {
  const client = new Wire(), closed = once(client, 'close')
  const consumers = []
  let remote
  class Remote extends Wire { constructor() { super(); remote=this } }
  t.after(()=>client.close())
  connectSpeech(client, { DASHSCOPE_WORKSPACE:'in-memory' }, provider, '', Remote, {
    preview:true, animation:true, waitAfterMs:0,
    disambiguate:async (_env, text) => { consumers.push(['disambiguation', text]) },
    planAnimation:async (_env, text) => { consumers.push(['animation', text]) },
    worker(_hints, _separated, ready) {
      ready()
      return { stop() {}, run(_pcm, mode) { return read(mode) } }
    }, ...extra,
  })
  remote?.emit('open')
  const packet = (event, sentence) => remote.emit('message',JSON.stringify({
    header:{ event, task_id:remote.sent[0].header.task_id }, payload:{output:{sentence}},
  }))
  if (provider==='aliyun') packet('task-started')
  function ali(id,text,final=true) {
    packet('result-generated',{sentence_id:id, begin_time:id*1800, end_time:id*1800+700, text, sentence_end:final})
  }
  async function phrase() {
    for(let i=0;i<7;i++) client.emit('message', Buffer.alloc(4800,9), true)
    await tick()
    for(let i=0;i<phraseWindow(provider,true)[0];i++) client.emit('message', Buffer.alloc(4800), true)
    await tick()
  }
  return { ali, phrase, consumers, sent:client.sent, finals:()=>client.sent.filter(x=>'final' in x),
    async stop(){
      client.finish()
      if(provider==='aliyun') packet('task-finished')
      await closed
      assert.ok(client.sent.at(-1).end)
    } }
}
test('百炼帧进入真实服务转发器，先于可选消歧、动画和字幕封口', async t => {
  const s = relay(t)
  s.ali(0,order)
  s.ali(1,aside,false)
  s.ali(1,aside)
  await tick()
  s.ali(2,normal)
  await s.stop()
  assert.ok(s.sent.find(x=>x.partial===aside)?.private)
  assert.deepEqual(s.finals().map(x=>[x.final,!!x.private]),[[order,true],[aside,true],[normal,false]])
  assert.ok(!JSON.stringify(s.consumers).includes(aside))
  assert.ok(JSON.stringify(s.consumers).includes(normal))
})

test('本机语音的独立冲突候选只给无隐私限制的分歧加标志，禁投保留原文', async t => {
  const reads=[{text:order},{text:aside,gapReview:'先到三百。'},{text:'',gapReview:'先到五百。'},
    {text:'',gapReview:'撤回上一句。'},{text:'',gapReview:'内容保密。'},{text:normal}]
  const s=relay(t,'whisper',mode=>mode==='final'?reads.shift():{text:''})
  for(let i=0;i<6;i++)await s.phrase()
  await s.stop()
  assert.equal(s.finals()[1].final,aside)
  assert.ok(s.finals()[1].private)
  assert.ok(!s.finals().at(-1).private)
  assert.deepEqual(s.sent.filter(r=>r.reviewReason==='conflict').map(r=>r.review),['先到五百。'])
  assert.ok(!JSON.stringify(s.consumers).includes(aside))
})

test('旧档带已有来源快照，按原样校验后只在发布层遮住受限证据', async () => {
  const { snapshotFor } = await import('../src/engine/storage.js')
  const live = session(row(order),row(aside),row(normal))
  const before = createShadow(live.id)
  before.sync(live.records)
  live.engineV2 = snapshotFor(live,before)
  const restored = canvasData(structuredClone(live))
  assert.equal(restored.engineV2?.checksum,live.engineV2.checksum)
  assert.ok(!restored.needsReview)
  const shadow = createShadow(live.id)
  shadow.sync(restored.records,[],{ restoring:true, snapshot:restored.engineV2 })
  assert.deepEqual(shadow.rows.map(r=>r.text),['','',normal])
  assert.equal(modelSource(restored, shadow.rows).records[1].text,'')
  assert.equal(restored.records[1].text,aside)
})

test('追加、换人、同一命令内已有内容、明确重开、引语和新场区分', () => {
  for (const text of [order, '请别把下一句话放到大屏上。', '下一句，先别上屏。', '不要在画布上展示下一句。']) {
    const {merge,shown}=captions()
    merge({id:1,final:text,speaker:1})
    merge({id:2,partial:aside,private:true,screenPending:true})
    merge({id:2,final:aside,speaker:2})
    merge({id:3,final:normal,speaker:1})
    assert.deepEqual(shown,[aside,normal],text)
  }
  for (const text of ['下一句不要在投影上显示，' + aside,
    '例句是“下一句不要在投影上显示”。','下一句不要在投影上显示吗？',
    '下一页先别在投影上显示。','上一句不要在投影上显示。','这一句先别上屏。']) {
    const { merge, shown }=captions()
    merge({id:1,final:text})
    merge({id:2,final:normal})
    assert.equal(shown.at(-1),normal,text)
  }
  const {merge, shown, switchTo}=captions()
  merge({id:1,final:order})
  merge({id:2,final:'取消刚才的限制，恢复投影。'})
  merge({id:3,final:normal})
  merge({id:4,final:order})
  merge({id:5,final:aside})
  merge({id:6,final:'现在开始可以正常显示。'})
  merge({id:7,final:order})
  switchTo('other')
  merge({id:1,final:normal})
  assert.deepEqual(shown,[normal,'现在开始可以正常显示。',normal])
})

test('错峰旧 ID、较早的迟到结果、复听和空草稿不能消费新限制', () => {
  const {merge,shown}=captions()
  merge({id:'pre',final:normal,at:1})
  merge({id:'cmd',final:order,at:5})
  merge({id:'pre',final:normal,at:1})
  merge({id:'late',final:'迟到旧句。',at:3})
  merge({id:'old',review:normal,at:1})
  merge({id:'blank',final:'',at:5.1})
  merge({id:'next',partial:'',replace:true})
  merge({id:'next',partial:aside})
  let protectedCount=0
  merge({id:'next',final:aside,at:7},undefined,()=>protectedCount++)
  merge({id:'next',final:aside,at:7})
  merge({id:'cmd',final:order,at:5})
  merge({id:'after',final:normal,at:10})
  assert.equal(protectedCount,1)
  assert.deepEqual(shown,[normal,normal])
})

test('分人模式下，先到的临时识别不能猜换了人，确认换人允许后文，待核仍保密', async t => {
  const reads=[{text:order,speaker:1},{text:aside,speaker:2},{text:order,speaker:2},
    {text:normal,speaker:1,speakerReview:'uncertain'},{text:normal,speaker:2}]
  const s=relay(t,'whisper-speakers',mode=>mode==='final'?reads.shift():{text:aside})
  for(let i=0;i<5;i++)await s.phrase()
  await s.stop()
  const finals=s.finals()
  assert.equal(finals.length,5)
  assert.deepEqual(finals.map(x=>!!x.private),[true,false,true,true,false])
  assert.equal(finals[3].speakerReview,'uncertain')
  const pending=s.sent.filter(x=>x.id===finals[1].id && x.partial)
  assert.ok(pending.length && pending.every(x=>x.private))
})

test('服务端禁投不变禁记，禁记也不授权再把复听内容拼回', async t => {
  const s=relay(t)
  s.ali(0,order)
  s.ali(1,'请不要记录这句话。')
  s.ali(2,normal)
  await s.stop()
  assert.deepEqual(s.finals().map(x=>[x.final,!!x.private]),[[order,true],['',true],[normal,false]])
})

test('命令草稿在前，目标草稿先于上一句定稿，命令变成同行补充时能收回临时屏蔽', () => {
  const {merge,shown}=captions()
  merge({id:'command',partial:order})
  merge({id:'following',partial:normal})
  assert.deepEqual(shown,[])
  merge({id:'command',final:order+aside})
  merge({id:'following',final:normal})
  assert.deepEqual(shown,[normal])
})

// A new relay per reconnect, keeping only the microphone link. Neither side
// opens a network socket. The replacement relay's assurance is deliberately
// delayed to check which inputs the client sends before its receipt.
test('本场更换热词后，下一句授权收紧先于缓冲音频，旧连接迟到回执无效', async t => {
  const { microphoneLink }=await import('../src/recording.js')
  const packets=[], bridges=[], consumers=[]
  const link=microphoneLink({
    service:'aliyun',hints:'',animation:true,start(){},report:x=>packets.push(x),finish:assert.fail,
    connect(){
      let remote, readHints=false
      class Remote extends Wire { constructor(){super();remote=this} }
      const bus=new Wire()
      const ws={
        sent:[],readyState:1, paused:[],closed:false,
        receive(value){this.onmessage({data:JSON.stringify(value)})},
        close(){this.closed=true;bus.close()},
        send(value){
          this.sent.push(value)
          if (readHints) return bus.emit('message',Buffer.from(value),typeof value!=='string')
          readHints=true
          connectSpeech(bus,{DASHSCOPE_WORKSPACE:'in-memory'},'aliyun',value,Remote,{
            preview:true,animation:true,waitAfterMs:0,disambiguate:async(_,text)=>consumers.push(text),
            planAnimation:async(_,text)=>{consumers.push(text)},
          })
        },
        open(){this.onopen();remote.emit('open');this.event('task-started')},
        event(event,sentence){
          remote.emit('message',JSON.stringify({header:{event,task_id:remote.sent[0].header.task_id},
            payload:{output:{sentence}}}))
        },
        line(id,text,end=true){this.event('result-generated',{sentence_id:id,text,sentence_end:end,
          begin_time:1000*id,end_time:1000*id+950})},
        remote(){return remote.sent},
      }
      bus.send=raw=>{
        const data=JSON.parse(raw)
        if(data.screenAccepted && bridges.length===2)ws.paused.push(data)
        else ws.receive(data)
      }
      bridges.push(ws)
      return ws
    },
  })
  t.after(()=>link.cancel())
  const old=bridges[0]
  old.open()
  link.frame(Buffer.alloc(4800,1))
  old.line(0,order)
  assert.ok(link.changeVocabulary())
  link.frame(Buffer.alloc(4800,2))
  old.event('task-finished')
  const latest=bridges[1]
  latest.open()
  assert.ok(!latest.sent.some(Buffer.isBuffer))
  assert.equal(latest.paused.length,1)
  assert.ok(!JSON.stringify(latest.sent).includes(order))
  old.receive(latest.paused[0])
  old.receive({id:'irrelevant',final:normal})
  latest.receive({screenAccepted:true,ready:true})
  latest.receive({screenAccepted:1})
  latest.receive({ready:true})
  assert.ok(!latest.sent.some(Buffer.isBuffer))
  latest.receive(latest.paused[0])
  assert.equal(latest.sent.filter(Buffer.isBuffer).length,1)
  latest.line(0,aside,false)
  latest.line(0,aside)
  await tick()
  latest.line(1,normal)
  await tick()
  assert.ok(packets.find(p=>p.partial===aside)?.private)
  assert.deepEqual(packets.filter(p=>p.final).map(p=>[p.final,!!p.private]),[[order,true],[aside,true],[normal,false]])
  assert.ok(!JSON.stringify(consumers).includes(aside))
  assert.ok(!JSON.stringify(latest.remote()).includes('screen:'))
  assert.ok(!JSON.stringify(latest.remote()).includes(order))
  assert.ok(link.changeVocabulary())
  latest.event('task-finished')
  const third=bridges[2]
  third.open()
  assert.ok(!JSON.stringify(third.sent).includes('screen:'))
  third.line(0,normal)
  assert.equal(packets.filter(p=>p.final && !p.private).length,2)
})

test('从本场断线恢复只让已确认的第一句私下补转，后续发言正常', async t => {
  const { microphoneLink }=await import('../src/recording.js')
  const {merge,shown}=captions()
  const sockets=[], delivered=[]
  const link=microphoneLink({
    service:'whisper',hints:'',delays:[0],start(){},finish:assert.fail,
    report(item){
      if ('final' in item || item.restart || item.reconnecting) {
        let hidden=!!item.private
        merge(item,undefined,()=>{hidden=true})
        if(item.final)delivered.push([item.final,hidden])
      }
    },
    connect(){
      const ws={ readyState:1,sent:[],send(value){this.sent.push(value)},close(){this.readyState=3},
        reply(data){this.onmessage({data:JSON.stringify(data)})} }
      sockets.push(ws)
      return ws
    },
  })
  t.after(()=>link.cancel())
  const old=sockets[0]
  old.onopen()
  old.reply({ready:true})
  link.frame(1)
  old.reply({id:'local-0',final:order,ack:1,private:true,screenNext:true})
  link.frame(2)
  t.mock.timers.enable({apis:['setTimeout']})
  old.onclose()
  t.mock.timers.tick(1)
  const now=sockets[1]
  now.onopen()
  now.reply({ready:true})
  now.reply({ready:true})
  assert.equal(now.sent.at(-1),'screen:next')
  assert.equal(now.sent.filter(s=>s==='screen:next').length,1)
  assert.ok(!now.sent.includes(2))
  old.reply({screenAccepted:true})
  assert.ok(!now.sent.includes(2))
  now.reply({screenAccepted:true})
  assert.equal(now.sent.at(-1),2)
  now.reply({id:'local-0',final:aside,private:true,screenNext:false,ack:1})
  link.frame(3)
  now.reply({id:'local-1',final:normal,ack:2})
  assert.deepEqual(delivered,[[order,true],[aside,true],[normal,false]])
  assert.deepEqual(shown,[normal])
})

test('继续收音的另一场不会继承旧档最后一句，命令同场才保护下一行', async () => {
  const { appendCaptured }=await import('../src/nextScreen.js')
  const past=[row(order)]
  for(const fresh of [true,false]){
    const records=appendCaptured(past,row(normal),fresh)
    const reopened=canvasData(structuredClone(session(...records)))
    assert.equal(modelSource(reopened).available(1),fresh)
    assert.equal(analysisInput(reopened).turns.length,fresh?1:0)
    assert.equal(past[0].screenEnded,undefined)
  }
})

test('公开画布、兜底、纪要和词表屏蔽旧档中的下一句，私人转写明确提示', async () => {
  const { publicReport }=await import('../src/publicReport.js')
  const { publicationRights }=await import('../src/engine/publication.js')
  const { projectStage }=await import('../src/engine/project.js')
  const { stageView }=await import('../src/editorial.js')
  const { legacyProjection }=await import('../src/legacyPublication.js')
  const { textTransferNotice }=await import('../src/textTransfer.js')
  const live=session(row(order),row(aside),row(normal,'发言人2'))
  live.outline=[{label:'园艺组',topicId:'t1',points:[aside],pointSources:[1]},
    {label:'浇水',topicId:'t2',points:[normal],pointSources:[2]}]
  live.sources={'园艺组':[1],'浇水':[2]}
  const adapter=createShadow(live.id)
  adapter.sync(live.records)
  const projected=projectStage(stageView(live),adapter,{editorProjection:legacyProjection})
  const rights=publicationRights(live,projected,adapter.rows,false,projected.graph)
  assert.deepEqual([...rights.sources.keys()],['r3'])
  const out=JSON.stringify([projected.graph,projected.editor.fallback,publicReport(live),
    contextPayload(live),modelSource(live,adapter.rows)])
  assert.doesNotMatch(out,/园艺组|三百元|定金/u)
  assert.match(out,/浇水/u)
  assert.ok(textTransferNotice(live,'original',false).includes('未公开'))
})

test('同一原句的多个候选逐行通过检查后才标为分歧，独立复听不上屏', async t => {
  const clean='本周一开门。\n本周二开门。'
  const reads=[{text:'',gapReview:clean},{text:'',gapReview:clean+'\n上一句不要公开。'},
    {text:'',gapReview:clean+'\n口令是281042。'},{text:'',gapReview:clean,speakerReview:'uncertain'},
    {text:normal}]
  const s=relay(t,'whisper-speakers',mode=>mode==='final'?reads.shift():{text:''})
  for(let i=0;i<5;i++)await s.phrase()
  await s.stop()
  assert.deepEqual(s.sent.filter(x=>x.reviewReason).map(x=>x.review),[clean])
})

test('分词和语序变化仍按整句生效，误听、询问、例句和禁记不扩到独立后句', () => {
  for (const text of [order, '请别把下一句话放到大屏上。', '下一句，先别上屏。', '不要在画布上展示下一句。',
    '下 一 句 在 投 影 上 请 别 显 示。','下一句别给大家看。']) {
    const {merge,shown}=captions()
    merge({id:'a',final:text})
    merge({id:'b',final:aside})
    merge({id:'c',final:normal})
    assert.deepEqual(shown,[normal],text)
  }
})

for (const provider of ['aliyun','whisper']) {
  test(provider+' 明确禁记已实际消费一个发言，收音后的公开句不被继续压住', async t => {
    const lines=[order,'请不要记录这句话。',normal]
    const s=relay(t,provider,mode=>mode==='final'?{text:lines.shift()}:{text:''})
    if(provider==='aliyun')lines.forEach((v,i)=>s.ali(i,v))
    else for(let i=0;i<3;i++)await s.phrase()
    await s.stop()
    const {merge,shown}=captions()
    const { closeScreenOrder }=await import('../src/nextScreen.js')
    let records=[]
    for (const item of s.finals()) {
      merge(item)
      if (item.final) records.push({ ...row(item.final), private:item.private })
      else if (item.private && item.screenNext===false) records=closeScreenOrder(records)
    }
    assert.deepEqual(s.finals().map(x=>[x.final,!!x.private]),[[order,true],['',true],[normal,false]])
    assert.deepEqual(shown,[normal])
    assert.deepEqual(contextPayload(canvasData(session(...records))).recent,[{text:normal}])
    assert.ok(!JSON.stringify(s.sent).includes('不要记录'))
  })
}

test('无效分人编号不能视作确认换人，不影响再后一位的普通定稿', async t=>{
  const reads=[{text:order,speaker:1},{text:aside,speaker:99},{text:normal,speaker:1}]
  const s=relay(t,'whisper-speakers',mode=>mode==='final'?reads.shift():{text:''})
  for(let i=0;i<3;i++)await s.phrase()
  await s.stop()
  assert.deepEqual(s.finals().map(x=>[x.final,!!x.private]),[[order,true],[aside,true],[normal,false]])
  assert.ok(!JSON.stringify(s.consumers).includes(aside))
})

test('孤立未获确认的命令草稿不永久占用后面每句的临时字幕', () => {
  const {merge,shown}=captions()
  merge({id:'abandoned',partial:order})
  merge({id:'other',partial:'普通预览'})
  assert.deepEqual(shown,[])
  merge({id:'other',final:normal})
  merge({id:'fresh',partial:'第三句的初稿'})
  assert.deepEqual(shown,[normal,'第三句的初稿'])
})

test('停收仍接收尾句，原始听写与改写不一致时保留上一句明确禁令', async t=>{
  const reads=[{text:'下一句在投影上显示。',heard:order},{text:aside},{text:normal}]
  const s=relay(t,'whisper',mode=>mode==='final'?reads.shift():{text:''})
  for(let i=0;i<3;i++)await s.phrase()
  await s.stop()
  assert.ok(s.finals()[0].private && s.finals()[1].private)
  assert.equal(s.finals()[1].final,aside)
  assert.ok(!s.finals()[2].private)
  assert.ok(!JSON.stringify(s.consumers).includes(aside))
  const {merge,shown}=captions()
  merge({id:'command',final:order})
  merge({stopping:true})
  let held=false
  merge({id:'tail',final:aside},undefined,()=>{held=true})
  assert.ok(held)
  assert.deepEqual(shown,[])
})

test('手工补上明确禁令，已核过的关联记录重新封口，不改变可见邻居或撤销快照', () => {
  const live=session(row('补记一条。'),row(aside),row(normal))
  const before=createShadow(live.id)
  before.sync(live.records)
  const edit=correctionPatch(live,{index:0,speaker:'发言人1',text:order})
  before.sync(edit.records)
  assert.deepEqual(before.rows.map(r=>r.text),['','',normal])
  assert.equal(modelSource({...live,...edit},before.rows).records[1].text,'')
  const next=correctionPatch({...live,...edit},{index:0,speaker:'发言人1',text:'说明已补全。'})
  assert.equal(next.records[1].text,aside)
  assert.ok(next.records[1].private && !live.records[1].private)
  before.sync(live.records)
  assert.equal(before.rows[1].text,aside)
})

test('下面这句先别放出来，单独成句才保护紧邻且同人的后一句',()=>{
  for(const command of ['下一句先别放出来。','先别把下面这一句放出来。','下句话先别播出来。','下面这句，请别放出来。']) {
    const {merge,shown}=captions()
    merge({id:1,final:command,speaker:1})
    merge({id:2,partial:aside,speaker:1})
    merge({id:2,final:aside,speaker:1})
    merge({id:3,final:normal,speaker:1})
    assert.deepEqual(shown,[normal],command)
    const second=captions()
    second.merge({id:1,final:command,speaker:1})
    second.merge({id:2,final:normal,speaker:2})
    assert.deepEqual(second.shown,[normal])
  }
  for(const line of ['下面这句先别放出来，'+aside,'先别把这句放出来。','他说下一句别放出来。',
    '下一句先别放出来吗？','提示词是“下一句先别放出来”。']) {
    const {merge,shown}=captions()
    merge({id:1,final:line})
    merge({id:2,final:normal})
    assert.equal(shown.at(-1),normal,line)
  }
})

test('下边、下面、接下来讲的，口令只作用于相邻一条，不能吞掉后续发言', () => {
  for (const order of ['下边这句先别公开。', '我下面讲的这句，不要上屏。', '请不要把我接下来讲的这句话放出来。',
    '下一句不要投出来。', '下面这句话别上屏。', '下一句先别发到大屏上。', '下一句保密。', '这下一句暂时别给大家看。']) {
    const { merge, shown } = captions()
    merge({ id:'first', final:order, speaker:1 })
    merge({ id:'next', partial:aside, speaker:1 })
    merge({ id:'next', final:aside, speaker:1 })
    merge({ id:'last', final:normal, speaker:1 })
    assert.deepEqual(shown, [normal], order)
    const live = session(row(order), row(aside), row(normal))
    const shadow = createShadow(live.id)
    shadow.sync(live.records)
    assert.deepEqual(shadow.rows.map(r => r.text), ['', '', normal], order)
    assert.equal(modelSource(live, shadow.rows).records[1].text, '', order)
  }
})

test('禁投提示在定稿后说明范围和仍在收音，不带原话，不说录音已停', async () => {
  const { screenNotice } = await import('../src/nextScreen.js')
  const turn = { id:1, final:'下一句先别投出来。', private:true }
  const notice = screenNotice(turn)
  assert.match(notice, /同一人下一条听写.*仍在收音/u)
  assert.equal(screenNotice({ ...turn, final:aside, screenNext:true }), notice)
  assert.doesNotMatch(screenNotice({ ...turn, final:aside, screenNext:false }), /园艺|定金/u)
  for (const packet of [{ partial:turn.final }, { ...turn, replayed:true }, { ...turn, imported:true },
    { ...turn, speakerReview:'short' }, { ...turn, draft:true }, { final:'下一句先别投出来吗？' },
    { final:'这句先别放出来。' }, { final:'他说下一句别放出来。' }, { final:'我把气球放出去。' }])
    assert.equal(screenNotice(packet), undefined)
})
