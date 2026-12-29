import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { photoTerm, proposedPhoto } from '../src/autoPhoto.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { fillAccess, fillPlan } from '../src/engine/canvasFill.js'
import { stageView } from '../src/editorial.js'
import { mergeTopics } from '../src/topicFlow.js'
import { createBackend } from '../server/backend.js'

test('自动找图先检查整个原句和短名，拒绝时本机也不建查询', async () => {
  for (const term of ['验证码灯塔', '证件号灯塔', '银行卡灯塔', '联系人灯塔', '沿海灯塔位于验证码地区']) {
    let requests = 0
    const blocked = () => { requests++; throw Error('unexpected') }
    assert.equal(await proposedPhoto({ term, sessionId: 'session' }, { request: blocked, fetcher: blocked, decode: blocked }), null)
    assert.equal(requests, 0)
    assert.equal(photoTerm(term), '')
  }
  for (const term of ['沿海灯塔', '晨光海港大桥', 'Eiffel Tower', 'Great Barrier Reef', 'Mount Fuji'])
    assert.equal(photoTerm(term), term)
})

test('翻译和图库短名进入公共检索前各自核对', async () => {
  for (const part of ['query', 'gallery']) {
    let requests = 0, searches = 0
    const term = '沿海灯塔'
    const result = await proposedPhoto({ term, sessionId: 'session' }, {
      request: async () => {
        requests++
        return { subject: term, kind: 'place', exclude: [], query: 'Coastal Lighthouse', [part]: 'Credential Tower' }
      },
      fetcher: async () => { searches++; return Response.json({ query: { pages: {} } }) },
      decode: () => assert.fail('no image expected'),
    })
    assert.equal(requests, 1)
    assert.equal(searches, 0)
    assert.equal(result, null)
  }
})

function plan(text, displayed = text, row = {}, photos = true) {
  const access = fillAccess({ grant: { provider: 'gemini', status: { gemini: true } }, photos, limit: 1 })
  let session = {
    id: 's1', title: '现场', writer: 'deepseek', speech: 'aliyun', theme: 'ink', photos: {},
    records: [], outline: [], sources: {}, autoArt: false, ...access,
  }
  const adapter = createShadow(session.id)
  let projection
  function update(changes) {
    session = { ...session, ...changes }
    adapter.sync(session.records, session.outline.map(b => ({ id: b.topicId, label: b.label })))
    projection = projectStage(stageView(session), adapter, {}, projection)
  }
  for (const i of [0, 1]) update({ records: [...session.records, {
    text: text + '。', speaker: '主讲', at: '00:0' + i, recorded: true, ...(i && row),
  }] })
  update(mergeTopics(session, [{ label: '风景', points: [displayed], pointSources: [1] }], [1]))
  return fillPlan({ graph: projection.graph, session, rows: adapter.rows, projection,
    theme: session.theme, allowDraw: true, allowPhoto: true }).queue.map(job => job.kind)
}

test('明确场所可以找实景，普通活动和组织可以画示意', () => {
  assert.deepEqual(plan('沿海灯塔'), ['photo'])
  assert.deepEqual(plan('社区组织志愿者参观天文台'), ['illustration'])
  assert.deepEqual(plan('公益组织在天文台讲解'), ['illustration'])
  assert.deepEqual(plan('志愿者引导游客'), ['illustration'])
})

test('敏感内容拒绝后不能被生图兜底，原文和当前授权也要复查', () => {
  for (const photos of [true, false]) {
    for (const term of ['证件号天文台', '银行卡天文台', '证件号的木制天文台']) {
      assert.deepEqual(plan(term, term, {}, photos), [])
      assert.deepEqual(plan(term, '天文台', {}, photos), [])
    }
    for (const row of [{ allowArt: false }, { allowUpload: false }, { private: true }, { withdrawn: true }])
      assert.deepEqual(plan('沿海灯塔', '沿海灯塔', row, photos), [])
  }
})

test('服务端不因旧客户端发起封面或示意请求而放行敏感短句', async t => {
  const server = new EventEmitter()
  t.after(() => server.emit('close'))
  const requests = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (url === 'http://127.0.0.1:11434/api/tags') return Response.json({ models: [] })
    requests.push(JSON.parse(init.body).prompt)
    return Response.json({ data: [{ b64_json: 'AA==' }] })
  })
  const route = await createBackend(server, { base: { OPENAI_API_KEY: 'test' }, test: true })
  const host = '127.0.0.1:41000'
  async function post(title, automatic) {
    const req = Object.assign(Readable.from([JSON.stringify({ title, automatic, provider: 'openai', theme: 'ink' })]), {
      url: '/cover', method: 'POST', headers: { host, origin: 'http://' + host, 'content-type': 'application/json' },
    })
    const res = { setHeader() {}, end() {} }
    await route(req, res)
    return res.statusCode
  }
  for (const automatic of [true, false]) {
    assert.equal(await post('银行卡天文台', automatic), 400)
    assert.equal(await post('验证码 １２ ３４５', automatic), 400)
    assert.equal(await post('志愿者参观天文台', automatic), 200)
  }
  assert.equal(requests.length, 2)
  assert.ok(requests.every(s => s.includes('志愿者参观天文台')))
})
