import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { beginRehearsal } from '../src/presentationRehearsal.js'

const raw = readFileSync(new URL('../src/studioMicrophone.js', import.meta.url), 'utf8')
const file = new URL('../src/inputStartup.js', import.meta.url)
let functions = {}
if (raw.includes('./inputStartup.js')) functions = await import(file)
const source = raw.slice(raw.indexOf('export function microphone(')).replace('export function microphone(', 'function microphone(')

async function mock({ rehearsal = false, denied = false, authorizing = false } = {}) {
  const states = [], received = [], events = [], timers = new Set(), handlers = new Map()
  let initialized, endpoint, sink, context, grant, finished
  const opened = new Promise(resolve => { initialized = resolve })
  const eventTarget = {
    addEventListener(key, handler) { handlers.set(key,handler) },
    removeEventListener(key, handler) { if (handlers.get(key) === handler) handlers.delete(key) },
  }
  const track = { ...eventTarget, readyState: 'live', enabled: true, muted: false }
  const stream = { getAudioTracks: () => [track] }
  const open = runInNewContext(source + '\n;microphone', {
    ...functions, ArrayBuffer, isDesktop: true, isCloud: () => false, levelFromRms: x => x,
    Blob: class {}, URL: { createObjectURL: () => '', revokeObjectURL() {} }, worklet: '',
    setTimeout(fn, ms) {
      const timer = { fn() { timers.delete(timer); fn() }, ms }
      timers.add(timer)
      return timer
    },
    clearTimeout(handle) { timers.delete(handle) },
    navigator: { mediaDevices: { getUserMedia() {
      events.push('media')
      if (denied) throw { name:'NotAllowedError' }
      if (!authorizing) return Promise.resolve(stream)
      initialized()
      return new Promise(resolve => { grant = () => resolve(stream) })
    } } },
    AudioContext: class {
      constructor() { context = Object.assign(this,eventTarget); this.audioWorklet={ async addModule() {} } }
      async resume() { this.state='running' }
      createMediaStreamSource() { return { connect(node) { sink=node; return node } } }
    },
    AudioWorkletNode: class {
      constructor() { this.port = { postMessage: () => this.port.onmessage({ data:'stop' }) } }
      connect() {}
      addEventListener() {}
    },
    releaseCaptureInput() { events.push('release'); sink = null },
    microphoneLink(options) {
      endpoint = options
      events.push('link')
      initialized()
      return {
        frame(data) { events.push(data.byteLength) },
        stop() { events.push('drain') },
        cancel() { events.push('cancel') },
        updateContext() { events.push('context') },
      }
    },
  })
  const mic = open('whisper-speakers', '', item => received.push(item), message => {
    events.push('end')
    finished = message
    initialized()
  }, {},
    false, undefined, () => ({}), false, { rehearsal, onInput: state => states.push(state) })
  await opened
  return {
    states, received, timers, events, mic, handlers, context, track, grant, finished,
    ready() { endpoint.start(); endpoint.report({ ready: true }) },
    send(item) { endpoint.report(item) },
    rms(value) { sink?.port.onmessage({data:value}) },
    frames(n, bytes = 4800) {
      for (let i=0; i<n; i++) sink?.port.onmessage({data: new ArrayBuffer(bytes)})
    },
    finish() { endpoint.finish() },
  }
}

test('握手、完整包和确认顺序独立，完全静音十包也可以确认，无需先讲话', async () => {
  const app = await mock()
  app.frames(10)
  assert.deepEqual(app.events, ['media','link'])
  app.ready()
  assert.deepEqual(app.states, ['确认输入'])
  assert.deepEqual(app.received, [{ready:true}])
  assert.ok(app.events.includes('context'))
  app.frames(10)
  assert.equal(app.events.filter(n => n === 4800).length,10)
  assert.equal(app.states.at(-1), '确认输入')
  app.send({ elapsed:1 })
  assert.equal(app.states.at(-1), '正在收音')
  app.finish()
  assert.equal(app.timers.size, 0)
  assert.equal(app.handlers.size, 0)
})

test('只有电平、握手、半包、旧句或进度越过输入端都不能确认', async () => {
  const app = await mock()
  app.ready()
  app.rms(1)
  app.rms({ rms:0.99 })
  app.frames(8, 2400)
  app.send({ elapsed: 1 })
  app.frames(9)
  for (const elapsed of [0, 0.1, 0.9, 1, 20, NaN, Infinity, '1']) app.send({ elapsed })
  app.frames(1)
  for (const item of [
    { partial: '风吹', ack: 10 }, { final: '现在起风了', ack: 10 },
    { vocabularyBoundary:true, elapsed:1 }, { replayed:true, elapsed:1 },
    { ready:true, elapsed:1 }, { elapsed:1.02 }, { elapsed:1.1 },
  ]) app.send(item)
  assert.deepEqual(app.states, ['确认输入'])
  app.send({ elapsed: 1, ack:7 })
  assert.deepEqual(app.states, ['确认输入','正在收音'])
  app.finish()
})

test('五秒未收到输入，或输入已送而没有进度，明确区分且保留退出恢复', async () => {
  for (const n of [0, 50]) {
    const app = await mock()
    app.ready()
    app.frames(n)
    const [timer] = app.timers
    assert.equal(timer.ms, 5000)
    timer.fn()
    const state = n ? '等待确认' : '检查输入'
    assert.equal(app.states.at(-1), state)
    const { detail, action } = functions.inputNotice(state)
    assert.match(detail, /停止后重新连接/u)
    assert.equal(action,'停止')
    app.frames(10)
    app.send({ elapsed:(n+10)/10 })
    assert.equal(app.states.at(-1), '正在收音')
    timer.fn()
    assert.equal(app.states.at(-1), '正在收音')
    app.finish()
    assert.equal(app.timers.size, 0)
  }
})

test('断线时继续原有发送路径，补传旧包不能当作新输入，允许非整数秒的重连偏移', async () => {
  const app = await mock()
  app.ready()
  app.frames(10)
  app.send({ elapsed:1, ack:7 })
  app.send({ reconnecting: true })
  app.frames(7)
  app.send({ elapsed:1.7 })
  assert.equal(app.states.at(-1), '重新连接')
  app.send({ restart:true })
  app.send({ elapsed:1.7 })
  app.frames(10)
  app.send({ elapsed:1.7 })
  assert.equal(app.states.at(-1), '确认输入')
  app.send({ elapsed:2.7 })
  assert.deepEqual(app.states, ['确认输入','正在收音','重新连接','确认输入','正在收音'])
  assert.equal(app.events.filter(n => n === 4800).length, 27)
  app.finish()
})

test('音轨静音、停用、挂起、设备结束均收回提示，恢复后等新包再确认', async () => {
  for (const [target, attr, blocked, event] of [
    ['track','muted',true,'mute'], ['track','enabled',false], ['context','state','suspended','statechange'],
    ['track','readyState','ended','mute'],
  ]) {
    const app = await mock()
    app.ready()
    app.frames(10)
    app.send({ elapsed:1 })
    const prior = app[target][attr]
    app[target][attr] = blocked
    if (event) app.handlers.get(event)()
    app.frames(10)
    app.send({ elapsed:2 })
    assert.equal(app.states.at(-1), '检查输入')
    app[target][attr] = prior
    app.send({ elapsed:2 })
    assert.equal(app.states.at(-1), '检查输入')
    app.frames(10)
    app.send({ elapsed:2 })
    assert.equal(app.states.at(-1), '确认输入')
    app.send({ elapsed:3 })
    assert.equal(app.states.at(-1), '正在收音')
    app.finish()
  }
})

test('授权后但握手前取消，迟到握手不启动处理器', async () => {
  const app = await mock()
  app.mic.stop()
  app.ready()
  app.frames(10)
  app.send({ elapsed:1 })
  assert.deepEqual(app.states,[])
  assert.deepEqual(app.events,['media','link','release','cancel','end'])
  assert.equal(app.handlers.size,0)
  assert.equal(app.timers.size,0)
})

test('权限未授予、取消后迟到的授权不打开链路，不发收音提示', async () => {
  const denied = await mock({denied:true})
  assert.match(denied.finished,/未获麦克风权限/u)
  assert.deepEqual(denied.states,[])
  assert.deepEqual(denied.events,['media','release','end'])
  const app = await mock({authorizing:true})
  app.mic.cancel()
  app.grant()
  await Promise.resolve()
  await Promise.resolve()
  assert.deepEqual(app.events,['media','release','end','release'])
  assert.equal(app.handlers.size,0)
  assert.equal(app.timers.size,0)
  assert.deepEqual(app.states,[])
})

test('初始音轨已静音不冒充就绪，恢复后仍无须讲话', async () => {
  const app = await mock()
  app.track.muted = true
  app.ready()
  assert.equal(app.states.at(-1),'检查输入')
  app.frames(10)
  app.send({elapsed:1})
  assert.equal(app.states.at(-1),'检查输入')
  app.track.muted = false
  app.frames(10)
  app.send({elapsed:2})
  assert.equal(app.states.at(-1),'正在收音')
  app.finish()
})

test('确认前拔出麦克风、停止、取消或积压退出，旧计时器和晚到进度不复活', async () => {
  for (const kind of ['unplug','stop','cancel','limit']) {
    const app = await mock()
    app.ready()
    const [timer] = app.timers
    app.frames(10)
    if (kind === 'unplug') app.track.onended()
    if (kind === 'stop') app.mic.stop()
    if (kind === 'cancel') app.mic.cancel()
    if (kind === 'limit') app.send({ stopping:true, limit:true })
    app.send({ elapsed:1 })
    timer.fn()
    assert.deepEqual(app.states,['确认输入'])
    if (kind === 'unplug') assert.ok(app.received.some(e => e.captureNotice))
    if (kind === 'unplug' || kind === 'stop') assert.ok(app.events.includes('drain'))
    assert.equal(app.timers.size,0)
    assert.equal(app.handlers.size,0)
    app.finish()
  }
})

test('试音仍由原始握手启动限时，临时回调不进服务和上下文，未批准不能打开云服务', () => {
  const events = [], input = []
  const request = { service:'aliyun', open:assert.fail, onInput:state => input.push(state) }
  assert.throws(() => beginRehearsal(request), /确认/u)
  let args
  const take = beginRehearsal({
    ...request, approved:true, hints:'旋涡星图',
    report: item => events.push(item), finish: assert.fail,
    open(...supplied) { args = supplied; return { cancel() {} } },
  })
  try {
    assert.deepEqual(args[7](),{ hints:'旋涡星图', recent:[], outline:[] })
    assert.equal(args[9].rehearsal,true)
    args[9].onInput('确认输入')
    args[2]({ready:true})
    args[2]({private:true,final:'暂不显示'})
    assert.deepEqual(events,[{ state:'listening' }, { restricted:true }])
    assert.deepEqual(input,['确认输入'])
  } finally {
    take.cancel()
  }
  args[9].onInput('正在收音')
  assert.deepEqual(input,['确认输入'])
})

test('输入停住后才到的旧进度不激活，已确认后输入中断也撤下肯定提示', () => {
  let now = 0, next
  const states = []
  const gate = functions.inputStartup(
    value => states.push(value),
    (fn, ms) => (next = {fn, ms}),
    () => { next = null },
    () => now,
  )
  gate.connected()
  for (let i=0;i<10;i++) gate.packet(4800, true)
  now = 6600
  gate.progress(1)
  assert.equal(states.at(-1), '检查输入')
  for (let i=0;i<10;i++) gate.packet(4800, true)
  gate.progress(1)
  assert.equal(states.at(-1), '确认输入')
  gate.progress(2)
  assert.equal(states.at(-1),'正在收音')
  now += 5300
  next.fn()
  assert.equal(states.at(-1),'检查输入')
  gate.stop()
  assert.equal(next,null)
})

test('可见按钮仅确认后为停止收音，连接、试跑、导入与收尾不会误命中', () => {
  const cases = [
    ['', '开始收音'], ['连接中','取消连接'], ['确认输入','停止'],
    ['等待确认','停止'], ['重新连接','停止'], ['检查输入','停止'],
    ['正在收音','停止收音'], ['正在收音 · 未区分发言人','停止收音'],
    ['收尾中','收尾中'], ['读取中','停止导入'], ['导入 20%','停止导入'], ['试跑中','停止试跑'],
    ['试跑中 · 未区分发言人','停止试跑'], ['未知状态','停止'],
  ]
  for (const [name, action] of cases) assert.equal(functions.inputAction(name),action)
  assert.equal(functions.inputNotice('确认输入').title,'确认麦克风输入')
  assert.equal(functions.inputNotice('正在收音'),undefined)
})

test('持续静音半分钟保持确认，计时器按检查窗口复用，停止后不再回调', () => {
  const states = []
  let now = 0, fired = 0, timer
  const gate = functions.inputStartup(
    value => states.push(value),
    (fn, ms) => (timer = {fn, at:now+ms}),
    () => { timer = null },
    () => now,
  )
  gate.connected()
  for (let n=1; n<=300; n++) {
    now = n*100
    if (timer?.at <= now) { fired++; timer.fn() }
    gate.packet(4800,true)
    if (n % 10 === 0) gate.progress(n/10)
  }
  assert.ok(fired >= 5 && fired <= 7)
  assert.deepEqual(states,['确认输入','正在收音'])
  const old = timer
  gate.stop()
  now += 10000
  old.fn()
  assert.equal(timer,null)
  assert.deepEqual(states,['确认输入','正在收音'])
})
