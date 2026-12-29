import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { Readable } from 'node:stream'
import { createBackend } from '../server/backend.js'
import { accountLease } from '../server/accountLease.js'
import { createPhotoSearch } from '../server/publicPhotos.js'
import { accountScope, accountHeader, requestAccounts, createAccountScope } from '../src/accountScope.js'
import { accountHandoff } from '../src/accountHandoff.js'
import { writingScope, scopeIsCurrent } from '../src/presentationScope.js'
import { liveBudget, reserveLive } from '../src/liveBudget.js'
import { microphoneLink } from '../src/recording.js'

function memoryRequest(api, path, input = {}, version) {
  const headers = {
    host: '127.0.0.1:42222', origin: 'http://127.0.0.1:42222',
    'content-type': 'application/json', ...(version && { [accountHeader]: version }),
  }
  const req = Object.assign(Readable.from([JSON.stringify(input)]), { url: '/' + path, method: 'POST', headers })
  let data
  const res = Object.assign(new EventEmitter(), {
    setHeader() {}, end(body) { data = JSON.parse(body) },
  })
  return api(req, res).then(() => ({ status: res.statusCode, data }))
}

test('a completed account swap invalidates old sends, delayed outputs, research grants and old WS upgrades', async t => {
  const host = new EventEmitter()
  t.after(() => host.emit('close'))
  const original = randomUUID()
  const codes = [original, randomUUID() + 'same', randomUUID() + 'same']
  const calls = []
  let pending, release
  const text = '公园西侧有一条步道。'
  t.mock.method(globalThis, 'fetch', async (url, request) => {
    if (String(url).endsWith('/api/tags')) return Response.json({ models: [] })
    assert.equal(String(url), 'https://api.deepseek.com/chat/completions')
    const payload = JSON.parse(request.body)
    assert.equal(Object.hasOwn(request.headers, accountHeader), false)
    assert.deepEqual(Object.keys(JSON.parse(payload.messages[1].content)).sort(), ['title', 'topicIndex', 'turns'])
    calls.push(codes.findIndex(s => request.headers.Authorization === 'Bearer ' + s))
    if (pending) await new Promise(resolve => { release = resolve })
    const answer = { label: '步道', points: [text], events: [] }
    return Response.json({ choices: [{ message: { content: JSON.stringify(answer) } }] })
  })
  const api = await createBackend(host, { base: { DEEPSEEK_API_KEY: original }, test: true })
  const post = (...args) => memoryRequest(api, ...args)
  const provider = 'deepseek'
  const save = async (i, service = provider) => {
    const result = await post('credentials', { action: 'save', secret: codes[i], provider: service, persist: false })
    assert.equal(result.status, 200)
    assert.equal(JSON.stringify(result.data).includes(codes[i]), false)
    return result.data.accountVersion
  }
  const outline = version => post('outline', {
    provider, title: '城市规划', text, turns: [{ ref: 0, text }], topicIndex: [], previous: [],
    engineVersion: 2, singleAttempt: true,
  }, version)
  const a = await save(1)
  accountScope.observe(a)
  const owner = { id: 'session', writer: provider }
  const issued = writingScope(owner, null, 1)
  const grant = await post('research-access', {
    sessionId: 'session', action: 'enable', publicEvent: true, approved: true, search: true,
  }, a)
  assert.equal(grant.status, 200)
  const unrelated = await save(2, 'gemini')
  accountScope.observe(unrelated)
  assert.equal(scopeIsCurrent(issued, owner, null, 1), true)
  assert.equal((await outline(a)).status, 200)
  pending = true
  const late = outline(a)
  await new Promise(ok => setImmediate(ok))
  assert.deepEqual(calls, [1, 1])
  const b = await save(2)
  accountScope.observe(b)
  assert.equal(scopeIsCurrent(issued, owner, null, 1), false)
  pending = false
  release()
  const response = await late
  assert.equal(response.status, 409)
  assert.equal(JSON.stringify(response.data).includes(text), false)
  for (const stale of [undefined, a, unrelated, 'not-a-version']) {
    assert.equal((await outline(stale)).status, 409)
  }
  assert.equal((await post('enrichment', { sessionId: 'session', grant: grant.data.grant }, b)).status, 403)
  assert.deepEqual(calls, [1, 1])
  assert.equal((await outline(b)).status, 200)
  const fallback = await post('credentials', { action: 'remove', provider })
  assert.equal(fallback.status, 200)
  assert.equal((await outline(b)).status, 409)
  assert.equal((await outline(fallback.data.accountVersion)).status, 200)
  assert.deepEqual(calls, [1, 1, 2, 0])
  const socket = { destroy() { this.closed = true } }
  host.emit('upgrade', {
    url: '/api/forma/listen?provider=gemini&accountVersion=' + a,
    headers: { host: '127.0.0.1:42222', origin: 'http://127.0.0.1:42222' },
  }, socket)
  assert.equal(socket.closed, true)
  const log = await post('usage')
  assert.equal(log.data.providers.deepseek.calls, 4)
  assert.equal(JSON.stringify(log.data).includes(text), false)
})

test('a connection test or failed change cannot transfer credentials or reset usage', async () => {
  const lease = accountLease()
  const start = lease.version()
  const scope = lease.bind(start, ['openai'])
  const fake = { async change({ action }) { if (action !== 'test') throw Error('declined') } }
  const notify = () => assert.fail('rotation did not succeed')
  await lease.change(fake, { provider: 'openai', action: 'test' }, notify)
  await assert.rejects(lease.change(fake, { provider: 'openai', action: 'save' }, notify))
  assert.equal(scope.valid(), true)
  assert.equal(start, lease.version())
  const env = scope.environment({})
  await lease.change({ change() {} }, { provider: 'openai', action: 'save' }, () => {})
  assert.equal(scope.valid(), false)
  assert.throws(env.checkAccount, /变更/)
})

test('account changes pause the active route only, without erasing history, choices or spending', () => {
  const s = {
    id: 'mode', speech: 'aliyun', writer: 'deepseek', manualHints: '花园', records: [{ text: '老屋留在原地。' }],
    writingBudget: reserveLive(liveBudget(25), 'outline'), artGrant: { provider: 'gemini', status: { gemini: true } },
    artLimit: 2, canvasFill: { generate: true, photos: true },
    artJobs: [{ pending: true }, { src: 'old' }], photoJobs: [{ pending: true }],
  }
  const desk = { presentation: {
    terms: [{ name: '老街', selected: true }, { name: '早市', selected: true, quickGranted: true }],
    cards: [{ visibility: 'auto' }, { visibility: 'auto', quickGranted: true }],
  } }
  assert.equal(accountHandoff(s, desk, ['openai']), undefined)
  const art = accountHandoff(s, desk, ['gemini'])
  assert.equal(art.presentation, desk.presentation)
  assert.equal(art.patch.artLimit, 0)
  assert.equal(art.speech, false)
  assert.equal(art.patch.artJobs.length, 2)
  assert.equal(art.patch.artJobs[0].pending, false)
  assert.equal(art.patch.artJobs[1], s.artJobs[1])
  const transfer = accountHandoff(s, desk, ['deepseek'])
  const now = { ...s, ...transfer.patch }
  assert.equal(now.hints, '花园,老街')
  assert.equal(transfer.speech, false)
  assert.equal(transfer.writer, true)
  assert.deepEqual(transfer.presentation.cards.map(c => c.visibility), ['auto', 'private'])
  assert.equal(now.writingBudget.counts.outline, 1)
  assert.equal(now.writingBudget.paused, true)
  assert.equal(now.records, s.records)
  assert.equal(now.canvasFill, null)
  const next = accountHandoff(now, desk, ['aliyun'])
  assert.equal(next.speech, true)
  assert.deepEqual(next.patch.accountPause.providers, ['deepseek', 'aliyun'])
})

test('status refresh or re-confirmation never reactivates an old request in another presentation', async () => {
  const a = createAccountScope(), b = createAccountScope()
  const lease = accountLease()
  const start = lease.version()
  const uses = requestAccounts('outline', { provider: 'test-group-2' })
  const tasks = [a, b].map(client => {
    client.observe(start)
    client.listen(changed => client.pause(changed))
    return client.capture(uses)
  })
  await lease.change({ change() {} }, { provider: 'gemini', action: 'remove' }, () => {})
  for (const client of [a, b]) {
    client.observe(lease.version())
    client.observe(start)
    assert.throws(() => client.capture(uses), /授权/)
    assert.equal(client.capture(['deepseek']).valid(), true)
  }
  a.confirm()
  assert.equal(a.capture(uses).valid(), true)
  assert.throws(() => b.capture(uses), /授权/)
  assert.ok(tasks.every(job => !job.valid()))
})

test('hotword handoff cannot reconnect a cloud microphone under the replacement account', async () => {
  const lease = accountLease()
  accountScope.observe(lease.version())
  const sockets = [], finals = [], ended = []
  const link = microphoneLink({
    service: 'aliyun', hints: '黄鹂', start() {},
    connect() {
      const socket = { readyState: 1, send() {}, close() { this.readyState = 3 } }
      sockets.push(socket)
      return socket
    },
    report(item) { if (item.final) finals.push(item.final) },
    finish(message) { ended.push(message) },
  })
  const socket = sockets[0]
  socket.onopen()
  socket.onmessage({ data: '{"ready":true}' })
  assert.equal(link.changeVocabulary(), true)
  await lease.change({ change() {} }, { action: 'save', provider: 'aliyun' }, () => {})
  accountScope.observe(lease.version())
  socket.onmessage({ data: '{"final":"旧连接迟到"}' })
  socket.onmessage({ data: '{"end":true}' })
  assert.equal(sockets.length, 1)
  assert.deepEqual(finals, [])
  assert.match(ended[0], /服务账号已变更/)
  assert.equal(socket.readyState, 3)
})

test('switching the photo search account invalidates its cache but never refunds a paid attempt', async () => {
  let calls = 0
  const find = createPhotoSearch(async () => {
    calls++
    return { kind: 'place', subject: '古城灯塔', query: 'Harbor Lighthouse' }
  })
  const first = await find({ photoRevision: 0 }, 'session', '古城灯塔', 6)
  assert.equal(first.remaining, 5)
  assert.equal((await find({ photoRevision: 0 }, 'session', '古城灯塔', 6)).cached, true)
  const second = await find({ photoRevision: 1 }, 'session', '古城灯塔', 6)
  assert.equal(second.remaining, 4)
  assert.equal(calls, 2)
})
