import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { createServer } from 'vite'
import WebSocket from 'ws'
import config from '../vite.config.js'

test('Local HTTP + WebSocket gateway with mock upstream, no real API calls', async (t) => {
  const upstreamToken = randomUUID()
  process.env.GEMINI_API_KEY = upstreamToken
  process.env.OPENAI_API_KEY = ''
  process.env.DEEPSEEK_API_KEY = ''
  const opts = config({ mode: 'test' })
  const vite = await createServer({
    ...opts,
    configFile: false,
    logLevel: 'error',
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { ...opts.server, port: 0, watch: null, hmr: false },
  })
  await vite.listen(0)
  t.after(() => vite.close())
  const host = '127.0.0.1:' + vite.httpServer.address().port
  const origin = 'http://' + host
  const request = fetch.bind(globalThis)
  const post = (endpoint, body, source = origin) =>
    request(origin + '/api/forma/' + endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: source },
      body: JSON.stringify(body),
    })
  const status = await post('status', {})
  const enabled = await status.json()
  assert.equal(enabled.openai, false)
  assert.equal(enabled.gemini, true)
  assert.equal(typeof enabled.whisper, 'boolean')
  assert.match(enabled.setup.dataFlow.summary, /云端转写.*音频/)
  assert.match(enabled.setup.dataFlow.summary, /纪要.*发言人.*原文/)
  assert.ok(!JSON.stringify(enabled.setup).includes(process.env.GEMINI_API_KEY))
  assert.equal((await post('status', {}, 'https://example.org')).status, 403)
  assert.equal((await post('outline', { provider: 'openai' })).status, 409)
  assert.equal((await post('outline', { provider: 'gemini' })).status, 400)
  assert.equal((await post('outline', { provider: 'openai', private: true, text: '内容暂不公开' })).status, 400)
  assert.equal((await post('transcript', { provider: 'openai', title: '标题', text: '原文', withdrawn: true })).status, 400)
  const secret = randomUUID()
  const setting = { provider: 'deepseek', action: 'save', persist: false, secret }
  assert.equal((await post('credentials', setting, 'https://example.org')).status, 403)
  assert.equal((await post('minutes', { provider: 'deepseek' })).status, 409)
  assert.equal((await post('credentials', { ...setting, persist: true })).status, 400)
  const reply = await (await post('credentials', setting)).json()
  assert.equal(reply.credentials.deepseek.source, 'memory')
  assert.equal(JSON.stringify(reply).includes(secret), false)
  assert.equal((await post('credentials', { action: 'remove', provider: 'deepseek' })).status, 200)
  assert.equal((await post('minutes', { provider: 'deepseek' })).status, 409)
  let hits = 0
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    assert.ok(url.startsWith('https://generativelanguage.googleapis.com/'))
    assert.equal(opts.headers['x-goog-api-key'], upstreamToken)
    hits++
    const text = JSON.parse(opts.body).generationConfig
      ? JSON.stringify({ branches: [{ label: '主题', points: ['一叶小舟'] }] })
      : '一叶小舟'
    return Response.json({ candidates: [{ content: { parts: [{ text }] } }] })
  })
  const socket = new WebSocket('ws://' + host + '/api/forma/listen?provider=gemini', { origin })
  t.after(() => socket.terminate())
  await once(socket, 'open')
  const events = []
  const closed = once(socket, 'close')
  socket.on('message', (raw) => {
    const event = JSON.parse(raw)
    events.push(event)
    if (event.ready) {
      socket.send(Buffer.alloc(4800, 5))
      socket.send('stop')
    }
  })
  socket.send('中文')
  await closed
  const final = events.find((e) => e.final)
  assert.equal(final.final, '一叶小舟')
  const result = await post('outline', {
    title: '访谈',
    provider: 'gemini',
    text: final.final,
    previous: [],
  })
  assert.deepEqual(await result.json(), { outline: [{ label: '主题', points: ['一叶小舟'] }] })
  assert.equal(hits, 2)
  const stats = await (await post('usage', {})).json()
  assert.equal(stats.providers.gemini.calls, 2)
  assert.equal(stats.providers.gemini.missing, 1)
  assert.equal(stats.providers.gemini.unpriced, 2)
  assert.equal(stats.providers.openai.calls, 0)
  assert.doesNotMatch(JSON.stringify(stats), /一叶小舟|test-only/)
  assert.equal((await post('usage', {}, 'https://example.org')).status, 403)
})
