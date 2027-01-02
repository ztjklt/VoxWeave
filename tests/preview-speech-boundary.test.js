const { default: test } = await import('node:test')
const { default: assert } = await import('node:assert/strict')
const { EventEmitter } = await import('node:events')
const { connectSpeech, phraseWindow } = await import('../server/speech.js')
const { restrictedReading } = await import('../server/speechPrivacy.js')
const tick = () => new Promise(resolve => setImmediate(resolve))
const primaryText = '主通道保留这一句。'
const guess = '几个不同大小的圆环沿着边缘依次排开。'
const cue = '这段不要记。'
const terms = '示意图'
const packet = Buffer.alloc(4800)
// Nonconstant synthetic PCM. No file, microphone, model, service or timer-based replay.
for (let i = 0; i < 2400; i++)
  packet.writeInt16LE((i % 77 - 38) * (135 + 4 * Math.floor(i / 480)), 2 * i)
const silence = Buffer.alloc(4800)

function fixture(t, { preview = true, provider = 'whisper', warm = true } = {}) {
  const client = new EventEmitter(), messages = [], calls = []
  let request, allowed = true, closed = false
  client.readyState = 1
  client.send = data => messages.push(JSON.parse(data))
  client.close = () => {
    if (closed) return
    closed = true
    client.readyState = 3
    client.emit('close')
  }
  const lane = {
    submitted: 0, invalidated: 0, stopped: 0, primary: 0, idle: 0,
    watch(active, busy) { this.active = active; this.busy = busy },
    available() { return warm && !request && !this.stopped },
    run(pcm, correct) {
      this.submitted++
      this.shape = [Buffer.isBuffer(pcm), typeof correct, arguments.length]
      return new Promise((resolve, reject) => { request = { correct, resolve, reject } })
    },
    // Deliberately weaker than the production lane. A stale result can
    // still reach the wrapper after invalidation or a context round trip.
    invalidate() { this.invalidated++ },
    beforePrimary() { this.primary++ },
    observe(idle) { if (idle && !this.busy()) this.idle++ },
    stop() {
      this.stopped++
      request?.resolve({})
      request = undefined
    },
    answer(raw, override) {
      assert.ok(request)
      const text = request.correct(raw)
      request.resolve({ text: override ?? text })
      request = undefined
    },
    timeout() {
      assert.ok(request)
      // Even a normalization callback can cross the lane's deadline.
      // Its raw witness must never be promoted to a replacement text.
      request.correct(guess)
      warm = false
      request.resolve({})
      request = undefined
    },
    fail() {
      assert.ok(request)
      request.reject(Error('synthetic failure'))
      request = undefined
    },
    warm() { warm = true },
  }
  t.after(client.close)
  const worker = (_, separated, ready) => {
    ready()
    return {
      stop() {},
      setContext() {},
      async run(pcm, mode, prior, hint, gap, snapshot, permitted) {
        calls.push({ mode, prior, hint, gap, separated, prompt: permitted?.prompt ?? snapshot?.prompt })
        return { text: mode === 'final' ? primaryText : '普通临时字句' }
      },
    }
  }
  connectSpeech(client, {}, provider, terms, undefined, {
    worker, previewWorker: lane, preview, review: false, rehearsal: true, accountActive: () => allowed,
  })
  const frames = (buf, count) => {
    for (let i = 0; i < count; i++) client.emit('message', buf, true)
  }
  const command = s => client.emit('message', Buffer.from(s), false)
  return {
    lane, client, messages, calls,
    finals: () => messages.filter(m => typeof m.final === 'string'),
    partials: () => messages.filter(m => m.partial),
    speak: async () => { frames(packet, 7); await tick() },
    constant: async () => { frames(Buffer.alloc(4800, 12), 7); await tick() },
    cut: async () => { frames(silence, phraseWindow(provider, preview)[0]); await tick() },
    idle: async () => { frames(silence, 2); await tick() },
    context: (hints, recent) => command('context:' + JSON.stringify({ hints, recent })),
    revoke: () => { allowed = false },
    stop: () => command('stop'),
  }
}

test('主队列先解码，待本句原始隐私提示落定后才发送', async t => {
  const f = fixture(t)
  assert.ok(restrictedReading(cue))
  await f.speak()
  assert.deepEqual(f.lane.shape, [true, 'function', 2])
  await f.cut()
  assert.equal(f.calls.filter(c => c.mode === 'final').length, 1)
  assert.equal(f.finals().length, 0)
  assert.equal(f.lane.busy(), true)
  f.lane.answer(cue, guess)
  await tick()
  assert.equal(f.finals().length, 1)
  assert.equal(f.finals()[0].private, true)
  assert.equal(f.finals()[0].final, '')
  assert.equal(f.partials().length, 0)
  assert(!JSON.stringify(f.messages).includes(cue))
  assert(!JSON.stringify(f.messages).includes(guess))
})

test('正常独立草稿可见，但不能参与主听写词表、缺口依据或定稿', async t => {
  const f = fixture(t, { provider: 'whisper-speakers' })
  await f.speak()
  f.lane.answer(guess)
  await tick()
  assert.equal(f.partials().at(-1)?.partial, guess)
  assert.equal(f.partials().at(-1)?.heard, undefined)
  await f.cut()
  const main = f.calls.find(c => c.mode === 'final')
  assert.ok(main.separated)
  assert.equal(main.prior, '')
  assert.equal(main.gap, undefined)
  assert(!main.prompt?.includes(guess))
  assert.equal(f.finals()[0]?.final, primaryText)
  assert.equal(f.finals()[0]?.heard, undefined)
})

test('撤去词表再加回不会复活在途猜测，迟到原句仍可限制本句', async t => {
  const f = fixture(t)
  await f.speak()
  f.context('')
  f.context(terms)
  assert.equal(f.lane.invalidated, 2)
  f.lane.answer(cue, guess)
  await tick()
  await f.cut()
  assert.equal(f.partials().length, 0)
  assert.equal(f.finals()[0]?.private, true)
  assert(!JSON.stringify(f.messages).includes(guess))
})

test('归一化结束和交付之间的词表撤回取消普通猜测', async t => {
  const f = fixture(t)
  await f.speak()
  f.lane.answer(guess)
  f.context('')
  f.context(terms)
  await tick()
  await f.cut()
  assert.equal(f.partials().length, 0)
  assert.equal(f.finals()[0]?.final, primaryText)
  assert(!JSON.stringify(f.calls).includes(guess))
})

test('只更新近期上下文不撤去本句已经获准的词表', async t => {
  const f = fixture(t)
  await f.speak()
  f.context(terms, [{ text: '另一个部件是方形。' }])
  assert.equal(f.lane.invalidated, 0)
  f.lane.answer(guess)
  await tick()
  assert.equal(f.partials().at(-1)?.partial, guess)
})

test('当前版已判定的常量信号不绕到 CPU 分路', async t => {
  const f = fixture(t)
  await f.constant()
  assert.equal(f.lane.submitted, 0)
  assert.equal(f.partials().length, 0)
})

test('分路超时释放本句，真实空闲观察后可再次采用已恢复的分路', async t => {
  const f = fixture(t)
  await f.speak()
  await f.cut()
  assert.equal(f.finals().length, 0)
  f.lane.timeout()
  await tick()
  assert.equal(f.finals()[0]?.final, primaryText)
  assert.equal(f.partials().length, 0)
  assert.ok(f.lane.primary > 0)
  await f.idle()
  assert.ok(f.lane.idle > 0)
  assert.equal(f.lane.stopped, 0)
  f.lane.warm()
  await f.speak()
  assert.equal(f.lane.submitted, 2)
  f.lane.answer(guess)
  await tick()
  assert.equal(f.partials().at(-1)?.partial, guess)
})

test('硬失败仅停分路，后续草稿仍经过原串行队列', async t => {
  const f = fixture(t)
  await f.speak()
  f.lane.fail()
  await tick()
  await f.cut()
  assert.equal(f.lane.stopped, 1)
  assert.equal(f.finals()[0]?.final, primaryText)
  await f.speak()
  assert.ok(f.calls.some(c => c.mode === 'draft'))
  assert.equal(f.lane.submitted, 1)
})

test('停收、断开和失去授权均不得送出刚返回的独立草稿', async t => {
  for (const action of ['stop', 'close', 'revoke']) {
    const f = fixture(t)
    await f.speak()
    f.lane.answer(guess)
    if (action === 'close') f.client.close()
    else f[action]()
    await tick()
    assert(!JSON.stringify(f.messages).includes(guess))
    assert.equal(f.lane.active(), false)
    if (action === 'stop') assert.equal(f.finals()[0]?.final, primaryText)
    f.client.close()
    assert.equal(f.lane.stopped, 1)
  }
})

test('未启用实时预览的本机导入不接分路，未预热时沿用主队列', async t => {
  const file = fixture(t, { preview: false })
  await file.speak()
  await file.cut()
  assert.equal(file.lane.active, undefined)
  assert.equal(file.lane.submitted, 0)
  assert.equal(file.finals()[0]?.final, primaryText)
  const cold = fixture(t, { warm: false })
  await cold.speak()
  assert.equal(cold.lane.submitted, 0)
  assert.ok(cold.calls.some(c => c.mode === 'draft'))
})
