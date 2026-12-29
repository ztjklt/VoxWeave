import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { connectFun } from '../server/funAsr.js'
import { makeMeter, funAsrSecondCny } from '../server/usage.js'
import { speechRates } from '../src/costs.js'

function setup(meter = makeMeter(null)) {
  let sock, taskId
  class Mock extends EventEmitter {
    readyState = 1
    constructor() { super(); sock = this }
    send(packet) {
      if (typeof packet === 'string') taskId = JSON.parse(packet).header.task_id
    }
    close() { this.readyState = 3; this.emit('close') }
  }
  const nop = () => {}
  const rec = connectFun({ meter, DASHSCOPE_WORKSPACE: 'unit', DASHSCOPE_API_KEY: 'fake' }, '', {
    send: nop, ready: nop, sentence: nop, finish: nop, fail: nop,
  }, Mock)
  const event = (event, duration, sentence, task_id = taskId) => sock.emit('message', JSON.stringify({
    header: { event, task_id },
    payload: { usage: duration == null ? null : { duration }, output: { sentence } },
  }))
  sock.emit('open')
  event('task-started')
  const final = (duration, sentence_id, extra = {}, task) =>
    event('result-generated', duration, { sentence_id, text: '例句', sentence_end: true, ...extra }, task)
  const row = () => meter.report().providers.aliyun
  return { sock, rec, event, final, row }
}
test('百炼 · 句末用量按同一任务累计，重复、乱序、半句和错误任务不多记，空尾包保留累计', () => {
  const { rec, event, final, row } = setup()
  rec.frame(Buffer.alloc(48000 * 5))
  final(2, 1)
  final(2, 1)
  final(100, 2, { sentence_end: false })
  final(75, 2, {}, 'wrong')
  final(5, 2)
  final(3, 1)
  rec.finish()
  event('task-finished')
  event('task-finished', 10)
  rec.close()
  assert.equal(row().calls, 1)
  assert.equal(row().seconds, 5)
  assert.equal(row().sentSeconds, 5)
  assert.equal(row().cost, 5 * funAsrSecondCny)
  assert.equal(row().missing + row().failed + row().unpriced, 0)
  assert.equal(speechRates.find(([id]) => id.includes('Fun-ASR'))[1], funAsrSecondCny * 3600)
})
test('百炼 · 同一场重连各记一笔，无回执和真实零秒分开，失败时保留已知时长', () => {
  const meter = makeMeter(null)
  const a = setup(meter)
  a.rec.frame(Buffer.alloc(96000))
  a.final(1, 1)
  a.sock.emit('error', Error('offline'))
  a.rec.close()
  const b = setup(meter)
  b.rec.frame(Buffer.alloc(4800))
  b.event('task-finished')
  const c = setup(meter)
  c.event('task-finished', 0)
  assert.equal(c.row().seconds, 1)
  assert.equal(c.row().sentSeconds, 2.1)
  assert.equal(c.row().calls, 3)
  assert.equal(c.row().failed, 1)
  assert.equal(c.row().unpriced, 2)
  assert.equal(c.row().missing, 1)
  assert.equal(c.row().cost, funAsrSecondCny)
})
test('百炼 · 读入旧计数，两个进程各写一笔，不写入原文和凭证', t => {
  const parent = mkdtempSync(join(tmpdir(), 'speech-meter-'))
  t.after(() => rmSync(parent, { recursive: true, force: true }))
  const file = join(parent, 'usage.json')
  const old = makeMeter(null)
  old.add({ provider: 'deepseek', model: 'deepseek-flash', usage: { prompt_tokens: 700, completion_tokens: 20 } })
  const snapshot = old.report()
  delete snapshot.providers.aliyun
  delete snapshot.durable
  writeFileSync(file, JSON.stringify(snapshot))
  const a = setup(makeMeter(file)), b = setup(makeMeter(file))
  a.final(4, 1)
  b.final(5, 1)
  a.event('task-finished', 6)
  b.event('task-finished')
  const current = makeMeter(file).report()
  assert.ok(current.durable)
  assert.deepEqual(current.providers.deepseek, snapshot.providers.deepseek)
  assert.equal(current.providers.aliyun.calls, 2)
  assert.equal(current.providers.aliyun.seconds, 11)
  assert.doesNotMatch(readFileSync(file, 'utf8'), /例句|fake|unit|task_id|sentenc/u)
})
