import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { createBackend } from '../server/backend.js'
import { prefKey, routeDefaults } from '../src/ai.js'
import { routesFor } from '../src/launch.js'
import { drawingAllowed, drawingOffer } from '../src/artProvider.js'
import { initialArtLimit, launchArt } from '../src/presentation.js'
import { requestArtwork } from '../src/engine/artRequest.js'
import { stageView } from '../src/editorial.js'
import { publicStageGraph } from '../src/stageGraph.js'
import { liveMap } from '../src/live.js'

test('百炼收音和 DeepSeek 纪要不变，Gemini 导图与授权补图不借用 GPT 配额', async (t) => {
  const base = {
    GEMINI_API_KEY: 'test',
    OPENAI_API_KEY: 'test',
    DEEPSEEK_API_KEY: 'test',
    DASHSCOPE_API_KEY: 'test',
    DASHSCOPE_WORKSPACE: 'example',
  }
  const server = createServer()
  server.on('request', await createBackend(server, { base, test: true }))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  const origin = 'http://127.0.0.1:' + server.address().port
  const local = globalThis.fetch
  async function post(path, body = {}) {
    const res = await local(origin + '/' + path, {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    })
    return { status: res.status, ...(await res.json()) }
  }

  // Keep the local HTTP handler, authorization checks and meter real. Only
  // the external transports and the browser's stored preferences are fake.
  const old = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const prefs = { writer: 'gemini', art: 'gemini' }
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (key) => (key === prefKey ? JSON.stringify(prefs) : null) },
  })
  t.after(() =>
    old ? Object.defineProperty(globalThis, 'localStorage', old) : delete globalThis.localStorage,
  )
  const calls = []
  const text = '风机沿海岸排开'
  const branches = [{ label: '海上风电', points: [text] }]
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === 'http://127.0.0.1:11434/api/tags') return Response.json({ models: [] })
    calls.push({ url, body: JSON.parse(init.body) })
    if (calls.length > 2) return Response.json({}, { status: 429 })
    const part =
      calls.length === 1
        ? { text: JSON.stringify({ branches }) }
        : { inlineData: { mimeType: 'image/jpeg', data: '/9j/2Q==' } }
    return Response.json({ candidates: [{ content: { parts: [part] } }] })
  })
  const status = await post('status')
  const { speech, writer } = routesFor(status, 'voice')
  assert.deepEqual([speech, writer, routeDefaults(status).minutes], ['aliyun', 'gemini', 'deepseek-flash'])
  const title = '技术分享'
  const { outline } = await post('outline', { provider: writer, title, text })
  assert.deepEqual(outline, branches)
  const artGrant = drawingOffer(['openai', 'gemini', 'deepseek'], routeDefaults)
  const launch = launchArt({ autoArt: true, artLimit: 1, artGrant }, true)
  const session = {
    ...launch,
    artLimit: initialArtLimit(launch, {}, launch.startArtLimit),
    id: 'live',
    title,
    writer,
    speech,
    outline,
    page: 0,
    records: [{ text, speaker: '许老师' }],
    sources: { 海上风电: [0] },
  }
  const scene = stageView(session).artPlan.next
  assert.ok(scene)
  const result = await requestArtwork({
    id: session.id,
    theme: 'ink',
    scene,
    gate: { current: null },
    read: () => ({
      session,
      source: session,
      stage: stageView(session),
      theme: 'ink',
      owner: 'presenter',
      authorized: drawingAllowed(session, routeDefaults),
      update: (patch) => Object.assign(session, patch),
    }),
    draw: async (payload) => (await post('cover', payload)).cover,
  })
  assert.equal(result, 'accepted')
  const view = stageView(session)
  assert.equal(view.photos.海上风电.generatedBy, 'gemini')
  assert.equal(liveMap(view).find((node) => node.kind === 'photo').generatedBy, 'gemini')
  const projected = publicStageGraph(view, true)
  assert.equal(projected.branches[0].groups[0].items[0].generatedBy, 'gemini')
  assert.doesNotMatch(JSON.stringify(projected), /artGrant|artJobs|许老师/)
  assert.deepEqual(calls[1].body.generationConfig.responseModalities, ['IMAGE'])
  assert.doesNotMatch(JSON.stringify(calls[1].body), /许老师|技术分享|artGrant/)
  const failed = await post('cover', { provider: routeDefaults(status).art, title: scene.subject })
  assert.equal(failed.status, 429)
  assert.equal(calls.length, 3)
  for (const { url } of calls) assert.equal(new URL(url).hostname, 'generativelanguage.googleapis.com')
  const { providers } = await post('usage')
  assert.equal(providers.openai.calls, 0)
  assert.equal(providers.gemini.images, 1)
})
