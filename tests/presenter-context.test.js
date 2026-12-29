import { syntheticMobile } from './fixtures/privacy.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { createBackend } from '../server/backend.js'
import { createPhotoSearch, validExcerpt } from '../server/publicPhotos.js'
import { liveDeepOutline } from '../server/providers.js'
import { speakerGuide } from '../src/presenterContext.js'
import { preparePresentation } from '../src/presentationMaterials.js'
import { candidates, searchPublicImages } from '../src/publicPhotoSearch.js'

test('现场章节只带获准且当下已经说出的词，未讲标题、数字、撤回和私人章节不传', async () => {
  const text = '河口湿地观察到红树林。'
  const doc = preparePresentation({ outline: '河口湿地观察到红树林，明年计划种植900株。' })
  const section = doc.sections[0]
  assert.equal(speakerGuide(doc, text), undefined)
  section.share = true
  const guide = speakerGuide(doc, text)
  assert.ok(guide.terms.length > 0 && guide.terms.every((t) => text.includes(t)))
  assert.equal(speakerGuide(doc, '撤回这一句，' + text), undefined)
  section.private = true
  assert.equal(speakerGuide(doc, text), undefined)
  let transmitted
  const live = {
    text,
    title: '湿地',
    engineVersion: 2,
    turns: [{ ref: 0, text }],
    topicIndex: [],
    previous: [],
    reference: { terms: ['河口', '明年', '900株', '撤回', '密码', 'https://invalid.example'] },
  }
  await liveDeepOutline({}, live, async (env, id, params) => {
    transmitted = params.data
    return {}
  })
  assert.deepEqual(transmitted.material, ['河口'])
})
test('摘要和实景查找使用独立授权与限定的字段，私密内容和数据证据在模型请求前拦下', async (t) => {
  const server = createServer()
  server.on('request', await createBackend(server, { test: true, base: { DEEPSEEK_API_KEY: 'test' } }))
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  const origin = 'http://127.0.0.1:' + server.address().port,
    local = fetch
  const post = (path, data) =>
    local(origin + '/' + path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify(data),
    })
  const sent = []
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const data = JSON.parse(JSON.parse(options.body).messages[1].content)
    sent.push(data)
    const content = JSON.stringify(
      data.sections
        ? { summary: '屋顶绿化' }
        : { subject: '雨林', kind: 'place', query: 'rain forest', url: 'https://invalid.example' },
    )
    return Response.json({
      choices: [{ finish_reason: 'stop', message: { content } }],
      usage: { prompt_tokens: 100, completion_tokens: 20 },
    })
  })
  const req = { term: '雨林', sessionId: 'event', approved: true, notes: '此值不能外发' }
  assert.equal((await post('photo-intent', { ...req, approved: false })).status, 403)
  for (const term of [
    '密码秘密',
    '产品截图',
    '保密图片',
    'https://example.com',
    '工程数据',
    '住址' + syntheticMobile,
  ]) {
    assert.equal(validExcerpt(term), false)
    assert.equal((await post('photo-intent', { ...req, term })).status, 400)
  }
  assert.equal((await post('prepare-outline', { sections: ['公开材料'] })).status, 403)
  assert.equal((await post('prepare-outline', { approved: true, sections: ['机密讲稿'] })).status, 400)
  assert.equal(sent.length, 0)
  assert.equal(
    (await (await post('prepare-outline', { ...req, sections: ['城市滞洪'] })).json()).summary,
    '屋顶绿化',
  )
  assert.deepEqual(await (await post('photo-intent', req)).json(), {
    subject: '雨林',
    kind: 'place',
    query: 'rain forest',
    exclude: [],
    remaining: null,
  })
  assert.equal((await (await post('photo-intent', req)).json()).cached, true)
  assert.deepEqual(sent, [{ sections: ['城市滞洪'] }, { term: '雨林' }])
})
test('图库模型限额对失败同样计次，忙碌、歧义和伪造的实体都不产生检索词', async () => {
  let release
  const search = createPhotoSearch(async () => new Promise((r) => (release = r)))
  const task = search({}, 'a', '地中海')
  await assert.rejects(search({}, 'a', '地中海'), /正在处理/u)
  release({ subject: '大西洋', query: 'Ocean', kind: 'place' })
  assert.equal((await task).skip, true)
  let calls = 0
  const failed = createPhotoSearch(async () => {
    calls++
    throw Error('offline')
  })
  for (let i = 0; i < 6; i++) await assert.rejects(failed({}, 'b', '地中海', 6), /offline/)
  await assert.rejects(failed({}, 'b', '地中海', 6), /上限/u)
  assert.equal(calls, 6)
})
test('Commons 忙碌切换同源图集，核对来源、许可、尺寸、作者与实体', async () => {
  const metadata = {
    LicenseShortName: { value: 'CC0' },
    Artist: { value: '<a>作者</a>' },
    ImageDescription: { value: 'A red panda in trees' },
  }
  const info = {
    width: 960,
    height: 720,
    mime: 'image/jpeg',
    descriptionurl: 'https://commons.wikimedia.org/wiki/File:Red_panda.jpg',
    thumburl: 'https://upload.wikimedia.org/a.jpg',
    extmetadata: metadata,
  }
  const intent = { query: 'red panda', exclude: ['stuffed'] }
  const pack = (args = {}) => ({
    query: { pages: { 1: { title: 'File:Panda.jpg', imageinfo: [{ ...info, ...args }] } } },
  })
  for (const args of [
    { width: 100 },
    { descriptionurl: 'https://bad.example/a.jpg' },
    { extmetadata: { ...metadata, LicenseShortName: { value: 'unknown' } } },
    { extmetadata: { ...metadata, Artist: {} } },
    { extmetadata: { ...metadata, ImageDescription: { value: 'stuffed red panda' } } },
  ]) {
    assert.deepEqual(candidates(pack(args), intent), [])
  }
  const requests = []
  const matches = await searchPublicImages(
    intent.query,
    async (url) => {
      requests.push(new URL(url))
      return Response.json(requests.length === 1 ? { error: { code: 'busy' } } : pack())
    },
    intent,
  )
  assert.deepEqual(
    requests.map((r) => r.searchParams.get('generator')),
    ['search', 'images'],
  )
  assert.ok(requests.every((r) => r.origin === 'https://commons.wikimedia.org'))
  assert.equal(matches[0].author, '作者')
  await assert.rejects(
    searchPublicImages('水獭', async () => Response.error()),
    /暂不可用/u,
  )
})
test('已说全的复合专名与介绍绑定，保留原始跨度，不从准备材料补结论', async () => {
  const text = '我们体验了一款软件，名为 Rain Fox。'
  async function check(source, spokenNames = ['Rain Fox'], points = []) {
    return liveDeepOutline(
      {},
      {
        engineVersion: 2,
        spokenNames,
        topicIndex: [],
        title: '分享',
        turns: [{ ref: 0, text: source }],
        text: source,
      },
      async () => ({ label: '软件体验', points }),
    )
  }
  for (const points of [[], [{ text: '我们体验了一款软件', quote: '我们体验了一款软件', ref: 0 }]]) {
    const r = await check(text, undefined, points)
    assert.equal(r.outline.flatMap((b) => b.points).filter((p) => p.includes('Rain Fox')).length, 1)
    const a = r.audit.accepted[0]
    assert.ok(text.slice(a.start, a.end).includes('Rain Fox'))
  }
  for (const t of [
    '这款软件不叫 Rain Fox。',
    '如果这款软件叫 Rain Fox。',
    '别叫它软件，名为 Rain Fox。',
    '第二款软件叫另一套名字。',
  ]) {
    assert.equal((await check(t)).audit.accepted.length, 0)
  }
  assert.equal((await check(text, [])).audit.accepted.length, 0)
})
test('举例的原名不会因上一个无关段落也叫发言要点而从画布消失', async () => {
  const { dictatedDelta } = await import('../src/engine/dictated.js')
  for (const name of ['Skybox', 'Rain Garden System']) {
    const text = '第三类是城市测绘平台，比如' + name + '。'
    const known = [{ label: '发言要点', points: ['第一部分介绍城市周围的植被'] }]
    const r = await liveDeepOutline(
      {},
      {
        engineVersion: 2,
        spokenNames: [name],
        topicIndex: [],
        title: '分享',
        turns: [{ ref: 1, text }],
        text,
      },
      async () => ({ label: '发言要点', points: [{ text: text.slice(0, -1), quote: text, ref: 1 }] }),
    )
    const parsed = dictatedDelta(r.outline, [], text, r.audit, known)
    assert.equal(parsed[0].points[0], text.slice(0, -1))
    assert.deepEqual(parsed[0].pointSources, [1])
  }
})
