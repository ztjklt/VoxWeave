import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { setImmediate } from 'node:timers/promises'
import { connectSpeech, segmenter } from '../server/speech.js'

function frame(level, lead = 0, bed = 550) {
  const packet = Buffer.alloc(4800)
  for (let i = 0; i < packet.length; i += 2) packet.writeInt16LE(i < 480 * lead ? bed : level, i)
  return packet
}

function run({ adaptive = true, live = true, count = 41, high = 6000, bed = 550, head = 1, interruption = false } = {}) {
  const rows = [], pcm = []
  const mic = segmenter((bytes) => pcm.push(bytes), (from, to) => rows.push([from, to, pcm.length]), 4, 125, live, adaptive)
  const lead = [...Array(count).fill(frame(high)), frame(bed), frame(bed)]
  if (interruption) lead.at(-1).writeInt16LE(26500, 2400)
  const packets = [...lead, frame(high, head, bed), frame(high)]
  for (const packet of packets) mic.frame(packet)
  mic.finish()
  assert.deepEqual(Buffer.concat(pcm), Buffer.concat(packets))
  return rows
}

test('清楚的前景语音间有持续低底乐，起音包只进入新句，历史录音和文件仍按旧阈值断句', () => {
  assert.deepEqual(run(), [[0, 4.3, 43], [4.3, 4.5, 45]])
  for (const params of [{ adaptive: false }, { live: false }, { head: 0 }, { interruption: true },
    { bed: 1800, high: 16000 }, { high: 2500 }]) {
    assert.deepEqual(run(params), [[0, 4.5, 45]])
  }
  assert.deepEqual(run({ count: 37 }), [[0, 4.1, 41]])
})

test('宽动态判据不会改动无停顿的硬切点，也不继承上一轮峰值', () => {
  const rows = []
  const mic = segmenter(() => {}, (a, b) => rows.push([a, b]), 4, 125, true, true)
  for (const packet of [...Array(125).fill(frame(11000)), ...Array(41).fill(frame(800)),
    frame(360), frame(360), frame(800, 3, 360)]) mic.frame(packet)
  mic.finish()
  assert.deepEqual(rows, [[0, 12.5], [12.5, 16.9]])
})

test('草稿或原识别中的发布限制不能被定稿改写清掉，下一句可正常定稿', async () => {
  for (const cue of ['别上屏', '不要记录', '保密']) {
    const client = new EventEmitter()
    client.readyState = 1
    const sent = []
    client.send = (json) => sent.push(JSON.parse(json))
    client.close = () => client.emit('close')
    let finals = 0, drafts = 0
    connectSpeech(client, {}, 'whisper-speakers', '', undefined, {
      preview: true,
      worker(_hints, _group, ready) {
        ready()
        return {
          stop() {},
          async run(_bytes, mode) {
            if (mode === 'draft') return { text: !drafts++ && cue !== '保密' ? cue + '，第一轮提案' : '准备投票' }
            if (finals++) return { text: '下一轮正常投票。' }
            return { text: '第一轮提案准备投票。', gapRestored: true,
              ...(cue === '保密' && { heard: cue + '，第一轮提案准备投票。' }) }
          },
        }
      },
    })
    for (let turn = 0; turn < 2; turn++) {
      for (let i = 0; i < 12; i++) {
        client.emit('message', frame(2200), true)
        await setImmediate()
      }
      for (let i = 0; i < 4; i++) client.emit('message', frame(0), true)
      await setImmediate()
    }
    const stop = once(client, 'close')
    client.emit('message', Buffer.from('stop'), false)
    await stop
    const rows = sent.filter((item) => 'final' in item)
    assert.deepEqual(rows.map((row) => [row.final, row.ack]), [['', 16], ['下一轮正常投票。', 32]])
    assert.ok(!rows[0].gapRestored && !rows[0].heard)
    assert.equal(sent.filter((item) => item.warning).length, 1)
    assert.equal(sent.filter((item) => item.gapReview && item.review).length, cue === '不要记录' ? 0 : 1)
  }
})
