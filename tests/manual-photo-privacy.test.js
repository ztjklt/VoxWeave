import { test } from 'node:test'
import assert from 'node:assert/strict'
import { validExcerpt, createPhotoSearch } from '../server/publicPhotos.js'
import { publicImageTerm } from '../src/legacyPublication.js'
import { manualPhotoSearch } from '../src/manualPhotoSearch.js'

const term = '沿海灯塔'
const intent = { subject: term, kind: 'place', query: 'Coastal Lighthouse', exclude: [] }
const accepted = () => ({ policy: { safe: () => true }, allowed: () => true })
const none = () => Response.json({ query: { pages: {} } })
const input = (override = {}) => ({
  term, sessionId: 'demo', signal: new AbortController().signal,
  approval: accepted, assisted: true, ...override,
})

test('敏感检索词在直接手搜、辅助检索和服务入口都不发出，也不扣取额度', async () => {
  const calls = []
  const echo = () => { calls.push('sent'); return none() }
  const service = createPhotoSearch(async () => { calls.push('asked'); return intent })
  for (const value of [
    '家庭地址松林巷', '访问口令 青空', '验证码 １２３４', '行程号 １２ ３４５',
    '记录号 555-000-1111', '住址松林巷', '内部资料 河口', '账户乙', '秘密邮箱 a@example.invalid',
    'agent@example.invalid', '示例 ١٢٣٤٥', '密 钥 甲乙', 'demo auth token',
    'confidential briefing', 'api key test', 'Private note', '工号 12「34」5',
  ]) {
    assert.equal(publicImageTerm(undefined, value), false)
    assert.equal(validExcerpt(value), false)
    await assert.rejects(service({}, 'demo', value), /可公开/)
    for (const assisted of [true, false])
      assert.equal(await manualPhotoSearch(input({ term: value, assisted }), echo, echo), undefined)
  }
  assert.deepEqual(calls, [])
  assert.equal((await service({}, 'demo', term, 6)).remaining, 5)
})

test('主动搜图保留中英文公共主题、人名和型号，不需要生成自动候选', async () => {
  for (const value of ['沿海灯塔', '雨林', '李白', 'Ada Lovelace', 'Apollo 11',
    'A320-200', 'KTX 2026', 'Gothic Architecture', 'Eiffel Tower', 'Lake Superior']) {
    assert.equal(validExcerpt(value), true)
    assert.equal(publicImageTerm(undefined, value), true)
    const requests = []
    const result = await manualPhotoSearch(input({ term: value, assisted: false }),
      () => assert.fail('手搜不能调用提炼服务'), async (url, options) => {
        requests.push(new URL(url).searchParams.get('gsrsearch'))
        assert.equal(options.credentials, 'omit')
        assert.equal(options.referrerPolicy, 'no-referrer')
        return none()
      })
    assert.deepEqual(result.list, [])
    assert.equal(requests.length, 1)
    assert.ok(requests[0].startsWith(value + ' '))
  }
  for (const value of ['Gemini 3.8', 'St. Paul’s Cathedral', '张择端《清明上河图》'])
    assert.equal(publicImageTerm(undefined, value), true)
})

test('辅助检索只发选中的短语，公共图库只收合法英文词；失败不回退发原文', async () => {
  const ai = [], commons = []
  const request = async (action, payload) => { ai.push([action, payload]); return intent }
  const send = async url => { commons.push(decodeURIComponent(url)); return none() }
  await manualPhotoSearch(input(), request, send)
  assert.deepEqual(ai, [['photo-intent', { term, sessionId: 'demo', approved: true }]])
  assert.ok(commons.length > 0 && commons.every(url => !url.includes(term)))
  assert.ok(commons[0].includes('Coastal+Lighthouse'))
  commons.length = 0
  for (const invalid of [null, { skip: true }, { ...intent, query: '' },
    { ...intent, query: 'Confidential Archive' }, { ...intent, gallery: 'Private Note' },
    { ...intent, query: '不公开内容' }, { ...intent, subject: '别处' }]) {
    await assert.rejects(manualPhotoSearch(input(), async () => invalid, send), /公共/)
  }
  assert.deepEqual(commons, [])
})

test('服务的模糊回答和被撤下的英文译名不能继续送往图库', async () => {
  for (const query of ['Bearer test', 'Private File', 'draft 12 345']) {
    const service = createPhotoSearch(async () => ({ ...intent, query }))
    assert.equal((await service({}, 'demo', term)).skip, true)
  }
  const view = accepted()
  view.allowed = name => name !== intent.query
  const send = () => assert.fail('不应有另一次查询')
  await assert.rejects(manualPhotoSearch(input({ approval: () => view }), async () => intent, send), /公共/)
  view.failed = true
  assert.equal(await manualPhotoSearch(input({ approval: () => view }), send, send), undefined)
})

test('用户关闭、换号或改口后，已发请求的返回不能启动下一次检索', async () => {
  for (const after of ['意图', '图库', '撤下']) {
    const controller = new AbortController()
    const view = accepted()
    let ai = 0, commons = 0
    const result = await manualPhotoSearch(
      input({ signal: controller.signal, approval: () => view }),
      async (_, __, signal) => {
        ai++
        assert.equal(signal, controller.signal)
        if (after === '意图') controller.abort()
        if (after === '撤下') view.allowed = () => false
        return intent
      },
      async (_, { signal }) => {
        commons++
        controller.abort()
        assert.ok(signal.aborted)
        return none()
      },
    )
    assert.equal(result, undefined)
    assert.equal(ai, 1)
    assert.equal(commons, after === '图库' ? 1 : 0)
  }
})
