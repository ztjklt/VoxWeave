import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createDirector,
  chooseTransition,
  contextCardOf,
  extractCue,
  extractComparison,
  extractImagery,
  emphasisOf,
  gestureOf,
  mergeCast,
  modeOf,
  pointerFocus,
  shouldWait,
  WAIT_AFTER_MS,
} from '../server/animationDirector.js'
import { routeOf, rulePlan } from '../server/animation.js'

const chart = {
  animation: {
    scene: 'trend',
    motion: 'rise',
    subjects: ['CPI', '9.3%'],
    emphasis: '9.3%',
    duration: 2.6,
    asset: { kind: 'chart', type: 'trend', label: '9.3%', values: ['9.3%'], motion: 'rise' },
  },
}
const story = (caption) => ({
  animation: {
    scene: 'concept',
    motion: 'connect',
    subjects: ['赞同'],
    emphasis: '赞同',
    duration: 2.2,
    asset: { kind: 'frames', src: ['/art/ink-agree0.webp'], caption },
  },
})

test('extractImagery keeps only literal tokens from the finalized sentence', () => {
  const imagery = extractImagery('CPI同比上涨9.3%，营收增长12.8%', chart.animation)
  assert.ok(imagery.some((i) => i.label === '9.3%' && i.kind === 'value'))
  assert.ok(imagery.some((i) => i.label === '12.8%' && i.kind === 'value'))
  assert.ok(imagery.some((i) => i.label === 'CPI' && i.kind === 'entity'))
  for (const item of imagery) assert.ok('CPI同比上涨9.3%，营收增长12.8%'.includes(item.label))
  assert.equal(extractImagery('这个方案大家都很赞同', story('赞同').animation).length > 0, true)
})

test('director creates the stage on sentence one and evolves it on every later sentence', async () => {
  const texts = ['CPI同比上涨9.3%', '本季度营收增长12.8%', 'A公司增长12.8%，B公司增长4.2%']
  const director = createDirector({
    plan: async (_env, text) =>
      text === texts[2]
        ? {
            animation: {
              ...chart.animation,
              scene: 'comparison',
              motion: 'balance',
              asset: { kind: 'chart', type: 'comparison', label: '12.8%', values: ['12.8%', '4.2%'] },
            },
          }
        : chart,
  })
  const beats = []
  for (const text of texts) beats.push(await director.next({}, text))

  assert.equal(beats[0].animation.phase, 'birth')
  assert.equal(beats[0].animation.beat, 1)
  assert.equal(beats[0].animation.transition, 'emerge')
  assert.equal(beats[0].animation.thread.stage, 'chart')
  assert.equal(beats[0].animation.thread.motif, 'CPI')

  assert.equal(beats[1].animation.phase, 'evolve')
  assert.equal(beats[1].animation.beat, 2)
  assert.equal(beats[1].animation.thread.stage, 'chart')
  assert.equal(beats[1].animation.thread.motif, 'CPI', 'later beats keep the opening motif')
  assert.equal(beats[1].animation.transition, 'morph')
  assert.ok(beats[1].animation.thread.cast.some((i) => i.label === 'CPI'))
  assert.ok(beats[1].animation.thread.cast.some((i) => i.label === '12.8%'))
  assert.equal(beats[1].animation.thread.history.length, 2)
  assert.equal(beats[1].animation.thread.history[0].emphasis, '9.3%')
  assert.equal(beats[2].animation.transition, 'split')
})

test('context carries prior values forward and chooses smooth transitions', async () => {
  const director = createDirector({
    plan: async (_env, text) => (text.includes('赞同') ? story('赞同') : chart),
  })
  const first = await director.next({}, 'CPI同比上涨9.3%')
  const second = await director.next({}, '这个方案大家都很赞同')
  assert.equal(second.animation.phase, 'evolve')
  assert.equal(second.animation.thread.stage, 'chart', 'stage stays anchored to the opening scene')
  assert.equal(second.animation.transition, 'data-to-reaction')
  assert.ok(second.animation.thread.cast.some((i) => i.label === '9.3%'))
  assert.ok(second.animation.thread.cast.some((i) => i.label === '赞同'))
  assert.equal(second.animation.thread.history[0].values[0], '9.3%')

  assert.equal(chooseTransition({ scene: 'trend' }, { scene: 'trend' }, ['9.3%']), 'morph')
  assert.equal(chooseTransition({ scene: 'trend' }, { scene: 'trend' }, []), 'settle')
  assert.equal(chooseTransition({ scene: 'trend' }, { scene: 'flow' }, []), 'pan')
  assert.equal(chooseTransition({ scene: 'concept' }, { scene: 'comparison' }, []), 'split')
})

test('waiting frames hold the thread, fire once per pause and reset on the next beat', async () => {
  const director = createDirector({ plan: async () => chart })
  assert.equal(director.waiting(), null, 'no waiting frame before the first beat')
  await director.next({}, 'CPI同比上涨9.3%')
  assert.ok(WAIT_AFTER_MS >= 4000, 'each beat lingers before the idle playlist takes over')
  assert.equal(shouldWait(10000, 10000 - WAIT_AFTER_MS, false), true)
  assert.equal(shouldWait(10000, 10000 - WAIT_AFTER_MS + 1, false), false)
  assert.equal(shouldWait(10000, 10000 - WAIT_AFTER_MS, true), false)
  const wait = director.waiting()
  assert.equal(wait.animation.phase, 'waiting')
  assert.equal(wait.animation.transition, 'breathe')
  assert.equal(wait.animation.thread.beat, 1)
  assert.equal(director.waiting(), null, 'only one waiting frame per pause')
  const next = await director.next({}, '营收增长12.8%')
  assert.equal(next.animation.phase, 'evolve')
  assert.equal(director.waitingSent, false)
})

test('cast merges recurring imagery without duplicating labels and stays bounded', () => {
  const first = mergeCast([], extractImagery('CPI同比上涨9.3%'), 1)
  const second = mergeCast(first, extractImagery('CPI同比上涨12.8%'), 2)
  assert.equal(second.filter((i) => i.label === 'CPI').length, 1)
  assert.equal(second.find((i) => i.label === 'CPI').lastBeat, 2)
  assert.ok(second.some((i) => i.label === '12.8%'))
  for (let beat = 3; beat <= 12; beat++)
    first.push({ label: 'x' + beat, kind: 'entity', firstBeat: beat, lastBeat: beat })
  const bounded = mergeCast(first, [], 12)
  assert.ok(bounded.length <= 8)
})

test('action words are lifted verbatim and downgraded under negation or condition', () => {
  assert.deepEqual(extractCue('CPI同比上涨9.3%。'), { verb: '上涨', kind: 'rise' })
  assert.deepEqual(extractCue('本季度营收增长12.8%，达到历史新高。'), { verb: '历史新高', kind: 'record' })
  assert.deepEqual(extractCue('如果存款利率上升，可能带来资金回流。'), { verb: '资金回流', kind: 'flow' })
  assert.deepEqual(extractCue('这个方案大家都很赞同，我觉得非常棒。'), { verb: '赞同', kind: 'approve' })
  const soft = extractCue('CPI 不上涨')
  assert.equal(soft.verb, '上涨')
  assert.equal(soft.kind, 'connect', 'a negated trend must not animate as a confident rise')
  assert.equal(extractCue('我们讨论了方案'), null)
})

test('two-sided comparisons extract literal subjects and values', () => {
  const pair = extractComparison('A公司增长12.8%,B公司增长4.2%。')
  assert.deepEqual(pair, {
    left: { label: 'A公司', value: '12.8%' },
    right: { label: 'B公司', value: '4.2%' },
  })
  assert.equal(extractComparison('CPI同比上涨9.3%'), null)
})

test('data to character reaction gets a zoom-blur transition and a gesture', async () => {
  const director = createDirector({
    plan: async (_env, text) =>
      text.includes('赞同')
        ? {
            animation: {
              scene: 'concept',
              motion: 'connect',
              subjects: ['赞同'],
              emphasis: '赞同',
              duration: 2.2,
              asset: {
                kind: 'frames',
                src: ['/art/ink-agree0.webp', '/art/ink-agree1.webp', '/art/ink-agree2.webp'],
                caption: '赞同',
              },
            },
          }
        : chart,
  })
  const first = await director.next({}, 'CPI同比上涨9.3%')
  const second = await director.next({}, '这个方案大家都很赞同，我觉得非常棒。')
  assert.equal(first.animation.mode, 'data')
  assert.equal(second.animation.mode, 'reaction')
  assert.equal(second.animation.transition, 'data-to-reaction')
  assert.equal(second.animation.gesture, 'thumbs-up')
  assert.equal(chooseTransition({ scene: 'trend', mode: 'data' }, { scene: 'concept' }, [], 'reaction'), 'data-to-reaction')
  assert.equal(chooseTransition({ scene: 'concept', mode: 'reaction' }, chart.animation, [], 'data'), 'reaction-to-data')
  assert.equal(gestureOf('大家都很赞同', extractCue('大家都很赞同')), 'nod')
  assert.equal(modeOf(chart.animation, extractCue('CPI同比上涨9.3%')), 'data')
})

test('line-art cast replaces retired ink characters and fills blank corners on data beats', async () => {
  const director = createDirector({ plan: async () => chart })
  const first = await director.next({}, 'CPI同比上涨9.3%')
  assert.equal(first.animation.mode, 'data')
  assert.equal(first.animation.asset.kind, 'chart')
  assert.equal(first.animation.companion.id, 'explain')
  assert.equal(first.animation.companion.pointer, 'blackboard')
  assert.equal(first.animation.lineart, null)

  const second = await director.next({}, '这个方案大家都很赞同，我觉得非常棒。')
  assert.equal(second.animation.mode, 'reaction')
  assert.equal(second.animation.transition, 'data-to-reaction')
  assert.equal(second.animation.lineart.id, 'nod')
  assert.equal(second.animation.asset.src, '/art/lineart/nod.gif')
  assert.equal(second.animation.companion, undefined)

  const third = await director.next({}, 'A公司增长12.8%')
  assert.equal(third.animation.mode, 'data')
  assert.equal(third.animation.companion, undefined, 'Soyjak pointer replaces the corner companion')
  assert.equal(third.animation.pointer.id, 'soyjak-pointer')

  const fourth = await director.next({}, '解释一下这个流程')
  assert.equal(fourth.animation.lineart.id, 'explain')
  assert.equal(fourth.animation.lineart.pointer, 'blackboard')
})

test('waiting and silent standby hand the browser a four-clip idle playlist', async () => {
  const director = createDirector({ plan: async () => chart })
  const standby = director.standby()
  assert.equal(standby.animation.phase, 'waiting')
  assert.equal(standby.animation.beat, 0)
  assert.deepEqual(
    standby.animation.idlePlaylist.map((i) => i.id),
    ['morshu', 'skeleton-shield', 'skeleton-dance', 'debate'],
  )
  assert.equal(director.standby(), null, 'standby fires once per silent stretch')

  await director.next({}, 'CPI同比上涨9.3%')
  assert.equal(director.standby(), null, 'standby stops once the first beat arrives')
  const idle1 = director.waiting()
  assert.equal(idle1.animation.idle.id, 'skeleton-shield')
  assert.equal(idle1.animation.idlePlaylist.length, 4)
  await director.next({}, '营收增长12.8%')
  const idle2 = director.waiting()
  assert.equal(idle2.animation.idle.id, 'skeleton-dance')
  await director.next({}, 'A公司增长12.8%，B公司增长4.2%')
  const idle3 = director.waiting()
  assert.equal(idle3.animation.idle.id, 'debate')
})

test('Soyjak pointer highlights literal key words on data beats, not reactions or blackboard beats', async () => {
  assert.deepEqual(pointerFocus('CPI同比上涨9.3%', chart.animation, { verb: '上涨', kind: 'rise' }), {
    verb: '上涨',
    value: '9.3%',
  })
  assert.equal(pointerFocus('CPI同比上涨9.3%', { emphasis: '编造的数字' }, null), null)

  const director = createDirector({
    plan: async (_env, text) =>
      text.includes('12.8%')
        ? { animation: { ...chart.animation, emphasis: '12.8%' } }
        : chart,
  })
  const first = await director.next({}, 'CPI同比上涨9.3%')
  assert.equal(first.animation.pointer, undefined, 'beat 1 keeps the explainer blackboard arrow')
  const second = await director.next({}, '这个方案大家都很赞同，我觉得非常棒。')
  assert.equal(second.animation.pointer, undefined, 'character reactions do not get a foreground pointer')
  const third = await director.next({}, 'A公司增长12.8%')
  assert.equal(third.animation.pointer.id, 'soyjak-pointer')
  assert.deepEqual(third.animation.pointer.focus, { verb: '增长', value: '12.8%' })
})

test('importance tiers limit Soyjak and bring in the rest of the cast', async () => {
  assert.equal(emphasisOf('天哪，太震惊了'), 'peak')
  assert.equal(emphasisOf('A公司增长12.8%'), 'highlight')
  assert.equal(emphasisOf('我们讨论了方案'), 'normal')
  assert.equal(emphasisOf('如果CPI上涨9.3%，可能带来资金回流'), 'normal')

  const director = createDirector({ plan: async () => chart })
  const lines = [
    'CPI同比上涨9.3%',
    'A公司增长12.8%',
    '营收增长4.5%',
    '利润率上升2.1%',
    '天哪，市场彻底震惊了',
    '这真令人大吃一惊',
    '这个观点我很不同意',
  ]
  const beats = []
  for (const text of lines) beats.push((await director.next({}, text)).animation)
  assert.equal(beats[0].companion.id, 'explain', 'beat 1 keeps the blackboard arrow')
  assert.equal(beats[0].pointer, undefined)
  assert.equal(beats[1].pointer.id, 'soyjak-pointer', 'highlight beat earns the pointer')
  assert.equal(beats[2].pointer, undefined, 'Soyjak is throttled on consecutive beats')
  assert.equal(beats[2].companion.id, 'brow')
  assert.equal(beats[3].pointer, undefined)
  assert.equal(beats[3].companion.id, 'question')
  assert.equal(beats[4].emphasis, 'peak')
  assert.equal(beats[4].lineart.id, 'oh-my-gosh-hand', 'strongest Tier-1 art takes the first shock')
  assert.equal(beats[5].lineart.id, 'oh-my-gosh', 'the line-art loop takes the next shock')
  assert.equal(beats[6].lineart.id, 'debate', 'literal reaction still gets its own clip')
  assert.equal(beats.filter((b) => b.pointer).length, 1, 'Soyjak is not stamped on every beat')
})

test('director never bypasses the safety guardrails on private or denied sentences', async () => {
  const director = createDirector({
    plan: async (_env, text, ctx, opts) => rulePlan(text, ctx, opts),
  })
  const blocked = await director.next({}, '保密，CPI同比上涨9.3%，不要上屏')
  assert.equal(blocked, null)
  assert.equal(director.beat, 0)
  const denied = await director.next({}, '撤回上一句')
  assert.equal(denied, null)
  const ok = await director.next({}, 'CPI同比上涨9.3%')
  assert.equal(ok.animation.phase, 'birth')
})

test('comparisons use the themed duel backdrop with literal names, random advantages and verdict victory', async () => {
  const plan = async () => chart
  const director = createDirector({ plan, rng: () => 0.1 })
  const first = await director.next({}, '今天主要介绍方案A，并和方案B做对比')
  assert.equal(first.animation.duel.primary, '方案A')
  assert.deepEqual(first.animation.duel.others, ['方案B'])
  assert.equal(first.animation.duel.kind, 'standoff')
  assert.equal(first.animation.duel.backdrop.id, 'standoff')
  assert.equal(first.animation.transition, 'emerge')
  assert.equal(first.animation.companion, undefined)
  assert.equal(first.animation.pointer, undefined)

  const adv = await director.next({}, '方案A的优点是成本低')
  assert.equal(adv.animation.duel.kind, 'advantage')
  assert.equal(adv.animation.duel.side, 'primary')
  assert.equal(adv.animation.duel.note, '成本低')
  assert.ok(['primary-advantage-1', 'primary-advantage-2', 'primary-advantage-3'].includes(adv.animation.duel.backdrop.id))
  assert.equal(adv.animation.transition, 'morph')

  const flaw = await director.next({}, '方案B的缺点是维护贵')
  assert.equal(flaw.animation.duel.kind, 'flaw')
  assert.equal(flaw.animation.duel.side, 'other')
  assert.equal(flaw.animation.duel.note, '维护贵')
  assert.equal(flaw.animation.duel.backdrop.id, 'other-flaw')

  const verdict = await director.next({}, '综合来看方案A更好')
  assert.equal(verdict.animation.duel.kind, 'victory')
  assert.equal(verdict.animation.duel.winner, 'primary')
  assert.equal(verdict.animation.duel.backdrop.id, 'primary-victory')
  assert.equal(verdict.animation.duel.note, '综合来看方案A更好')
  const compared = await director.next({}, '方案A比方案B更好')
  assert.equal(compared.animation.duel.winner, 'primary', '"A比B更好" credits A, not B')
  assert.equal(compared.animation.duel.backdrop.id, 'primary-victory')
})

test('advantage shots rotate randomly through that side three options without repeating back-to-back', async () => {
  const values = [0.1, 0.5, 0.9, 0.1]
  let i = 0
  const director = createDirector({ plan: async () => chart, rng: () => values[i++ % values.length] })
  await director.next({}, '方案A和方案B对比')
  const shots = []
  for (let n = 0; n < 4; n++) {
    const beat = await director.next({}, '方案A的优点是响应快')
    shots.push(beat.animation.duel.backdrop.id)
  }
  assert.equal(new Set(shots).size, 3, 'all three advantage shots are used')
  for (let n = 1; n < shots.length; n++) assert.notEqual(shots[n], shots[n - 1])
})

test('multi-party comparison keeps prior context and groups all non-primary sides as 另一方', async () => {
  const director = createDirector({ plan: async () => chart })
  const first = await director.next({}, '方案A和方案B、方案C对比')
  assert.equal(first.animation.duel.primary, '方案A')
  assert.ok(first.animation.duel.others.includes('方案B'))
  assert.ok(first.animation.duel.others.includes('方案C'))
  const later = await director.next({}, '方案B的缺点是成本高')
  assert.equal(later.animation.duel.primary, '方案A')
  assert.equal(later.animation.duel.side, 'other')
  assert.equal(later.animation.duel.backdrop.id, 'other-flaw')
})

test('duel backdrop respects decoration guardrails on denied or conditional sentences', async () => {
  const director = createDirector({ plan: async () => chart })
  await director.next({}, '方案A和方案B对比')
  const denied = await director.next({}, '方案A不是比方案B更好')
  assert.equal(denied.animation.duel, undefined)
  const conditional = await director.next({}, '如果方案A改进，可能比方案B更好')
  assert.equal(conditional.animation.duel, undefined)
})

test('director fills planner failures or nulls with literal fallback segments', async () => {
  const director = createDirector({
    plan: async () => { throw Error('planner unavailable') },
    allowFallback: true,
  })
  const lines = [
    '当人工智能最能画画、写作，人类的创造力还独特吗？今天我们从一幅画聊起。',
    '看起来像是多了一位助手。他真的让你画得更快了吗？',
    '这段内容保密，不要上屏',
    '最后我们做个总结：工具的进步不会取代人的判断。',
  ]
  const beats = []
  for (const line of lines) {
    const out = await director.next({}, line)
    if (out) beats.push(out.animation)
  }
  assert.equal(beats.length, 3)
  assert.deepEqual(beats.map((b) => b.beat), [1, 2, 3])
  for (const b of beats) {
    assert.equal(b.scene, 'concept')
    assert.equal(b.motion, 'connect')
    assert.ok(b.asset)
  }
})

test('rolling context card finds the real emphasis of an agenda, a route and a newly introduced subject', async () => {
  const director = createDirector({
    plan: (env, final, ctx, opts) => rulePlan(final, ctx, opts),
    allowFallback: true,
  })

  const opener = await director.next({}, '今年的春日书展,我们再看两个场地。')
  const first = opener.animation
  assert.equal(first.emphasis, 'highlight', 'an agenda-setting opener is a context highlight')
  assert.equal(first.pointer, undefined, 'beat 1 never takes the pointer')
  assert.equal(first.subjects[0], '春日书展', 'literal fallback uses the topic card, not a 4-char chop')
  assert.ok(first.thread.cast.some((item) => item.label === '春日书展'))
  assert.ok(first.thread.cast.some((item) => item.label === '两个场地'))
  assert.equal(first.thread.topic, '春日书展')

  const route = await director.next({}, '读者从南门入场,沿着花园小径,走到惠本区。')
  const second = route.animation
  assert.equal(second.emphasis, 'normal', 'a route description does not steal the numeric emphasis')
  assert.equal(second.pointer, undefined)
  assert.equal(second.scene, 'flow', 'the entrance route is staged as a path, not a single object')
  assert.equal(second.motion, 'forward')
  assert.equal(second.transition, 'pan')
  assert.deepEqual(second.subjects, ['南门', '花园小径', '惠本区'])
  assert.equal(second.asset.type, 'flow', 'the path owns the three-node flow chart')
  assert.ok(second.thread.cast.some((item) => item.label === '南门'))
  assert.ok(second.thread.cast.some((item) => item.label === '花园小径'))
  assert.ok(second.thread.cast.some((item) => item.label === '惠本区'))
  assert.equal(second.thread.topic, '春日书展', 'the topic carries across beats')

  const venue = await director.next({}, '再说说甲管,扣掉设备区,可用座位只有260个。')
  const third = venue.animation
  assert.equal(third.emphasis, 'highlight', 'agenda switch plus a verified number stays a highlight')
  assert.equal(third.pointer.focus.value, '260', 'the verified number still wins the pointer')
  assert.ok(third.thread.cast.some((item) => item.label === '甲管' && item.kind === 'entity'))
  assert.ok(third.thread.cast.some((item) => item.label === '260' && item.kind === 'value'))
  assert.equal(third.duel, undefined, 'two clauses of one venue are not a comparison')
  assert.ok(third.thread.agenda.includes('甲管'))
  assert.equal(third.thread.topic, '春日书展')

  const conditional = await director.next({}, '如果甲管座位不够，可能换场地')
  assert.equal(conditional.animation.emphasis, 'normal', 'context never bypasses the safety gate')
})

test('context card keeps only literal terms and pointer focus stays inside the current sentence', () => {
  const card = contextCardOf(
    { topic: '春日书展', agenda: ['两个场地'], cast: [{ label: '花园', kind: 'entity' }], history: [] },
    '再说说甲管,扣掉设备区,可用座位只有260个。',
  )
  assert.equal(card.topic, '春日书展')
  assert.deepEqual(card.agenda, ['甲管'])
  assert.deepEqual(card.focus, ['甲管'])
  assert.ok(
    [...card.focus, ...card.agenda, ...card.entities].every(
      (term) => typeof term === 'string' && term.length >= 2 && term.length <= 12,
    ),
  )
  assert.equal(
    emphasisOf('再说说甲管,扣掉设备区,可用座位只有260个。', {}, null, null, card),
    'highlight',
  )
  assert.equal(emphasisOf('如果甲管座位不够，可能换场地', {}, null, null, card), 'normal')
  assert.deepEqual(pointerFocus('再说说甲管', {}, null, null, card), { verb: '', value: '甲管' })
  assert.equal(pointerFocus('再说说别的', { emphasis: '编造的词' }, null, null, card), null)
})

test('routeOf extracts ordered literal movement nodes only when a real path is described', () => {
  assert.deepEqual(routeOf('读者从南门入场,沿着花园小径,走到惠本区。'), ['南门', '花园小径', '惠本区'])
  assert.deepEqual(routeOf('读者从南门进入书展'), [], 'one node is a location, not a route')
  assert.deepEqual(routeOf('花园里有很多读者'), [], 'no movement verbs means no route')
  for (const node of routeOf('读者从南门入场,沿着花园小径,走到惠本区。')) {
    assert.ok('读者从南门入场,沿着花园小径,走到惠本区。'.includes(node))
  }
})

test('context emphasis is capped at two consecutive beats, verified numbers are never downgraded', async () => {
  const director = createDirector({ plan: async () => chart })
  const beats = []
  for (const line of [
    '今年的春日书展,我们再看两个场地。',
    '再看花园小径',
    '再看惠本区的入口',
    '可用座位只有260个',
  ]) {
    beats.push((await director.next({}, line)).animation)
  }
  assert.deepEqual(
    beats.map((b) => b.emphasis),
    ['highlight', 'highlight', 'normal', 'highlight'],
  )
})

test('ordinary negative and interrogative clauses keep a local, neutral replay without implying a trend', async () => {
  const director = createDirector({ allowFallback: true })
  let calls = 0
  for (const text of ['没有增长，仍在核对。', '我们需要确认有没有余票。', '并非方案A优于方案B。', '他们拒绝合作了吗？']) {
    const out = await director.next({ ZHIYU_ANIMATION_AI: '1', OPENAI_API_KEY: 'mock' }, text, {}, {
      callModel: async () => { calls++ },
    })
    assert.ok(out?.animation)
    assert.equal(out.animation.scene, 'concept')
    assert.match(out.animation.asset.label, /没有|并非|拒绝/)
    assert.ok(text.includes(out.animation.asset.label))
    assert.equal(out.animation.duel, undefined)
    assert.ok(!out.animation.pointer && !out.animation.cue && !out.animation.comparison)
  }
  for (const text of ['不要展示，没有确认。', '没有同意，不上传。', '拒绝公开这封信。', '保密，有没有人知道？', '撤回上一句。'])
    assert.equal(await director.next({}, text), null)
  assert.equal(calls, 0)
})
