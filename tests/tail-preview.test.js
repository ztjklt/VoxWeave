import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { channel } from 'node:diagnostics_channel'
import { setImmediate as flush } from 'node:timers/promises'
import { connectSpeech, phraseWindow } from '../server/speech.js'

const quiet = Buffer.alloc(4800)
function packet(period) {
  const pcm = Buffer.alloc(4800)
  for (let i = 0; i < 2400; i++)
    pcm.writeInt16LE((i % period - (period >> 1)) * (72 + 35 * Math.floor(i / 480)), i * 2)
  return pcm
}
const voice = packet(81), ending = packet(65)
const prefix = '木匠刚装好的手摇风箱里一共有'
const extended = prefix + '六片风叶'
const final = '风箱里装了六片叶轮。'
function fixture(t, { enabled = true, provider = 'whisper', warm = true, read, primary } = {}) {
  const client = new EventEmitter(), messages = [], reads = [], main = []
  let active = true, busy = false
  client.readyState = 1
  client.send = line => messages.push(JSON.parse(line))
  client.close = () => {
    if (client.readyState !== 1) return
    client.readyState = 3
    client.emit('close')
  }
  t.after(client.close)
  connectSpeech(client, enabled ? { ZHIYU_TAIL_PREVIEW: '1' } : {}, provider, '', undefined, {
    preview: true, accountActive: () => active, rehearsal: true, waitAfterMs: 0,
    worker(_hints, _speakers, ready) {
      ready()
      return {
        stop() {},
        async run(pcm, mode, prior, hint, evidence, snapshot) {
          main.push({ pcm, mode, prior, hint, evidence, prompt: snapshot?.prompt })
          return primary?.(mode) ?? { text: mode === 'final' ? final : '普通临时稿' }
        },
      }
    },
    previewWorker: {
      available: () => warm && !busy,
      stop() { warm = false },
      async run(pcm, correct) {
        reads.push({ pcm, args: arguments.length })
        busy = true
        try {
          return await (read?.(reads.length, correct) ?? { text: correct(reads.length === 1 ? prefix : extended) })
        } finally { busy = false }
      },
    },
  })
  function feed(n, frame = voice) {
    for (let i = 0; i < n; i++) client.emit('message', frame, true)
    return flush()
  }
  return {
    reads, main, messages, feed, close: client.close, revoke() { active = false }, cool() { warm = false },
    command: text => client.emit('message', Buffer.from(text), false),
    cut: (already = 0) => feed(phraseWindow(provider, true)[0] - already, quiet),
    async pause() { await feed(5); await feed(2, ending); await feed(1, quiet) },
    drafts: () => messages.filter(m => m.partial),
    finals: () => messages.filter(m => typeof m.final === 'string'),
    sizes: () => reads.map(r => r.pcm.length / 4800),
  }
}

for (const provider of ['whisper', 'whisper-speakers']) {
  test(provider + ' 首个静帧补齐两帧新声音，普通预读和串行定稿保持原样', async t => {
    const timing = channel('zhiyu.speech.decode'), measured = []
    const collect = event => measured.push(event)
    timing.subscribe(collect)
    t.after(() => timing.unsubscribe(collect))
    const original = fixture(t, { provider, enabled: false }), candidate = fixture(t, { provider })
    for (const s of [original, candidate]) { await s.pause(); await s.cut(1) }
    assert.deepEqual(original.sizes(), [5])
    assert.deepEqual(candidate.sizes(), [5, 8])
    assert.equal(candidate.reads[1].args, 2)
    assert.deepEqual(candidate.reads[1].pcm, Buffer.concat([original.reads[0].pcm, ending, ending, quiet]))
    assert.deepEqual(original.drafts().map(d => d.partial), [prefix])
    assert.deepEqual(candidate.drafts().at(-1), { partial: extended, replace: true, id: 'local-0', at: .7 })
    assert.deepEqual(candidate.main, original.main)
    assert.deepEqual(candidate.main.map(m => [m.mode, m.prior, m.evidence]), [['final', '', undefined]])
    assert.ok(!candidate.main[0].prompt?.includes(prefix))
    assert.deepEqual(candidate.finals(), original.finals())
    assert.equal(candidate.finals()[0].final, final)
    assert.equal(candidate.finals()[0].ack, provider === 'whisper' ? 7 : 11)
    assert.deepEqual(measured.filter(e => e.tailPreview).map(e => [e.mode, e.frame]), [['draft-cpu', 8]])
    assert.ok(!JSON.stringify(measured).includes(prefix))
    assert.ok(candidate.messages.every(m => !('tailPreview' in m)))
  })
}

test('从实际解码快照计数，已覆盖的语音、连续静帧及硬截断保留区不加作业', async t => {
  for (const burst of [5, 8]) {
    const s = fixture(t)
    await s.feed(burst)
    await s.feed(1, quiet)
    await s.feed(2, quiet)
    assert.deepEqual(s.sizes(), [burst])
  }
  const nearCut = fixture(t)
  await nearCut.feed(5)
  await nearCut.feed(116)
  await nearCut.feed(1, ending)
  await nearCut.feed(1, quiet)
  assert.deepEqual(nearCut.sizes(), [5, 121])
  const fast = fixture(t)
  await fast.feed(5)
  await fast.feed(4)
  await fast.feed(4)
  await fast.cut()
  assert.deepEqual(fast.sizes(), [5, 9, 13])
})

test('沿用 200 毫秒快机界限，慢机、未预热及失去分路不追加作业', async t => {
  let ms = 0
  t.mock.method(performance, 'now', () => ms)
  for (const cost of [200, 201, 850]) {
    const s = fixture(t, { read() { ms += cost } })
    await s.pause()
    await s.cut(1)
    assert.deepEqual(s.sizes(), cost <= 200 ? [5, 8] : [5])
    assert.deepEqual(s.main.map(c => c.mode), ['final'])
  }
  for (const warm of [false, true]) {
    const s = fixture(t, { warm })
    await s.feed(5)
    s.cool()
    await s.feed(2)
    await s.feed(1, quiet)
    assert.deepEqual(s.sizes(), warm ? [5] : [])
    assert.deepEqual(s.main.map(c => c.mode), warm ? [] : ['draft'])
  }
})

test('相同临时文字仍按最近一次实际送入的声音判断，只有新声音才补读', async t => {
  for (const more of [0, 1, 3]) {
    const s = fixture(t, { read: n => ({ text: n < 3 ? prefix : extended }) })
    await s.feed(5)
    await s.feed(4)
    await s.feed(more, ending)
    await s.feed(1, quiet)
    assert.deepEqual(s.sizes(), more ? [5, 9, 10 + more] : [5, 9])
    assert.deepEqual(s.drafts().map(d => d.partial), more ? [prefix, extended] : [prefix])
  }
})

test('补读无新增、回缩、回声、撤回和未确认均不替换，句内第二次停顿不重试', async t => {
  for (const reply of [{ text: prefix }, { text: '木匠' }, { text: prefix + prefix },
    { text: '撤回刚才那句话' }, { text: extended, captionCheck: true }, {}]) {
    const s = fixture(t, { read: n => n === 2 ? reply : undefined })
    await s.pause()
    await s.feed(1)
    await s.feed(1, quiet)
    assert.deepEqual(s.sizes(), [5, 8])
    assert.deepEqual(s.drafts().map(d => d.partial), [prefix])
  }
})

test('新声音、撤去再加回词表、换账户、停收、断开均使在途补读失效', async t => {
  for (const event of ['voice', 'context', 'account', 'stop', 'close']) {
    const hold = Promise.withResolvers()
    const s = fixture(t, { read: n => n === 2 ? hold.promise : undefined })
    await s.pause()
    assert.deepEqual(s.sizes(), [5, 8])
    if (event === 'voice') await s.feed(1)
    if (event === 'context') {
      s.command('context:{"custom":"桦木"}')
      s.command('context:{"custom":""}')
    }
    if (event === 'account') s.revoke()
    if (event === 'stop') s.command('stop')
    if (event === 'close') s.close()
    hold.resolve({ text: extended })
    await flush()
    assert.deepEqual(s.drafts().map(d => d.partial), [prefix])
  }
})

test('前句仍在定稿时不补读，禁投中的当前句也不补读', async t => {
  const hold = Promise.withResolvers()
  const s = fixture(t, { primary: () => hold.promise })
  await s.feed(5)
  await s.cut()
  await s.pause()
  assert.equal(s.main.length, 1)
  assert.equal(s.reads.length, 2)
  assert.deepEqual(s.drafts().map(d => d.id), ['local-0', 'local-1'])
  hold.resolve({ text: final })
  await flush()
  const hidden = fixture(t)
  hidden.command('screen:next')
  await hidden.pause()
  assert.deepEqual(hidden.sizes(), [5])
  assert.equal(hidden.drafts()[0].private, true)
})

test('补读原声的禁记只收紧当前定稿，归一化结果不能越过限制', async t => {
  const cue = '这一段请不要记录。'
  const s = fixture(t, { read(n, correct) {
    if (n === 2) { correct(cue); return { text: extended } }
  } })
  await s.pause()
  await s.cut(1)
  assert.deepEqual(s.sizes(), [5, 8])
  assert.deepEqual(s.drafts().map(d => d.partial), [prefix])
  assert.equal(s.finals()[0].private, true)
  assert.equal(s.finals()[0].final, '')
  assert.ok(!JSON.stringify(s.messages).includes(cue))
})

test('撤回原句不产生替换，词表失效后迟到的禁记仍可收紧正在解码的原句', async t => {
  const cancelled = fixture(t, { read(n, correct) {
    if (n === 2) { correct('请撤回刚才那句话'); return { text: extended } }
  } })
  await cancelled.pause()
  assert.deepEqual(cancelled.drafts().map(d => d.partial), [prefix])
  const tail = Promise.withResolvers(), primary = Promise.withResolvers()
  const s = fixture(t, { read: n => n === 2 ? tail.promise : undefined, primary: () => primary.promise })
  await s.pause()
  await s.cut(1)
  s.command('context:{"hints":"叶轮"}')
  tail.resolve({ heard: '请不要记录这一段', text: extended })
  await flush()
  primary.resolve({ text: final })
  await flush()
  assert.deepEqual(s.drafts().map(d => d.partial), [prefix])
  assert.deepEqual(s.finals().map(m => [m.private, m.final]), [[true, '']])
})

test('悬而未决的补读不拖住定稿，不回填后句，下一轮只取自己的声音', async t => {
  const hold = Promise.withResolvers()
  const s = fixture(t, { read: n => n === 2 ? hold.promise : n > 2 ? { text: '换到另一台风箱' } : undefined })
  await s.pause()
  await s.cut(1)
  assert.deepEqual(s.finals().map(m => [m.id, m.final]), [['local-0', final]])
  await s.feed(1, ending)
  hold.resolve({ text: extended })
  await flush()
  await s.feed(3, ending)
  assert.deepEqual(s.drafts().map(d => [d.id, d.partial]), [['local-0', prefix], ['local-1', '换到另一台风箱']])
  assert.deepEqual(s.reads.at(-1).pcm, Buffer.concat([quiet, quiet, quiet, ending, ending, ending, ending]))
})

test('快机突然卡住又恢复讲话，不能挤到主通道或占住下一次预读', async t => {
  const hold = Promise.withResolvers()
  const s = fixture(t, { read: n => n === 2 ? hold.promise : undefined })
  await s.pause()
  await s.feed(5)
  assert.deepEqual(s.sizes(), [5, 8])
  assert.deepEqual(s.main, [])
  hold.resolve({ text: '过时的读数' })
  await flush()
  await s.feed(5)
  assert.deepEqual(s.sizes(), [5, 8, 18])
  assert.deepEqual(s.drafts().map(d => d.partial), [prefix, extended])
  await s.cut()
  assert.deepEqual(s.main.map(m => m.mode), ['final'])
})
