import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { setImmediate as tick } from 'node:timers/promises'
import { connectSpeech } from '../server/speech.js'

// Exercise the real Fun-ASR handler with inert endpoints. The first turn's
// optional local ambiguity check holds the second complete turn in order.
class Endpoint extends EventEmitter {
  readyState = 1
  data = []
  send(message) { this.data.push(JSON.parse(message)) }
  close() {
    if (this.readyState !== 1) return
    this.readyState = 3
    this.emit('close')
  }
}
const utterance = '这个项目叫季梭。'
const normalized = '这个项目叫霁梭。'

async function delayed(hints, changes) {
  const desk = new Endpoint()
  let service, release, turns = 0
  class MemoryService extends Endpoint {
    constructor() { super(); service = this }
  }
  const wait = new Promise(resolve => { release = resolve })
  connectSpeech(desk, { DASHSCOPE_WORKSPACE: 'offline-fixture' }, 'aliyun', hints, MemoryService, {
    title: '合成讲稿',
    disambiguate() { turns++; return wait },
    worker() { assert.fail('unexpected local worker') },
  })
  try {
    service.emit('open')
    const id = service.data[0].header.task_id
    const send = (event, sentence) => service.emit('message', JSON.stringify({
      header: { event, task_id: id }, payload: { output: { sentence } },
    }))
    send('task-started')
    const say = (n, text) => send('result-generated', {
      text, sentence_id: n, begin_time: n * 1600, end_time: n * 1600 + 1500, sentence_end: true,
    })
    say(0, '今天讨论部署步骤。')
    await tick()
    assert.equal(turns, 1)
    say(1, utterance)
    assert.equal(desk.data.some(item => item.final), false)
    for (const next of changes) {
      const frame = { hints: next, recent: [{ text: '计划明天完成。' }] }
      desk.emit('message', Buffer.from('context:' + JSON.stringify(frame)), false)
    }
    release()
    await tick()
    say(2, utterance)
    await tick()
    const rows = desk.data.filter(item => item.final)
    assert.deepEqual(rows.map(item => item.id), ['ali-0', 'ali-1', 'ali-2'])
    return rows.slice(1)
  } finally {
    release()
    desk.close()
  }
}

for (const [scope, initial, updates] of [
  ['首次增加', '', ['霁梭']],
  ['清空又重加', '霁梭', ['', '霁梭']],
  ['整份替换', '冬澄', ['霁梭']],
]) {
  test('专名' + scope + '不能回填已经收到的旧定稿，后续新句仍能用新授权', async () => {
    const [old, next] = await delayed(initial, updates)
    assert.equal(old.final, utterance)
    assert.equal(old.heard, undefined)
    assert.equal(old.spellings, undefined)
    assert.equal(next.final, normalized)
    assert.equal(next.heard, utterance)
  })
}

test('普通上下文更新不改变同一代校对，撤销后不能继续使用', async () => {
  for (const row of await delayed('霁梭', ['霁梭'])) {
    assert.equal(row.final, normalized)
    assert.equal(row.heard, utterance)
  }
  for (const row of await delayed('霁梭', [''])) assert.equal(row.final, utterance)
})
