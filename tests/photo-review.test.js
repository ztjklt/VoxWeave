import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { createPhotoVerifier } from '../server/photoVerifier.js'
import { createBackend } from '../server/backend.js'
import { choosePhoto } from '../src/photoReview.js'

const intent = { subject: 'Example Bridge', query: 'Example Bridge', kind: 'place' }
const pixels = ['A'.repeat(224 * 224 * 4)]
const scored = [{ photo: 29, other: 25 }]
const sample = { ready: () => true, run: async () => scored }
const grant = verifier => verifier.issue(intent, 's1', intent.subject).localReview
const request = token => ({ token, sessionId: 's1', pixels })

test('本机图像 · 空权重、过期、旧查询、替词及歧义均无资格', async () => {
  const absent = createPhotoVerifier({ ...sample, ready: () => false })
  assert.equal(grant(absent), undefined)
  let t = 0
  const v = createPhotoVerifier({ ...sample, now: () => t })
  for (const extra of [
    { cached: true }, { skip: true }, { subject: 'Another Bridge' }, { gallery: 'file:/private' },
  ]) assert.equal(v.issue({ ...intent, ...extra }, 's1', intent.subject).localReview, undefined)
  const key = grant(v)
  t = 60000
  assert.equal(await v.review(request(key)), null)
})

test('本机图像 · 校验发出场次及固定像素数，单次凭证不得重用', async () => {
  const calls = []
  const v = createPhotoVerifier({ ...sample, run: async (...args) => {
    calls.push(args)
    return [{ ...scored[0], unwanted: true }]
  } })
  const ticket = request(grant(v))
  for (const patch of [
    { term: 'hidden' }, { url: 'file:///file' }, { sessionId: 's2' }, { token: 'other' },
    { pixels: null }, { pixels: [] }, { pixels: ['AA'] }, { pixels: ['!'.repeat(pixels[0].length)] },
    { pixels: Array(4).fill(pixels[0]) },
  ]) assert.equal(await v.review({ ...ticket, ...patch }), null)
  assert.equal(calls.length, 0)
  assert.deepEqual(await v.review(ticket), { scores: scored })
  assert.equal(calls[0][0], intent.query)
  assert.equal(calls[0][1], pixels)
  assert.equal(await v.review(ticket), null)
  assert.equal(calls.length, 1)
})

test('本机图像 · 只启动一路，取消或输出异常时不采纳结果', async () => {
  let finish
  const v = createPhotoVerifier({ ...sample, run: () => new Promise(resolve => { finish = resolve }) })
  const cancel = new AbortController()
  const p = v.review(request(grant(v)), cancel.signal)
  const second = request(grant(v))
  assert.equal(await v.review(second), null)
  cancel.abort()
  finish(scored)
  assert.equal(await p, null)
  assert.equal(await v.review(second), null)
  for (const mock of [false, null, {}, [], [{ photo: 10000, other: 1 }], [{ photo: 10, other: NaN }]]) {
    const x = createPhotoVerifier({ ...sample, run: async () => mock })
    assert.equal(await x.review(request(grant(x))), null)
  }
})

test('本机图片 · 清晰照片优先，标牌和剖面均被拦截，边缘结果不自动采用', () => {
  const bad = { photo: 20, other: 30 }
  const close = { photo: 30, other: 30.5 }
  const good = { photo: 31, other: 29 }
  assert.equal(choosePhoto([bad], 1), null)
  assert.equal(choosePhoto([bad, bad], 2), null)
  assert.equal(choosePhoto([good], 0), null)
  assert.deepEqual(choosePhoto([bad, close, good], 3), { index: 2, clear: true })
  assert.deepEqual(choosePhoto([bad, close], 2), { index: 1, clear: false })
  assert.deepEqual(choosePhoto(null, 2), { index: 0, clear: false })
  assert.deepEqual(choosePhoto([good], 2), { index: 0, clear: false })
})

test('更换账号会清掉未核图的旧许可，并且中止正在等的旧图', async () => {
  let finish, active
  const v = createPhotoVerifier({ ...sample, run: (_name, _pixels, signal) => {
    active = signal
    return new Promise(resolve => { finish = resolve })
  } })
  assert.equal(v.ready(), true)
  const unused = grant(v)
  const first = v.review(request(grant(v)))
  assert.equal(active.aborted, false)
  v.revoke()
  assert.equal(active.aborted, true)
  finish(scored)
  assert.equal(await first, null)
  assert.equal(await v.review(request(unused)), null)
  const second = v.review(request(grant(v)))
  finish(scored)
  assert.deepEqual(await second, { scores: scored })
})

test('核验只开放给同源授权的本机端，公网部署拒绝，无前置实体凭证不能计算', async t => {
  for (const cloud of [true, false]) {
    const http = createServer()
    t.after(() => { http.close(); http.closeAllConnections() })
    http.listen(0, '127.0.0.1')
    await once(http, 'listening')
    const base = 'http://127.0.0.1:' + http.address().port
    http.on('request', await createBackend(http, { test: true, ...(cloud && { cloud: { origin: base } }) }))
    const post = (origin, data) => fetch(base + '/photo-review', {
      method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(data),
    })
    assert.equal((await post('https://example.org', {})).status, 403)
    const r = await post(base, request('invalid'))
    assert.equal(r.status, cloud ? 403 : 200)
    if (!cloud) {
      assert.deepEqual(await r.json(), { unavailable: true })
      assert.equal((await post(base, { pixels: Array(4).fill(pixels[0]) })).status, 413)
    }
  }
})
