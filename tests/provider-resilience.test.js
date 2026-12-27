import test from 'node:test'
import assert from 'node:assert/strict'
import { fromTranscript, jsonResponse, liveDeepOutline } from '../server/providers.js'

const env = { DEEPSEEK_API_KEY: 'test-key-12345678' }

test('模型超时：保留上一版提纲和原文摘录，且不重试付费请求', async (t) => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('must not use network'))
  const input = {
    text: '我先把草图打开，再慢慢补充细节。',
    title: '访谈',
    previous: [{ label: '开场', points: ['从一幅画说起'] }],
  }
  const calls = []
  const result = await liveDeepOutline({}, input, async () => {
    calls.push(1)
    const error = new Error('模拟超时')
    error.name = 'TimeoutError'
    throw error
  })

  assert.equal(calls.length, 1, '超时只能请求一次，不应自动重试')
  assert.match(result.warning, /暂未返回有效结果|原文/)
  assert.deepEqual(result.outline[0], input.previous[0])
  assert.equal(result.outline[1].label, '原文片段')
  assert.ok(result.outline[1].points.length)
})

test('重复返回：相同标题只保留一个分支', async (t) => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('must not use network'))
  const calls = []
  const result = await fromTranscript(
    {},
    {
      provider: 'deepseek',
      title: '手机使用',
      text: '每天使用手机两小时，大家决定先记录时间。',
    },
    async () => {
      calls.push(1)
      return {
        branches: [
          { label: '手机时长', points: ['每天使用手机两小时'] },
          { label: '手机时长', points: ['大家决定先记录时间'] },
          { label: '手机时长', points: ['每天使用手机两小时'] },
        ],
      }
    },
  )

  assert.equal(calls.length, 1)
  assert.deepEqual(
    result.outline.map((b) => b.label),
    ['手机时长'],
  )
  assert.deepEqual(result.outline[0].points, ['每天使用手机两小时'])
})

test('数字改口：无依据数字被拒，原文支持的更正数字保留', async (t) => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('must not use network'))
  const input = {
    provider: 'deepseek',
    title: '',
    text: '手机使用时间从120分钟降到114分钟，后来又改成116分钟。',
  }

  await assert.rejects(
    fromTranscript({}, input, async () => ({
      branches: [{ label: '时长', points: ['手机降到999分钟'] }],
    })),
    /数字无依据/,
  )

  const result = await fromTranscript({}, input, async () => ({
    branches: [{ label: '时长', points: ['后来改成116分钟'] }],
  }))

  assert.deepEqual(result.outline, [{ label: '时长', points: ['后来改成116分钟'] }])
  assert.doesNotMatch(JSON.stringify(result), /999/)
})

test('429 限流：主草稿按 Retry-After 有界重试，付费复核不重试', async (t) => {
  const input = {
    provider: 'deepseek',
    title: '访谈',
    text: '每天使用手机两小时，大家决定先记录时间。',
  }
  const limited = () =>
    Response.json({ error: 'rate limited' }, { status: 429, headers: { 'retry-after': '0.001' } })
  const ok = () =>
    Response.json({ choices: [{ message: { content: JSON.stringify({ branches: [{ label: '手机时长', points: ['每天使用手机两小时'] }] }) } }] })
  let calls = 0
  t.mock.method(globalThis, 'fetch', async () => (++calls < 3 ? limited() : ok()))
  const result = await fromTranscript(env, input)
  assert.equal(calls, 3, '主草稿最多重试两次')
  assert.deepEqual(result.outline, [{ label: '手机时长', points: ['每天使用手机两小时'] }])

  calls = 0
  t.mock.method(globalThis, 'fetch', async () => (++calls < 3 ? limited() : ok()))
  await assert.rejects(
    jsonResponse(env, 'deepseek', { model: 'deepseek-v4-pro', prompt: 'p', data: {} }),
    /服务商限流（429）/,
  )
  assert.equal(calls, 1, '付费复核调用不得自动重试')
})

test('429 持续失败：文本导入给出可操作提示，实时提纲降级不中断', async (t) => {
  const input = {
    title: '访谈',
    text: '我先把草图打开，再慢慢补充细节。',
    previous: [{ label: '开场', points: ['从一幅画说起'] }],
  }
  t.mock.method(globalThis, 'fetch', () =>
    Response.json({ error: 'rate limited' }, { status: 429, headers: { 'retry-after': '0.001' } }),
  )
  await assert.rejects(fromTranscript(env, { ...input, provider: 'deepseek' }), /服务商限流（429）.*稍后重试/)
  const fallback = await liveDeepOutline(env, input)
  assert.match(fallback.warning, /限流（429）.*原文排版/)
  assert.deepEqual(fallback.outline[0], input.previous[0])
  assert.equal(fallback.outline[1].label, '原文片段')
})

test('错误分类：401 指向密钥权限，402 指向余额', async (t) => {
  const input = { provider: 'deepseek', title: '访谈', text: '每天使用手机两小时，大家决定先记录时间。' }
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'unauthorized' }, { status: 401 }))
  await assert.rejects(fromTranscript(env, input), /密钥无效或模型权限不足（401）/)
  t.mock.method(globalThis, 'fetch', async () => Response.json({ error: 'no balance' }, { status: 402 }))
  await assert.rejects(fromTranscript(env, input), /账户余额不足（402）/)
})
