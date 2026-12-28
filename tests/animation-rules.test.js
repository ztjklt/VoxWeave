import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { animationPlan, rulePlan, resolveAsset, diagramOf, diagrams } from '../server/animation.js'
import { catalogue } from '../src/inkArt.js'
import { animationCatalogue } from '../src/animationSynonyms.js'
import { createDirector } from '../server/animationDirector.js'
import { connectSpeech } from '../server/speech.js'
import { parseContextFrame } from '../server/asrContext.js'

const speech = Buffer.alloc(4800, 9)
const quiet = Buffer.alloc(4800)
const tick = () => new Promise((r) => setImmediate(r))

test('rulePlan produces verified scripts with zero model keys and zero cost', async () => {
  const trend = await rulePlan('CPI同比上涨9.3%')
  assert.equal(trend.rule, true)
  assert.equal(trend.animation.scene, 'trend')
  assert.equal(trend.animation.motion, 'rise')
  assert.equal(trend.animation.asset.type, 'trend')
  assert.deepEqual(trend.animation.asset.values, ['9.3%'])

  const flow = await rulePlan('首先采集需求，然后构建导图，最后核对证据')
  assert.equal(flow.animation.scene, 'flow')
  assert.equal(flow.animation.asset.type, 'flow')

  const frames = await rulePlan('这个方案大家都很赞同', {}, { theme: 'ink' })
  assert.equal(frames.animation.asset.kind, 'frames')
  assert.equal(frames.animation.asset.src.length, 3)

  const conditional = await rulePlan('如果存款利率上升，可能带来资金回流')
  assert.equal(conditional.animation.scene, 'concept')
  assert.equal(conditional.animation.motion, 'connect')
  assert.equal(conditional.animation.asset.type, 'concept')

  assert.equal(await rulePlan('这段内容保密，不要上屏'), null)
  assert.equal(await rulePlan('嗯'), null)
})

test('animationPlan keeps rules first without a key or when AI planning is disabled', async () => {
  let calls = 0
  const callModel = async () => {
    calls++
    return { scene: 'trend', motion: 'rise', subjects: ['CPI', '9.3%'], emphasis: '9.3%', duration: 2.6 }
  }
  const local = await animationPlan({}, 'CPI同比上涨9.3%', {}, { callModel })
  assert.equal(local.rule, true)
  assert.equal(calls, 0)

  const disabled = await animationPlan(
    { DEEPSEEK_API_KEY: 'mock', ZHIYU_ANIMATION_AI: '0' },
    'CPI同比上涨9.3%',
    {},
    { callModel },
  )
  assert.equal(disabled.rule, true)
  assert.equal(calls, 0)

  const model = await animationPlan(
    { DEEPSEEK_API_KEY: 'mock', ZHIYU_ANIMATION_AI: '1' },
    'CPI同比上涨9.3%',
    {},
    { ruleFirst: false, callModel },
  )
  assert.equal(model.rule, undefined)
  assert.equal(calls, 1)
})

test('animationPlan prefers AI with explicit consent and a configured key while keeping local whitelisted assets', async () => {
  let calls = 0
  const callModel = async () => {
    calls++
    return { scene: 'trend', motion: 'rise', subjects: ['CPI', '9.3%'], emphasis: '9.3%', duration: 2.6 }
  }
  const env = { GEMINI_API_KEY: 'mock', ZHIYU_ANIMATION_AI: '1' }
  const out = await animationPlan(env, 'CPI同比上涨9.3%', {}, { callModel })
  assert.equal(calls, 1)
  assert.equal(out.rule, undefined)
  assert.equal(out.animation.scene, 'trend')
  assert.equal(out.animation.asset.type, 'trend')
  assert.deepEqual(out.animation.asset.values, ['9.3%'])

  // Withheld sentences are stopped before any model request.
  assert.equal(await animationPlan(env, '这段内容保密，不要上屏', {}, { callModel }), null)
  assert.equal(calls, 1)
})

test('AI-first planning degrades to rules and literal fallback on rejected slots or timeout', async () => {
  const env = { DEEPSEEK_API_KEY: 'mock', ZHIYU_ANIMATION_AI: '1' }
  const rejected = await animationPlan(
    env,
    'CPI同比上涨9.3%',
    {},
    {
      callModel: async () => ({
        scene: 'trend',
        motion: 'rise',
        subjects: ['凭空捏造'],
        emphasis: '99%',
        duration: 2.6,
      }),
    },
  )
  assert.equal(rejected.rule, true)
  assert.equal(rejected.animation.scene, 'trend')

  const timedOut = await animationPlan(
    { OPENAI_API_KEY: 'mock', ZHIYU_ANIMATION_AI: '1' },
    '这次的展会筹备,包括场馆选择,以及入场路线。',
    {},
    {
      timeoutMs: 20,
      callModel: async () => new Promise((_, reject) => setTimeout(() => reject(Error('timeout')), 80)),
    },
  )
  assert.equal(timedOut.animation.scene, 'concept')
  assert.ok(timedOut.animation.subjects.every((s) => '这次的展会筹备,包括场馆选择,以及入场路线。'.includes(s)))
})

test('ordinary narrative, question, conditional and negative sentences all get a literal beat', async () => {
  const lines = [
    '这次的展会筹备,包括场馆选择,以及入场路线。',
    '看起来像是多了一位助手。他真的让你画得更快了吗？',
    '如果明天不下雨，我们就去',
    '工具的进步不会取代人的判断，真正决定作品的是想法与审美。',
  ]
  for (const line of lines) {
    const plain = await animationPlan({}, line, {}, { theme: 'ink' })
    assert.ok(plain?.animation, line)
    assert.equal(plain.animation.scene, 'concept')
    assert.equal(plain.animation.motion, 'connect')
    assert.ok(line.includes(plain.animation.subjects[0]))
    assert.ok(plain.animation.asset?.label || plain.animation.asset?.caption, line)
  }
  // Sentences without any spoken cue still get a literal fallback beat.
  const bare = await animationPlan({}, '这个那个', {}, { theme: 'ink' })
  assert.equal(bare.fallback, true)
  assert.equal(bare.animation.asset.label, '那个')

  assert.equal(await animationPlan({}, '这段内容保密，不要上屏'), null)
  assert.equal(await animationPlan({}, '这段涉及患者病历，请勿展示'), null)
  assert.equal(await animationPlan({}, '这段内容不配图'), null)
})

test('ink-redrawn meme pack is retired from the live animation path', async () => {
  const lines = ['今天真的摆烂了', '这一步比一步离谱']
  for (const line of lines) {
    for (const env of [{}, { DEEPSEEK_API_KEY: 'mock' }]) {
      const out = await animationPlan(env, line, {}, { theme: 'ink', callModel: async () => null })
      assert.ok(out?.animation, line)
      assert.equal(out.animation.asset.meme, undefined, line)
      assert.equal(out.animation.asset.kind === 'frames' && out.animation.asset.src.length === 3, false, line)
    }
  }
  const director = createDirector({ plan: async () => null, allowFallback: true })
  const directed = await director.next({}, '今天真的摆烂了')
  assert.equal(directed?.animation?.asset?.meme, undefined)

  const optIn = await resolveAsset(
    '今天真的摆烂了',
    { scene: 'concept', motion: 'connect', subjects: ['摆烂'], emphasis: '', duration: 2.2 },
    { theme: 'ink', meme: true },
  )
  assert.equal(optIn.meme, true)
})

test('context frame carries theme through parseContextFrame', () => {
  const parsed = parseContextFrame('context:' + JSON.stringify({ preset: 'finance', theme: 'ink' }))
  assert.equal(parsed.theme, 'ink')
  assert.equal(parseContextFrame('context:' + JSON.stringify({ theme: 'BAD;DROP' })).theme, '')
})

class Socket extends EventEmitter {
  readyState = 1
  messages = []
  send(m) {
    this.messages.push(JSON.parse(m))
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
}

test('speech socket enables or disables animation dynamically and aligns events with finals', async () => {
  const client = new Socket()
  const closed = new Promise((r) => client.on('close', r))
  connectSpeech(client, {}, 'whisper', '', undefined, {
    preview: true,
    worker: (h, g, ready) => {
      ready()
      return {
        setContext() {},
        stop() {},
        run: async () => ({ text: 'CPI同比上涨9.3%' }),
      }
    },
  })
  client.emit('message', Buffer.from('context:' + JSON.stringify({ theme: 'studio' })), false)
  client.emit('message', Buffer.from('animation:1'), false)
  client.phrase()
  await tick()
  await tick()
  client.emit('message', Buffer.from('animation:0'), false)
  client.phrase()
  await tick()
  client.stop()
  await closed

  const finals = client.messages.filter((m) => m.final)
  const anims = client.messages.filter((m) => m.animation)
  assert.equal(finals.length, 2)
  assert.equal(anims.length, 1)
  assert.equal(anims[0].id, finals[0].id)
  assert.equal(anims[0].at, finals[0].at)
  assert.equal(anims[0].text, finals[0].final)
  assert.equal(anims[0].animation.asset.type, 'trend')
  assert.ok(!client.messages.some((m) => m.error))
  assert.equal(client.messages.at(-1).end, true)
})

test('animation-only synonyms widen spoken matching without altering the shared ink catalogue', async () => {
  assert.equal(animationCatalogue.length, catalogue.length)
  for (let i = 0; i < catalogue.length; i++) {
    assert.equal(animationCatalogue[i].id, catalogue[i].id)
    assert.ok(animationCatalogue[i].tags.length >= catalogue[i].tags.length)
    assert.deepEqual(animationCatalogue[i].tags.slice(0, catalogue[i].tags.length), catalogue[i].tags)
  }
  const coffee = await animationPlan({}, '早上喝了一杯拿铁提神', {}, { theme: 'ink' })
  assert.equal(coffee.animation.asset.src, '/art/ink-coffee.webp')
  const confused = await animationPlan({}, '有点一头雾水', {}, { theme: 'ink' })
  assert.equal(confused.animation.asset.kind, 'frames')
  assert.match(confused.animation.asset.src[0], /^\/art\/ink-confused0\.webp$/)
  // Explicit privacy/opt-out still blocks all artwork.
  assert.equal(await animationPlan({}, '这段内容保密，不要上屏', {}, { theme: 'ink' }), null)
})

test('programmatic concept diagrams follow literal cues and never invent labels', async () => {
  const samples = [
    ['这个方案包含三个模块', 'tree'],
    ['我们按阶段复盘形成闭环', 'cycle'],
    ['经过层层筛选与过滤', 'funnel'],
    ['先打好底层基础再往上走', 'pyramid'],
    ['用二维矩阵划分四象限', 'matrix'],
    ['按时间轴梳理发展历程', 'timeline'],
    ['由此导致结果发生变化', 'causal'],
    ['两者的交集与共同点', 'venn'],
    ['我们讨论一个新方案', 'concept'],
  ]
  for (const [line, expected] of samples) assert.equal(diagramOf(line), expected, line)
  assert.equal(diagrams.length, 8)
  const out = await animationPlan({}, '这个方案包含三个模块', {}, { theme: 'ink' })
  assert.equal(out.animation.asset.kind, 'chart')
  assert.equal(out.animation.asset.type, 'concept')
  assert.equal(out.animation.asset.diagram, 'tree')
  for (const subject of out.animation.subjects) assert.ok('这个方案包含三个模块'.includes(subject))
})

test('configured keys alone, rule-only and explicit opt-out never send speech on a rule miss', async () => {
  for (const flag of [undefined, '0', 'false', '1']) {
    let calls = 0
    const env = { OPENAI_API_KEY: 'mock', ZHIYU_ANIMATION_AI: flag }
    const result = await animationPlan(env, '这个那个', {}, {
      ruleFirst: true, ruleOnly: flag === '1', callModel: async () => { calls++ },
    })
    assert.equal(calls, 0, String(flag))
    if (flag !== '1') assert.equal(result.fallback, true)
  }
})

test('animation avoids withheld numeric speech and never shares the local recognition prompt', async () => {
  const env = { DEEPSEEK_API_KEY: 'mock', ZHIYU_ANIMATION_AI: '1' }
  const calls = []
  const callModel = async (_, __, body) => { calls.push(body.data) }
  for (const line of ['私下说，成本上涨 10%', '患者病历，成本上涨 10%', '不上传，利润 42%']) {
    assert.equal(await animationPlan(env, line, {}, { callModel }), null)
  }
  assert.equal(calls.length, 0)
  await animationPlan(env, '成本上涨10%', { prompt: '用户识别专名', recent: [
    { text: '公开句' }, { text: '患者病历' }, { text: '密钥不要上传' }
  ] }, { callModel })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].context, '公开句')
})
