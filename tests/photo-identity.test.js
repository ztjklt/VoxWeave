import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { findAutomaticPhoto } from '../src/autoPhoto.js'

const pixels = createCanvas(960, 620).toBuffer('image/jpeg')
const term = '晨光海港大桥'
const name = 'Aurora Harbour Bridge'
const article = {
  pageid: 12, ns: 0, title: 'Pont Au Soleil',
  pageprops: { wikibase_item: 'Q913' },
  langlinks: [{ lang: 'zh', '*': '朝陽海港大橋' }],
  terms: { label: ['朝阳海港大桥'], alias: [term] },
}
const category = {
  pageid: 57, ns: 14, title: 'Category:' + name,
  pageprops: { wikibase_item: 'Q709' },
  terms: { label: [term] },
}
function photo(title = name, caption = name + ' over the sea.') {
  const file = title.replaceAll(' ', '_') + '.jpg'
  return {
    title: 'File:' + title + '.jpg',
    imageinfo: [{
      mime: 'image/jpeg', width: 1350, height: 900,
      thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/d/d3/' + file + '/960px-' + file,
      descriptionurl: 'https://commons.wikimedia.org/wiki/File:' + file,
      extmetadata: {
        LicenseShortName: { value: 'CC0' },
        Artist: { value: 'Jane Lee (Public Archive)' },
        ImageDescription: { value: caption },
      },
    }],
  }
}
async function subject({ pages = [article, category], redirect = { from: name, to: article.title },
  results = [photo()], indexOnly = false, negatives = false, send = {}, interrupt } = {}) {
  const events = []
  const ctrl = new AbortController()
  const received = await findAutomaticPhoto({ term, sessionId: 'local', signal: ctrl.signal }, {
    sample: () => 'test-only',
    decode: async blob => loadImage(Buffer.from(await blob.arrayBuffer())),
    request: async (op, input) => {
      if (op === 'photo-review') {
        events.push('review')
        return { scores: input.pixels.map(() => ({ photo: 28, other: negatives ? 35 : 25 })) }
      }
      return { subject: term, kind: 'place', query: name, gallery: name, exclude: [],
        localReview: randomUUID(), ...send }
    },
    fetcher: async (url) => {
      const { hostname, searchParams } = new URL(url)
      if (hostname === 'upload.wikimedia.org') {
        events.push('download')
        return new Response(pixels, { headers: { 'Content-Type': 'image/jpeg' } })
      }
      const q = searchParams.get('gsrsearch')
      if (!searchParams.has('generator')) {
        events.push('identity')
        if (searchParams.get('uselang') !== 'zh-cn' || !searchParams.get('prop')?.includes('pageterms'))
          return Response.error()
        return Response.json({ query: { pages, redirects: [redirect] } })
      }
      events.push(q || 'fallback')
      if (interrupt && q?.startsWith('intitle:')) return interrupt(ctrl)
      return Response.json({ query: { pages: (indexOnly ? q?.startsWith('intitle:') : q?.startsWith('haswbstatement:P180=')) ?
        results : [] } })
    },
  })
  return { received, events }
}
test('同一主体的地区译名和别名可互证，结构查询只用主页编号且仍逐张核对', async () => {
  const { events, received } = await subject()
  assert.equal(received?.visuallyChecked, true)
  assert.equal(received?.title, name + '.jpg')
  assert.deepEqual(events, [
    'identity',
    'haswbstatement:P180=Q913 haswbstatement:P275=Q6938433|P6216=Q19652',
    'intitle:"Aurora Harbour Bridge" filetype:bitmap haswbstatement:P275=Q6938433|P6216=Q19652',
    'intitle:"Aurora Harbour Bridge" filetype:bitmap',
    'Aurora Harbour Bridge haswbstatement:P275=Q6938433',
    'download', 'review',
  ])
})
test('分类编号、歧义、其他命中、锚点和受污染的图集名称不能取得实体身份', async () => {
  for (const options of [
    { pages: [category] },
    { pages: [{ ...article, pageprops: { ...article.pageprops, disambiguation: '' } }] },
    { pages: [{ ...article, terms: {}, title: 'Unknown' }, category] },
    { pages: [{ ...article, terms: {} }, category] },
    { pages: [{ ...article, pageprops: { wikibase_item: 'Q33|P180=Q3' } }] },
    { redirect: { from: name, to: article.title, tofragment: 'other' } },
    { send: { gallery: 'Aurora|Harbour Bridge' } },
  ]) {
    const { events, received } = await subject(options)
    assert.equal(received, null)
    assert.ok(!events.includes('download'))
    assert.ok(!events.some(s => s.includes('P180=Q709')))
  }
})
test('实体编号也不能消除标牌、结构图、错误地点、同名房屋或缺署名风险', async () => {
  const anon = photo()
  anon.imageinfo[0].extmetadata.Artist.value = ''
  for (const item of [
    photo(name, name + ' sign at the entrance.'), photo(name, name + ' cross-section.'),
    photo(name + ' House'), photo('Unrelated Tower', 'A view from ' + name + '.'),
    photo('Ocean View', 'Looking toward the ' + name), anon,
  ]) {
    const { events, received } = await subject({ results: [item] })
    assert.equal(received, null)
    assert.ok(!events.includes('download'))
  }
  const { received, events } = await subject({ negatives: true })
  assert.equal(events.at(-1), 'review')
  assert.equal(received, null)
})

test('最终不能公示的署名不占本机验图名额，也不妨碍同一来源中的合格候选', async () => {
  for (const [bad, good] of [
    [photo(name + ' 98765432'), photo(name + ' 44')],
    [photo(name + ' 52'), photo(name + ' 65')],
  ]) {
    if (bad.title.includes('52')) bad.imageinfo[0].extmetadata.Artist.value = 'Field Archive 98765432'
    const blocked = await subject({ results: [bad] })
    assert.equal(blocked.received, null)
    assert.ok(!blocked.events.includes('download') && !blocked.events.includes('review'))
    const result = await subject({ results: [bad, good] })
    assert.equal(result.events.filter(x => x === 'download').length, 1)
    assert.equal(result.received?.title, good.title.slice(5))
    assert.equal(result.received?.visuallyChecked, true)
  }
})

test('繁忙时停止后续同类检索，已核实的候选仍可在本地检查', async () => {
  const attempt = await subject({
    interrupt: () => Response.json({ error: { code: 'cirrussearch-too-busy-error' } }),
  })
  assert.equal(attempt.received?.visuallyChecked, true)
  assert.equal(attempt.events.filter(s => s.includes('haswbstatement:')).length, 2)
  assert.deepEqual(attempt.events.slice(3), ['download', 'review'])
})

test('元数据谈到同一个地方，主角却是游人、铭牌、模型、部件或工地时不取图', async () => {
  const subjects = [
    [name + ' 21', 'A bronze plaque marking the anniversary of ' + name],
    ['Visitors in front of ' + name, 'Visitors stand in front of ' + name + ' at sunset'],
    ['Friends near ' + name, 'A group of people posing with ' + name],
    [name, 'An artist impression of ' + name],
    [name, 'A close-up of a rivet from ' + name],
    [name, 'The restored deck of ' + name + ' during construction'],
    [name, 'Model under glass depicting ' + name],
    [name, '桥旁的铭牌 ' + name],
  ]
  for (const [label, note] of subjects) {
    const trial = await subject({results:[photo(label, note)]})
    assert.equal(trial.events.includes('download'), false, note)
    assert.equal(trial.received, null)
  }
  const alternatives = await subject({ results: [
    photo(name, 'A tour group at ' + name),
    photo(name + ' 31', name + ' in the evening.'),
  ] })
  assert.equal(alternatives.received?.title, name + ' 31.jpg')
  assert.equal(alternatives.events.filter(x=>x==='download').length, 1)
})

test('公开图库明确跳转后的本地标题只能在同一实体的图名和图注互证时使用',async()=>{
  const heading='Pont Aurora Harbour'
  const pages=[{...article,title:heading}]
  const redirect={from:name,to:heading}
  const valid=photo(heading+' 01','Le '+heading+' au lever du soleil.')
  const ok=await subject({pages,redirect,results:[valid]})
  assert.equal(ok.received?.title,heading+' 01.jpg')
  assert.ok(ok.events.every(e=>!e.includes(heading)))
  for(const invalid of [
    {redirect:{...redirect,tofragment:'X'}},
    {redirect:{from:'Random Gallery',to:heading}},
    {pages:[{...pages[0],pageprops:{wikibase_item:'Q0'}}]},
    {pages:[{...pages[0],terms:{},langlinks:[]}]},
    {pages:[{...pages[0],pageprops:{wikibase_item:'Q34',disambiguation:''}}]},
    {results:[photo(heading+' Museum','Le '+heading)]},
    {results:[photo(heading,'Autre port une peinture.')]},
    {results:[photo(heading,'A tourist at '+heading)]},
    {results:[photo(heading+' 123456789','Le '+heading)]},
    {send:{query:name+' Midlands'}},
  ]){
    const r=await subject({pages,redirect,results:[valid],...invalid})
    assert.ok(!r.received)
    assert.ok(!r.events.includes('download'))
  }
})

test('翻译附带的地域词不应吞掉主条目、标题、图注三者一致的全称', async () => {
  const send = { query: name + ' Sand Coast' }
  const options = { indexOnly: true, send }
  const yes = await subject(options)
  assert.equal(yes.received?.title, name + '.jpg')
  assert.equal(yes.events.filter(e => e === 'download').length, 1)
  const alias = { ...article, terms: { label: ['海港大桥'] }, langlinks: [] }
  for (const invalid of [
    { pages: [alias, category] },
    { pages: [{ ...category, langlinks: [{ lang: 'zh', '*': term }] }] },
    { pages: [{ ...article, pageprops: { ...article.pageprops, disambiguation: '' } }] },
    { pages: [{ ...article, pageprops: { wikibase_item: 'Q0' } }] },
    { results: [photo(name, 'Under repair, closed for visitors.')] },
    { results: [photo(name + ' Cafe', name + ' Cafe in West Bay.')] },
    { results: [photo(name, 'Museum exhibits.')] },
    { send: { ...send, exclude: ['sea'] } },
  ]) {
    const bad = await subject({ ...options, ...invalid })
    assert.equal(bad.received, null)
    assert.ok(!bad.events.includes('download'))
  }
})

test('元数据已知过扁或过高不能挤掉正常图，解码仍核对像素', async () => {
  for (const [width, height] of [[540, 319], [539, 320], [1281, 720], [700, 1921]]) {
    const bad = [1, 2, 3].map(n => photo(name + ' ' + n))
    for (const item of bad)
      Object.assign(item.imageinfo[0], { thumbwidth: width, thumbheight: height })
    const { events, received } = await subject({ results: [...bad, photo(name + ' 4')] })
    assert.equal(received?.title, name + ' 4.jpg')
    assert.equal(events.filter(x => x === 'download').length, 1)
  }
})

test('标题重试仍遵守整条公开证据，重定向锚点、地区冲突和移除署名均拒绝', async () => {
  const send = { query: name + ' Sand Coast' }
  const options = { indexOnly: true, send }
  const exact = await subject(options)
  assert.equal(exact.received?.title, name + '.jpg')
  assert.equal(exact.events.filter(e => e === 'download').length, 1)
  const extra = (change) => {
    const row = photo()
    change(row.imageinfo[0])
    return { results: [row] }
  }
  for (const invalid of [
    { redirect: { from: name, to: article.title, tofragment: 'Construction' } },
    { pages: [{ ...article, ns: 14, title: 'Category:' + name }] },
    { pages: [{ ...article, terms: { alias: ['北方' + term] }, langlinks: [] }] },
    { pages: [{ ...article, terms: { alias: [term + '旧桥'] }, langlinks: [] }] },
    { pages: [{ ...article, title: 'Mismatched Name' }] },
    { pages: [{ ...article, pageprops: { wikibase_item: 'Q1#part' } }] },
    { results: [photo(name + ' Shopping Centre', name + ' Shopping Centre, Sand Coast.')] },
    { results: [photo(name, 'Replica of ' + name + ' over the sea.')] },
    extra(info => { info.extmetadata.Artist.value = '' }),
    extra(info => { info.extmetadata.LicenseShortName.value = 'All rights reserved' }),
    extra(info => { info.thumburl = info.thumburl.replace('/960px-', '/960px-copy-') }),
    extra(info => { info.descriptionurl += '#unrelated' }),
    extra(info => { info.thumbheight = 0 }),
  ]) {
    const x = await subject({ ...options, ...invalid })
    assert.equal(x.received, null)
    assert.equal(x.events.includes('download'), false)
  }
})

test('下载资格由最终解码兜底，声明刚在边界上的缩略图仍须验证', async () => {
  for (const [thumbwidth, thumbheight] of [[540, 320], [1280, 1920]]) {
    const row = photo()
    Object.assign(row.imageinfo[0], { thumbwidth, thumbheight })
    const actual = await subject({ results: [row] })
    assert.equal(actual.received?.title, name + '.jpg')
    assert.equal(actual.events.filter(e => e === 'download').length, 1)
    assert.equal(actual.events.filter(e => e === 'review').length, 1)
  }
})

test('附加元数据查询超时保留已核验结果，撤权、显式中止与限流不会再发出下载', async () => {
  for (const interrupt of [() => { throw new DOMException('timeout', 'TimeoutError') },
    () => { throw new TypeError('network error') }]) {
    const prior = await subject({ interrupt })
    assert.equal(prior.received?.visuallyChecked, true)
    assert.deepEqual(prior.events.slice(3), ['download', 'review'])
  }
  for (const interrupt of [
    c => { c.abort(); throw new DOMException('stop', 'AbortError') },
    () => Response.json({ error: { code: 'ratelimited' } }),
  ]) {
    const blocked = await subject({ interrupt })
    assert.equal(blocked.received, null)
    assert.equal(blocked.events.length, 3)
  }
  assert.deepEqual((await subject()).events, [])
})
