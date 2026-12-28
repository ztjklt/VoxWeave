import test from 'node:test'
import assert from 'node:assert/strict'
import { planAnimation, resolveAsset, validateAnimation, format } from '../server/animation.js'
import { glossary } from '../src/terms.js'

const script = (over = {}) => ({
  scene: 'trend',
  motion: 'rise',
  subjects: ['CPI', '9.3%'],
  emphasis: '9.3%',
  duration: 2.6,
  ...over,
})

test('schema guardrails reject extra fields, invalid enums and out-of-range slots', () => {
  const final = 'CPI同比上涨9.3%'
  const ok = validateAnimation(final, script())
  assert.equal(ok.motion, 'rise')
  assert.equal(ok.emphasis, '9.3%')
  assert.equal(validateAnimation(final, { ...script(), asset: { src: 'https://evil.test/a.svg' } }), null)
  assert.equal(validateAnimation(final, script({ scene: 'video' })), null)
  assert.equal(validateAnimation(final, script({ scene: 'trend', motion: 'orbit' })), null)
  assert.equal(validateAnimation(final, script({ subjects: [] })), null)
  assert.equal(validateAnimation(final, script({ subjects: ['CPI', '9.3%', '同比', '上涨'] })), null)
  assert.equal(validateAnimation(final, script({ duration: 1 })), null)
  assert.equal(validateAnimation(final, script({ duration: 5 })), null)
  assert.equal(validateAnimation('保密，不要上屏', script()), null)
  assert.deepEqual(format.required, ['scene', 'motion', 'subjects', 'emphasis', 'duration'])
})

test('model cannot invent numbers or entities, while explicit aliases are allowed', () => {
  assert.equal(validateAnimation('CPI同比上涨', script({ subjects: ['9.3%'] })), null)
  assert.equal(validateAnimation('CPI同比上涨', script()), null)
  const context = { correct: glossary('CPI=西皮艾').correct }
  const ok = validateAnimation('西皮艾同比上涨', script({ subjects: ['CPI'], emphasis: '' }), context)
  assert.equal(ok.subjects[0], 'CPI')
})

test('negation and conditional language downgrade motion, and trend direction comes from text', () => {
  const soft = validateAnimation('CPI 不上涨', script({ subjects: ['CPI'], emphasis: '' }))
  assert.equal(soft.scene, 'concept')
  assert.equal(soft.motion, 'connect')
  const conditional = validateAnimation('如果存款利率上升', script({ subjects: ['存款利率'], emphasis: '' }))
  assert.equal(conditional.motion, 'connect')
  const falling = validateAnimation('CPI同比下降9.3%', script())
  assert.equal(falling.motion, 'fall', 'trend direction must follow the finalized sentence, not the model')
})

test('planAnimation sends only public context and prefers deterministic charts', async () => {
  let sent
  const callModel = async (_env, provider, body) => {
    sent = { provider, data: body.data }
    return script()
  }
  const out = await planAnimation(
    { DEEPSEEK_API_KEY: 'mock' },
    'CPI同比上涨9.3%',
    {
      prompt: '涉及：CPI',
      recent: [
        { text: '公开定稿' },
        { text: '内部薪资', private: true },
        { text: '撤回内容', withdrawn: true },
        { text: '草稿', partial: true },
      ],
    },
    { theme: 'studio', callModel },
  )
  assert.equal(sent.provider, 'deepseek')
  assert.match(sent.data.context, /公开定稿/)
  assert.ok(!sent.data.context.includes('内部薪资'))
  assert.ok(!sent.data.context.includes('撤回内容'))
  assert.ok(!sent.data.context.includes('草稿'))
  assert.equal(out.animation.scene, 'trend')
  assert.equal(out.animation.motion, 'rise')
  assert.deepEqual(out.animation.asset, {
    kind: 'chart',
    type: 'trend',
    label: '9.3%',
    values: ['9.3%'],
    motion: 'rise',
  })
})

test('asset priority: local frames, local sprite, chart, optional vector fallback', async () => {
  const frames = await resolveAsset('太棒了，我们完成测试', script({ scene: 'concept', motion: 'connect', subjects: ['太棒了'], emphasis: '' }), { theme: 'sketch' })
  assert.equal(frames.kind, 'frames')
  assert.equal(frames.src.length, 3)
  assert.match(frames.src[0], /^\/art\/ink-cheer0\.webp$/)

  const sprite = await resolveAsset('存款利率保持稳定', script({ scene: 'concept', motion: 'connect', subjects: ['存款利率'], emphasis: '' }), { theme: 'sketch' })
  assert.equal(sprite.kind, 'sprite')
  assert.equal(sprite.src, '/art/ink-money.webp')

  const chart = await resolveAsset('CPI同比上涨9.3%', script(), { theme: 'studio' })
  assert.equal(chart.kind, 'chart')

  const plain = script({ scene: 'concept', motion: 'connect', subjects: ['新方案'], emphasis: '' })
  assert.deepEqual(await resolveAsset('我们讨论了一个新方案', plain, { theme: 'studio' }), {
    kind: 'chart',
    type: 'concept',
    diagram: 'concept',
    label: '新方案',
    values: [],
  })
  const noChart = script({ scene: 'metric', motion: 'pop', subjects: ['新方案'], emphasis: '' })
  assert.equal(await resolveAsset('我们讨论了一个新方案', noChart, { theme: 'studio' }), null)
  const vector = await resolveAsset('我们讨论了一个新方案', noChart, {
    theme: 'studio',
    allowVector: true,
    illustrate: async () => 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
  })
  assert.equal(vector.kind, 'vector')
  assert.match(vector.src, /^data:image\/svg\+xml;base64,/)
})

test('timeout, provider errors and missing keys degrade silently without throwing', async () => {
  const final = 'CPI同比上涨9.3%'
  assert.equal(await planAnimation({}, final), null)
  assert.equal(
    await planAnimation({ DEEPSEEK_API_KEY: 'mock' }, final, {}, {
      callModel: async () => { throw Error('network') },
    }),
    null,
  )
  assert.equal(
    await planAnimation({ DEEPSEEK_API_KEY: 'mock' }, final, {}, {
      callModel: () => new Promise(() => {}),
      timeoutMs: 20,
    }),
    null,
  )
  assert.equal(
    await planAnimation({ DEEPSEEK_API_KEY: 'mock' }, final, {}, {
      callModel: async () => ({ scene: 'none', motion: 'none', subjects: [], emphasis: '', duration: 2 }),
    }),
    null,
  )
})
