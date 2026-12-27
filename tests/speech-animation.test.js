import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { connectSpeech } from '../server/speech.js'

const speech = Buffer.alloc(4800, 9)
const quiet = Buffer.alloc(4800)
const tick = () => new Promise((resolve) => setImmediate(resolve))

class Socket extends EventEmitter {
  readyState = 1
  messages = []
  send(msg) {
    this.messages.push(JSON.parse(msg))
  }
  close() {
    if (this.readyState === 1) {
      this.readyState = 3
      this.emit('close')
    }
  }
  phrase() {
    for (let i = 0; i < 4; i++) this.emit('message', speech, true)
    for (let i = 0; i < 8; i++) this.emit('message', quiet, true)
  }
  stop() {
    this.emit('message', Buffer.from('stop'), false)
  }
  animations() {
    return this.messages.filter((m) => m.animation)
  }
}

const localWorker = (text) => (hints, group, ready) => {
  ready()
  return {
    setContext() {},
    stop() {},
    run: async () => ({ text }),
  }
}

const planned = {
  animation: {
    scene: 'trend',
    motion: 'rise',
    subjects: ['CPI', '9.3%'],
    emphasis: '9.3%',
    duration: 2.6,
    asset: { kind: 'chart', type: 'trend', label: '9.3%', values: ['9.3%'], motion: 'rise' },
  },
}

test('animation sidecar is off by default and never calls the planner', async () => {
  for (const env of [{}, { ZHIYU_ANIMATION: '0' }]) {
    const client = new Socket()
    const closed = new Promise((resolve) => client.on('close', resolve))
    let calls = 0
    connectSpeech(client, env, 'whisper', '', undefined, {
      preview: true,
      worker: localWorker('CPI同比上涨9.3%'),
      planAnimation: async () => {
        calls++
        return planned
      },
    })
    client.phrase()
    client.stop()
    await closed
    assert.equal(calls, 0)
    assert.equal(client.animations().length, 0)
    assert.equal(client.messages.filter((m) => m.final).length, 1)
    assert.equal(client.messages.at(-1).end, true)
  }
})

test('enabled local path emits animation aligned with the final and commit snapshot', async () => {
  const client = new Socket()
  const closed = new Promise((resolve) => client.on('close', resolve))
  let snapshot
  connectSpeech(client, { ZHIYU_ANIMATION: '1' }, 'whisper', '', undefined, {
    preview: true,
    worker: localWorker('CPI同比上涨9.3%'),
    planAnimation: async (_env, text, ctx) => {
      snapshot = ctx
      assert.equal(text, 'CPI同比上涨9.3%')
      return planned
    },
  })
  client.emit('message', Buffer.from('context:' + JSON.stringify({ preset: 'finance' })), false)
  client.phrase()
  await tick()
  client.stop()
  await closed

  const finals = client.messages.filter((m) => m.final)
  const anims = client.animations()
  assert.equal(finals.length, 1)
  assert.equal(anims.length, 1)
  assert.equal(anims[0].id, finals[0].id)
  assert.equal(anims[0].at, finals[0].at)
  assert.equal(anims[0].animation.asset.kind, 'chart')
  assert.match(snapshot.prompt, /CPI/)
  assert.ok(!client.messages.some((m) => m.error))
  assert.equal(client.messages.at(-1).end, true)
})

test('sidecar emits one ordered beat per finalized sentence and never delays finals or end', async () => {
  const client = new Socket()
  const closed = new Promise((resolve) => client.on('close', resolve))
  const seen = []
  const lines = ['CPI同比上涨9.3%', 'PPI同比下降2.1%']
  let idx = 0
  const variants = (hints, group, ready) => {
    ready()
    return {
      setContext() {},
      stop() {},
      run: async () => ({ text: lines[Math.min(idx++, lines.length - 1)] }),
    }
  }
  connectSpeech(client, {}, 'whisper', '', undefined, {
    preview: true,
    animation: true,
    worker: variants,
    planAnimation: async (_env, text) => {
      seen.push(text)
      return planned
    },
  })
  client.phrase()
  client.phrase()
  await tick()
  client.stop()
  await closed

  assert.equal(seen.length, 2, 'every finalized sentence gets its own beat')
  const anims = client.animations()
  assert.equal(anims.length, 2)
  assert.equal(anims[0].animation.phase, 'birth')
  assert.equal(anims[1].animation.phase, 'evolve')
  assert.equal(anims[1].animation.beat, 2)
  assert.equal(anims[0].id, client.messages.filter((m) => m.final)[0].id)
  assert.equal(anims[1].id, client.messages.filter((m) => m.final)[1].id)
  assert.equal(client.messages.filter((m) => m.final).length, 2)
  assert.equal(client.messages.at(-1).end, true)
})

test('a long speaker pause emits a waiting frame and resumes the same thread', async () => {
  const client = new Socket()
  const closed = new Promise((resolve) => client.on('close', resolve))
  connectSpeech(client, {}, 'whisper', '', undefined, {
    preview: true,
    animation: true,
    waitAfterMs: 60,
    worker: localWorker('CPI同比上涨9.3%'),
    planAnimation: async () => planned,
  })
  client.phrase()
  await new Promise((resolve) => setTimeout(resolve, 240))
  client.stop()
  await closed

  const anims = client.animations()
  const waiting = anims.find((m) => m.animation.phase === 'waiting')
  assert.ok(waiting, 'pause should keep the stage alive with a waiting animation')
  assert.equal(waiting.animation.transition, 'breathe')
  assert.equal(waiting.animation.thread.beat, 1)
  assert.equal(client.messages.at(-1).end, true)
})

test('planner errors and null results degrade silently without affecting the transcript', async () => {
  for (const plan of [
    async () => { throw Error('model unavailable') },
    async () => null,
  ]) {
    const client = new Socket()
    const closed = new Promise((resolve) => client.on('close', resolve))
    connectSpeech(client, {}, 'whisper', '', undefined, {
      preview: true,
      animation: true,
      worker: localWorker('CPI同比上涨9.3%'),
      planAnimation: plan,
    })
    client.phrase()
    await tick()
    client.stop()
    await closed
    assert.equal(client.animations().length, 0)
    assert.ok(!client.messages.some((m) => m.error))
    assert.equal(client.messages.filter((m) => m.final).length, 1)
    assert.equal(client.messages.at(-1).end, true)
  }
})

test('cloud recognition path shares the same animation sidecar', async () => {
  const client = new Socket()
  const closed = new Promise((resolve) => client.on('close', resolve))
  connectSpeech(client, {}, 'gemini', '', undefined, {
    animation: true,
    recognize: async () => 'CPI同比上涨9.3%',
    planAnimation: async () => planned,
  })
  client.phrase()
  await tick()
  client.stop()
  await closed
  assert.equal(client.messages.filter((m) => m.final).length, 1)
  assert.equal(client.animations().length, 1)
  assert.equal(client.messages.at(-1).end, true)
})

test('natural question-and-answer speech emits one beat per final without a model key', async () => {
  const lines = [
    '当人工智能最能画画、写作，人类的创造力还独特吗？今天我们从一幅画聊起。',
    '看起来像是多了一位助手。他真的让你画得更快了吗？',
    '同样的构图可以是蓝光下的群山，也可以是清晨的湖面。',
    '最后我们做个总结：工具的进步不会取代人的判断。',
  ]
  let i = 0
  const client = new Socket()
  const closed = new Promise((resolve) => client.on('close', resolve))
  connectSpeech(client, {}, 'whisper', '', undefined, {
    preview: true,
    animation: true,
    worker: (hints, group, ready) => {
      ready()
      return { setContext() {}, stop() {}, run: async () => ({ text: lines[i++] || '' }) }
    },
  })
  client.emit('message', Buffer.from('animation:1'), false)
  for (let n = 0; n < lines.length; n++) {
    client.phrase()
    await tick()
  }
  client.stop()
  await closed

  const finals = client.messages.filter((m) => m.final)
  const anims = client.animations()
  assert.equal(finals.length, lines.length)
  assert.equal(anims.length, lines.length)
  assert.deepEqual(
    anims.map((m) => m.id),
    finals.map((m) => m.id),
  )
  assert.deepEqual(
    anims.map((m) => m.animation.beat),
    [1, 2, 3, 4],
  )
})
