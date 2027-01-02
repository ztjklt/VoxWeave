import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { setImmediate as next } from 'node:timers/promises'
import { connectSpeech, phraseWindow } from '../server/speech.js'
import { localReading } from '../server/local.js'

// The recognizers and socket are in memory. Exercise the actual packet,
// segmentation, per-turn barrier, local alias, omission and JSON send path.
const voice = Buffer.alloc(4800), quiet = Buffer.alloc(4800)
for (let n = 0; n < 2400; n++) voice.writeInt16LE((n % 83 - 41) * (115 + 5 * (n % 7)), 2 * n)
const candidate = '临时形状甲'
const protectedText = '未发布形状乙'
const publicText = '再看下一个轮廓。'

function open(t, { provider = 'whisper', final, draft, review, lane }) {
  const client = new EventEmitter()
  const sent = [], calls = []
  client.readyState = 1
  client.send = packet => sent.push(JSON.parse(packet))
  client.close = () => {
    if (client.readyState === 3) return
    client.readyState = 3
    client.emit('close')
  }
  t.after(client.close)
  const closed = once(client, 'close')
  let turn = 0
  connectSpeech(client, {}, provider, '', undefined, {
    preview: true, review: !!review, rehearsal: true, previewWorker: lane,
    worker(_hints, _speakers, ready) {
      ready()
      return {
        stop() {},
        async run(_pcm, mode, prior, hint, gap, snapshot) {
          calls.push({ mode, prior, hint, gap, prompt: snapshot?.prompt })
          if (mode === 'review') return review()
          if (mode === 'draft') return draft?.(turn) ?? { text: '' }
          return final(turn++)
        },
      }
    },
  })
  async function frames(n, data) {
    for (let i = 0; i < n; i++) client.emit('message', data, true)
    await next()
  }
  return {
    sent, calls, speak: () => frames(7, voice), pause: () => frames(phraseWindow(provider, true)[0], quiet),
    finals: () => sent.filter(row => Object.hasOwn(row, 'final')),
    async stop() {
      client.emit('message', Buffer.from('stop'), false)
      await closed
      assert.equal(sent.filter(row => row.end).length, 1)
      assert.ok(!sent.some(row => row.error))
    },
  }
}

for (const provider of ['whisper', 'whisper-speakers']) {
  test(provider + ' · 先得定稿、后得独立草稿原句，封口前禁止发送，紧邻公开句正常', async t => {
    let deliver
    const lane = {
      available: () => !deliver,
      stop() {},
      run(pcm, correct) {
        return new Promise(resolve => { deliver = raw => resolve({ text: correct(raw) }) })
      },
    }
    const s = open(t, { provider, lane, final: n => ({ text: n ? publicText : protectedText }) })
    await s.speak()
    assert.equal(typeof deliver, 'function')
    await s.pause()
    assert.equal(s.calls.filter(x => x.mode === 'final').length, 1)
    assert.equal(s.finals().length, 0)
    deliver('等等，我改口，这几句先别记了。')
    await next()
    const sealed = s.finals()[0]
    assert.equal(sealed?.private, true)
    assert.equal(sealed?.final, '')
    assert.ok(Number.isInteger(sealed.ack))
    await s.speak()
    await s.pause()
    await s.stop()
    const second = s.finals()[1]
    assert.equal(second.final, publicText)
    assert.ok(!second.private && second.id !== sealed.id && second.ack > sealed.ack)
    assert.equal(s.finals().length, 2)
    assert.doesNotMatch(JSON.stringify(s.sent), /未发布形状乙|先别记/)
  })
}

test('串行草稿只在原句含提示，定稿和复听不能恢复正文', async t => {
  const s = open(t, {
    draft: () => ({ heard: '刚才那一句请不要记下来。', text: candidate }),
    final: () => ({ text: protectedText, gapReview: protectedText }),
    review: () => ({ text: protectedText }),
  })
  await s.speak()
  await s.pause()
  await s.stop()
  assert.ok(s.sent.some(x => x.partial && x.private))
  assert.ok(!s.sent.some(x => (x.partial && !x.private) || x.review))
  assert.equal(s.finals()[0]?.final, '')
  assert.equal(s.finals()[0]?.private, true)
  assert.ok(!JSON.stringify(s.sent).includes(protectedText))
  assert.ok(!s.calls.some(x => x.mode === 'review'))
})

test('真实本机归一化先识别禁记，既不改写原句也不从其他字段带回', async t => {
  let changes = 0
  const raw = '这个先别记。' + protectedText
  const s = open(t, { final: () => localReading({ text: raw }, () => { changes++; return candidate }) })
  await s.speak()
  await s.pause()
  await s.stop()
  assert.equal(changes, 0)
  assert.equal(s.finals()[0]?.private, true)
  assert.equal(s.finals()[0]?.final, '')
  assert.ok(!JSON.stringify(s.sent).includes(protectedText))
})

test('只有复听听到禁记时，复听正文不回流，原公开定稿不替换', async t => {
  const s = open(t, { final: () => ({ text: publicText }),
    review: () => ({ text: protectedText, heard: '这句不要记进纪要。' }) })
  await s.speak()
  await s.pause()
  await s.stop()
  assert.ok(s.calls.some(x => x.mode === 'review'))
  assert.equal(s.finals()[0]?.final, publicText)
  assert.ok(!s.sent.some(x => x.review))
  assert.ok(!JSON.stringify(s.sent).includes(protectedText))
})

test('真实传输入口保留引述、转述、否定、记忆词及其正常相邻句', async t => {
  const publicRows = ['举例来说，“不要记”是祈使语。', '他刚才说，这句话别记。',
    '我没让你别记。', '还记得那张图吗？', '别记错位置。', publicText]
  const s = open(t, { final: n => ({ text: publicRows[n] }), draft: n => ({ text: publicRows[n] }) })
  for (const unused of publicRows) { await s.speak(); await s.pause() }
  await s.stop()
  assert.deepEqual(s.finals().map(row => row.final), publicRows)
  assert.ok(!s.sent.some(row => row.private))
})
