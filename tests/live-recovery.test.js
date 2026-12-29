import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { connectFun } from '../server/funAsr.js'
import { liveDeepOutline } from '../server/providers.js'
import { microphoneLink } from '../src/recording.js'
import { cloudProgress, delayedAudio, delayedDraft, outlineFailure } from '../src/liveRecovery.js'

function provider() {
  let socket
  const faults = [], received = [], up = []
  class Remote extends EventEmitter {
    readyState = 1
    bufferedAmount = 0
    constructor() {
      super()
      socket = this
    }
    send(data) { up.push(typeof data === 'string' ? JSON.parse(data) : data) }
    close() { this.emit('close') }
  }
  const stream = connectFun({ DASHSCOPE_WORKSPACE: 'local-only' }, '', {
    liveCanvas: true,
    fail: reason => faults.push(reason),
    send: info => received.push(info),
    sentence: info => received.push(info),
    ready() {},
  }, Remote)
  const event = (event, code, sentence) => socket.emit('message', JSON.stringify({
    header: { task_id: up[0].header.task_id, event, error_code: code, error_message: '不该转发的供应商返回信息' },
    payload: { output: { sentence } },
  }))
  socket.emit('open')
  event('task-started')
  return { stream, socket, event, faults, received, up }
}

test('服务故障按安全类别告知一次，断开后的回调和新音频均被丢弃', () => {
  for (const [code, label] of [
    ['Throttling.RateQuota', /限流/], ['TooManyRequests', /限流/], ['429', /限流/],
    ['ServiceUnavailable', /不可用/], ['ServiceBusy', /不可用/], ['503', /不可用/],
    ['GatewayTimeout', /超时/], ['408', /超时/], ['unknown', /听写失败/],
  ]) {
    const { stream, socket, event, faults, received, up } = provider()
    event('task-failed', code)
    socket.emit('error', new Error('不该转发的供应商返回信息'))
    socket.emit('close')
    event('result-generated', null, { sentence_id: 1, text: '迟到', sentence_end: true })
    stream.frame(Buffer.alloc(4800))
    assert.equal(up.length, 1)
    assert.equal(received.length, 0)
    assert.equal(faults.length, 1)
    assert.match(faults[0], label)
    assert.doesNotMatch(faults[0], /供应商返回信息/)
  }
})

test('握手、服务中断和整理异常不会在通知中显示供应商原文', () => {
  for (const [code, pattern] of [[429, /限流/], [502, /不可用/], [504, /超时/]]) {
    const { socket, faults } = provider()
    socket.emit('error', new Error('Unexpected server response: ' + code))
    assert.match(faults[0], pattern)
    assert.match(outlineFailure('故障细节 ' + code), pattern)
    assert.doesNotMatch(outlineFailure('故障细节 ' + code), /故障细节/)
  }
  const { socket, faults } = provider()
  socket.emit('error', new Error('故障细节'))
  assert.match(faults[0], /中断/)
  assert.doesNotMatch(faults[0], /故障细节|密钥/)
})

test('持续的上游积压只报告一次，恢复后低于一秒再清除', () => {
  const { socket, stream, received, up } = provider()
  for (const seconds of [0, 2, 3, 4, 3, 2, 1, .9, .8]) {
    socket.bufferedAmount = seconds * 48000
    stream.frame(Buffer.alloc(4800))
  }
  assert.equal(up.length, 10)
  assert.deepEqual(received, [{ speechBacklog: true }, { speechBacklog: false }])
})

test('整理故障降级为原话时只回传安全的原因，不能把失败的整理当成已发布要点', async () => {
  const text = '书店靠窗的阅读区需要增加座位。'
  const input = {
    title: '社区提议', text, turns: [{ ref: 0, text }], topicIndex: [], engineVersion: 2,
    singleAttempt: true, previous: [], provider: 'deepseek',
  }
  const detail = '不得转发的服务地址和参数'
  for (const [failure, category] of [
    [Object.assign(Error(detail), { rateLimited: true, status: 429 }), /限流/],
    [Object.assign(Error(detail), { name: 'TimeoutError' }), /超时/],
    [Object.assign(Error(detail), { status: 408 }), /超时/],
    [Object.assign(Error(detail), { transient: true, status: 504 }), /超时/],
    [new TypeError(detail, { cause: Error(detail) }), /连接中断/],
    ...[500, 502, 503].map(status => [Object.assign(Error(detail), { status, transient: true }), /不可用/]),
  ]) {
    let calls = 0
    const result = await liveDeepOutline({}, input, async env => {
      calls++
      assert.equal(env.retryDraft, false)
      throw failure
    })
    assert.equal(calls, 1)
    assert.equal(result.writerFallback, true)
    assert.match(result.warning, category)
    assert.match(result.warning, /原文已保留/)
    assert.doesNotMatch(JSON.stringify(result), /不得转发/)
    assert.deepEqual(result.events, [])
    assert.equal(result.outline[0]?.label, '原文片段')
  }
  const invalid = await liveDeepOutline({}, input, async () => { throw new SyntaxError(detail) })
  assert.equal(invalid.writerFallback, undefined)
  assert.doesNotMatch(invalid.warning, /限流|超时|不可用|不得转发/)
})

test('无效的中继消息立即停止当前会话，不吞掉后续状态也不重发', () => {
  for (const data of ['null', '[]', 'false', '42', '"响应"', '{']) {
    const closed = [], reported = []
    const socket = { readyState: 1, send() {}, close() { this.readyState = 3 } }
    const link = microphoneLink({
      service: 'aliyun', start() {}, connect: () => socket,
      report: x => reported.push(x), finish: x => closed.push(x),
    })
    socket.onopen()
    socket.onmessage({ data: '{"ready":true}' })
    socket.onmessage({ data })
    socket.onmessage({ data: '{"final":"失效的回复"}' })
    assert.deepEqual(closed, ['语音服务响应无效'])
    assert.equal(reported.some(x => x.final), false)
    link.cancel()
  }
})

test('安静时不报慢，草稿等待独立于本机回执，后来的定稿清除提示', t => {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 100 })
  const log = []
  const p = cloudProgress(item => log.push(item), Date.now)
  function seconds(count) {
    for (let i = 0; i < count; i++) {
      p.frame()
      t.mock.timers.tick(1000)
      p.receive({ elapsed: i + 1 })
    }
  }
  seconds(30)
  assert.deepEqual(log, [])
  p.receive({ id: 2, partial: '未完成句' })
  p.receive({ id: 1, final: '已完成句' })
  seconds(2)
  assert.deepEqual(log, [])
  seconds(2)
  assert.deepEqual(log, [{ captureNotice: true, warning: delayedDraft }])
  p.receive({ id: 2, final: '新定稿' })
  assert.deepEqual(log.at(-1), { clearCaptureNotice: delayedDraft })
  p.receive({ id: 3, partial: '私人断句', private: true })
  seconds(10)
  assert.equal(log.length, 2)
  assert.doesNotMatch(JSON.stringify(log), /未完成句|私人断句/)
})

test('没有草稿也能发现传输停滞，不靠重复提交音频恢复', () => {
  let time = 0
  const received = []
  const p = cloudProgress(info => received.push(info), () => time)
  for (time = 0; time < 3000; time += 100) p.frame()
  assert.equal(received.length, 0)
  p.frame()
  p.frame()
  assert.deepEqual(received, [{ captureNotice: true, warning: delayedAudio }])
  p.receive({ speechBacklog: true })
  p.receive({ elapsed: 3 })
  assert.equal(received.length, 1)
  p.receive({ speechBacklog: false })
  assert.deepEqual(received.at(-1), { clearCaptureNotice: delayedAudio })
})

for (const mode of ['cancel', 'stop', 'changeVocabulary', 'lost']) {
  test('停止、断开或切换后取消旧草稿计时 ' + mode, t => {
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const reported = [], sent = [], closed = []
    const socket = { readyState: 1, send: x => sent.push(x), close() { this.readyState = 3 } }
    const link = microphoneLink({
      service: 'aliyun', start() {}, connect: () => socket,
      report: x => reported.push(x), finish: x => closed.push(x),
    })
    socket.onopen()
    socket.onmessage({ data: '{"ready":true}' })
    socket.onmessage({ data: '{"partial":"上一句"}' })
    t.mock.timers.tick(2700)
    if (mode === 'lost') socket.onclose()
    else link[mode]()
    t.mock.timers.tick(3001)
    assert.equal(reported.some(x => x.captureNotice), false)
    assert.equal(sent.filter(x => typeof x !== 'string').length, 0)
    assert.equal(closed.length, mode === 'lost' ? 1 : 0)
    link.cancel()
  })
}
