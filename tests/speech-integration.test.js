import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { setImmediate } from 'node:timers/promises'
import { connectSpeech } from '../server/speech.js'
import { buildAsrContext, parseContextFrame } from '../server/asrContext.js'
import { jsonResponse } from '../server/providers.js'
import { mockCredential } from './fixtures/privacy.js'

const providerMarker = mockCredential()

class Phone extends EventEmitter {
  readyState = 1
  data = []
  send(value) {
    this.data.push(JSON.parse(value))
  }
  close() {
    this.readyState = 3
    this.emit('close')
  }
  packet(command) {
    this.emit('message', Buffer.from(command), false)
  }
  say(voice = 6, silence = 8) {
    for (let i = 0; i < voice + silence; i++)
      this.emit('message', Buffer.alloc(4800, i < voice ? 7 : 0), true)
  }
  async stop() {
    const closed = once(this, 'close')
    this.packet('stop')
    await closed
    assert.equal(this.data.at(-1).end, true)
  }
}
function wire(lines, options = {}, env = {}, provider = 'whisper') {
  const socket = new Phone()
  connectSpeech(socket, env, provider, '', undefined, {
    preview: true,
    animation: true,
    waitAfterMs: 0,
    worker(_hints, _group, ready) {
      ready()
      return {
        stop() {},
        run: async (_pcm, mode) => (mode === 'final' ? lines.shift() : { text: '' }),
      }
    },
    ...options,
  })
  return socket
}
const planned = {
  animation: { scene: 'concept', motion: 'emerge', subjects: ['展览'], duration: 2 },
}

test('未归属数值改口和前句保密指令不进入同音复核、解锁或动画，普通换语言仍可用', async () => {
  for (const lines of [
    ['定金改成81元。'], ['据说定金改成81元。'], ['请更正一下。', '定金81元。'],
    ['把定金换成81元。'], ['定金改为81元，先别改。'], ['这条数据先别给大家看。'],
    ['公告改成双语，协助81名来宾核对定金。'],
  ]) {
    const calls = []
    const client = wire(lines.map(text => ({ text })), {
      unlockPlanner: async () => calls.push('unlock'),
      disambiguate: async (_env, text) => { calls.push(text); return null },
      planAnimation: async (_env, text) => { calls.push(text); return planned },
    }, { ZHIYU_ASR_AI: '1', ZHIYU_ANIMATION_AI: '1' })
    for (const line of lines) {
      client.say()
      await setImmediate()
    }
    await client.stop()
    assert.deepEqual(client.data.filter(m => m.final).map(m => m.final), lines)
    if (lines[0].startsWith('公告')) assert.ok(calls.includes(lines[0]))
    else assert.deepEqual(calls, [])
  }
})

test('资料预检即使收到开启动画消息也不解锁云模型、不整理、不生成动画', async () => {
  const calls = []
  const client = wire(
    [{ text: '合同里的定金不能改。' }],
    {
      rehearsal: true,
      unlockPlanner: async () => calls.push('unlock'),
      planAnimation: async () => { calls.push('plan'); return planned },
      disambiguate: async () => { calls.push('correct') },
    },
    { ZHIYU_ANIMATION: '1', ZHIYU_ANIMATION_AI: '1', ZHIYU_ASR_AI: '1' },
  )
  client.packet('animation:1')
  client.say()
  await client.stop()
  assert.deepEqual(calls, [])
  assert.equal(client.data.find((r) => r.final)?.final, '合同里的定金不能改。')
  assert.ok(!client.data.some((r) => r.animation))
})

test('公开上下文排除私有提纲、未确认要点、撤回以及带发布限制的语句', () => {
  const data = {
    recent: [{ text: '保密，内部事项' }, { text: '私人事项', review: true }, { text: '今日公开会议' }],
    outline: [
      { label: '内部讨论', private: true, points: ['保密报告'] },
      { label: '撤回发言', withdrawn: true },
      { label: '公开日程', points: [{ text: '未定要点', speakerReview: 'change' }, '不要上传', '明日开会'] },
    ],
  }
  const parsed = parseContextFrame('context:' + JSON.stringify(data))
  assert.deepEqual(parsed.recent, [{ text: '今日公开会议' }])
  assert.deepEqual(parsed.outline, [{ label: '公开日程', points: ['明日开会'] }])
  assert.equal(buildAsrContext(data).prompt, buildAsrContext(parsed).prompt)
})

test('只配置了密钥时，动画和同音消歧均不读取或转发云端服务密钥', async () => {
  const received = []
  let unlocks = 0
  const client = wire(
    [{ text: '展览的定金问题。' }],
    {
      unlockPlanner: async () => {
        unlocks++
      },
      disambiguate: async (env) => {
        received.push(env)
        return null
      },
      planAnimation: async (env) => {
        received.push(env)
        return planned
      },
    },
    { DEEPSEEK_API_KEY: providerMarker },
  )
  client.say()
  await client.stop()
  assert.equal(received.length, 2)
  assert.equal(unlocks, 0)
  for (const env of received) assert.equal(env.DEEPSEEK_API_KEY, undefined)
  assert.equal(client.data.filter((m) => m.animation).length, 1)
})

test('明确开启云动效时，三秒内第二句仍调度本地动画且不重复解锁', async () => {
  const received = []
  let unlocks = 0
  const client = wire(
    [{ text: '这里是展览入口。' }, { text: '第一站看壁画。' }],
    {
      unlockPlanner: async () => {
        unlocks++
      },
      planAnimation: async (env) => {
        received.push(env)
        return planned
      },
    },
    { ZHIYU_ANIMATION_AI: '1', DEEPSEEK_API_KEY: providerMarker },
  )
  client.say()
  client.say()
  await client.stop()
  assert.equal(unlocks, 1)
  assert.equal(received.length, 2)
  assert.equal(received[0].DEEPSEEK_API_KEY, providerMarker)
  assert.equal(received[0].retryDraft, false)
  assert.equal(received[1].DEEPSEEK_API_KEY, undefined)
  assert.equal(client.data.filter((m) => m.animation).length, 2)
  assert.equal(JSON.stringify(client.data).includes(providerMarker), false)
})

test('讲者关闭后又重启动画，先前的在途结果不能抢回焦点', async () => {
  let release
  const client = wire([{ text: '展览先到入口。' }, { text: '下一站看壁画。' }], {
    planAnimation: async (_env, text) => {
      if (text.includes('入口'))
        await new Promise((resolve) => {
          release = resolve
        })
      return planned
    },
  })
  client.say()
  await setImmediate()
  client.packet('animation:0')
  client.packet('animation:1')
  client.say()
  release()
  await client.stop()
  const beats = client.data.filter((m) => m.animation)
  assert.equal(beats.length, 1)
  assert.equal(beats[0].text, '下一站看壁画。')
  assert.equal(beats[0].animation.phase, 'birth')
  assert.equal(client.data.filter((m) => m.final).length, 2)
})

test('后来的干净定稿不能绕过较慢的同音选择，停录等到所有原文按序到达', async () => {
  let release
  const client = wire([{ text: '展览先交定金。' }, { text: '下一站是壁画。' }], {
    animation: false,
    disambiguate: () =>
      new Promise((resolve) => {
        release = resolve
      }),
  })
  client.say()
  client.say()
  await setImmediate()
  const closed = client.stop()
  assert.equal(client.data.filter((m) => m.final).length, 0)
  release(null)
  await closed
  assert.deepEqual(
    client.data.filter((m) => m.final).map((m) => m.final),
    ['展览先交定金。', '下一站是壁画。'],
  )
})

test('禁记、复听分歧和未核对发言人均不得触发额外模型调用或动画', async () => {
  let unlocks = 0
  const client = wire(
    [
      { text: '不要记录这笔定金。' },
      { text: '讨论定金。', gapReview: '别记录这次的定金。' },
      { text: '定金的金额呢？', speakerReview: 'uncertain' },
    ],
    {
      unlockPlanner: async () => {
        unlocks++
      },
      planAnimation: async () => planned,
      disambiguate: async () => null,
    },
    { ZHIYU_ANIMATION_AI: '1', ZHIYU_ASR_AI: '1' },
    'whisper-speakers',
  )
  client.say()
  client.say()
  client.say()
  await client.stop()
  assert.equal(unlocks, 0)
  assert.ok(!client.data.some((m) => m.animation || m.review))
  assert.deepEqual(
    client.data.filter((m) => 'final' in m).map((m) => m.final),
    ['', '', '定金的金额呢？'],
  )
})

test('云端逐字草稿跨包出现隐私提示，定稿改写后仍受限且不会触发动画', async () => {
  let remote
  class Mock extends Phone {
    constructor() {
      super()
      remote = this
    }
    event(item) {
      this.emit('message', JSON.stringify(item))
    }
  }
  const client = new Phone()
  let plannedCount = 0
  connectSpeech(client, {}, 'openai', '', Mock, {
    animation: true,
    planAnimation: async () => {
      plannedCount++
      return planned
    },
  })
  remote.emit('open')
  remote.event({ type: 'session.updated' })
  client.say(2, 6)
  const item_id = 'r1'
  remote.event({ type: 'input_audio_buffer.committed', item_id })
  const type = 'conversation.item.input_audio_transcription.'
  for (const delta of ['请不要', '上屏，', '这是项目预算'])
    remote.event({ type: type + 'delta', item_id, delta })
  remote.event({ type: type + 'completed', item_id, transcript: '这是项目预算。' })
  await client.stop()
  assert.equal(client.data.find((m) => m.final).private, true)
  assert.equal(plannedCount, 0)
})

test('服务商明确要求长时间冷却时保留完整间隔，不提前重试', async (t) => {
  let requests = 0
  t.mock.method(globalThis, 'fetch', async () => {
    requests++
    return Response.json({}, { status: 429, headers: { 'retry-after': '90' } })
  })
  await assert.rejects(
    jsonResponse({ DEEPSEEK_API_KEY: 'test' }, 'deepseek', { model: 'deepseek-flash', prompt: '', data: {} }),
    (error) => error.rateLimited && error.retryAfterMs === 90000,
  )
  assert.equal(requests, 1)
})

test('关闭预览的文件导入也逐句生成唯一 ID，延迟到达的动画与原句准确对应', async () => {
  for (const provider of ['whisper', 'whisper-speakers', 'gemini']) {
    const lines = ['展览从这里开始。', '沿着小路走到壁画。', '接下来是陶器。']
    const client = wire(
      lines.map((text) => ({ text })),
      {
        preview: false,
        recognize: async () => lines.shift(),
        planAnimation: async () => {
          await setImmediate()
          return planned
        },
      },
      {},
      provider,
    )
    for (let i = 0; i < 3; i++) client.say(6, 15)
    await client.stop()
    const finals = client.data.filter((m) => m.final)
    const beats = client.data.filter((m) => m.animation)
    assert.equal(finals.length, 3)
    assert.ok(finals.every((m) => m.id))
    assert.equal(new Set(finals.map((m) => m.id)).size, finals.length)
    assert.deepEqual(
      beats.map((m) => [m.id, m.text]),
      finals.map((m) => [m.id, m.final]),
    )
  }
})

test('撤回上一句立即清除在途编排，后续动画从新主题开始', async () => {
  let release
  const client = wire([{ text: '展览先到入口。' }, { text: '撤回上一句。' }, { text: '下一站看壁画。' }], {
    planAnimation: async (_env, text) => {
      if (text.includes('入口'))
        await new Promise((resolve) => {
          release = resolve
        })
      return planned
    },
  })
  client.say()
  await setImmediate()
  client.say()
  client.say()
  await setImmediate()
  release()
  await client.stop()
  const beats = client.data.filter((m) => m.animation)
  assert.deepEqual(
    beats.map((b) => b.text),
    ['下一站看壁画。'],
  )
  assert.equal(beats[0].animation.phase, 'birth')
  assert.equal(client.data.filter((m) => m.final).length, 3)
})

test('短答保留有周期的两个语音帧，稳态噪声、瞬时脉冲和短促杂音不进入听写', async () => {
  const client = wire([{ text: '好。' }], { animation: false })
  const emit = (frame) => client.emit('message', frame, true)
  const gap = () => client.say(0, 10)
  gap()
  const impulse = Buffer.alloc(4800)
  impulse.writeInt16LE(30000, 150)
  for (const buffer of [impulse, Buffer.alloc(4800, 10)]) {
    emit(buffer)
    emit(buffer)
    gap()
  }
  let seed = 349
  const noise = () => {
    const buf = Buffer.alloc(4800)
    for (let i = 0; i < 4800; i += 2) {
      seed = (seed * 16807) % 2147483647
      buf.writeInt16LE((seed % 4000) - 2000, i)
    }
    return buf
  }
  emit(noise())
  emit(noise())
  gap()
  for (const hz of [190, 210]) {
    const syllable = Buffer.alloc(4800)
    for (let i = 0; i < 2400; i++) {
      const phase = (2 * Math.PI * hz * i) / 24000
      syllable.writeInt16LE(Math.round(2100 * Math.sin(phase) + 630 * Math.sin(2 * phase)), i * 2)
    }
    emit(syllable)
  }
  gap()
  await client.stop()
  const rows = client.data.filter((row) => row.final)
  assert.equal(rows.length, 1)
  assert.equal(rows[0].final, '好。')
  assert.equal(rows[0].at, 4.6)
  assert.equal(rows[0].ack, 48)
})

test('普通文件在 400 ms 换人停顿断句，短间隔不断，无停顿保留完整 23 秒窗口', async () => {
  const calls = []
  const client = wire([], {
    preview: false,
    animation: false,
    worker(_hints, _group, ready) {
      ready()
      return {
        stop() {},
        async run(pcm) {
          calls.push(pcm.length / 4800)
          return { text: '发言' + calls.length }
        },
      }
    },
  })
  client.say(10, 3)
  client.say(7, 4)
  client.say(230, 0)
  client.say(10, 4)
  await client.stop()
  assert.deepEqual(calls, [20, 233, 10])
  const finals = client.data.filter((m) => m.final)
  assert.deepEqual(
    finals.map((m) => m.at),
    [0, 2.4, 25.4],
  )
  assert.ok(finals.every((m) => !m.speaker && !m.speakerReview))
})

test('本机识别只接收动态术语，语义复核仍能使用对应的公开上下文', async () => {
  const context = {
    hints: '澄澈=成彻',
    recent: [{ text: '现在由文星实验室介绍观测方案。' }, { text: '私下说，这段不公开。' }],
  }
  let decoded, semantic
  const client = wire([], {
    animation: false,
    worker(_hints, _group, ready) {
      ready()
      return {
        stop() {},
        async run(_pcm, mode, _previous, _hint, _evidence, snapshot) {
          if (mode !== 'final') return { text: '' }
          decoded = snapshot
          return { text: '这是双方的权利。' }
        },
      }
    },
    disambiguate: async (_env, _text, snapshot) => {
      semantic = snapshot
      return null
    },
  })
  client.packet('context:' + JSON.stringify(context))
  client.say()
  await client.stop()
  assert.match(decoded.prompt, /澄澈/)
  assert.equal(decoded.correct('成彻'), '澄澈')
  assert.match(decoded.prompt, /文星实验室/)
  assert.doesNotMatch(decoded.prompt, /成彻|介绍观测方案|私下说/)
  assert.deepEqual(semantic.recent, [context.recent[0]])
})
