import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { photoTerm, findAutomaticPhoto } from '../src/autoPhoto.js'

const name = 'Golden Gate Bridge'
const filename = 'Golden_Gate_Bridge.jpg'
const ref = 'https://commons.wikimedia.org/wiki/File:' + filename
const preview = 'https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/' + filename + '/960px-' + filename
const jpeg = createCanvas(960, 650).toBuffer('image/jpeg')
const decode = async (blob) => loadImage(Buffer.from(await blob.arrayBuffer()))
function fixture(opts = {}) {
  const logs = []
  const controller = new AbortController()
  const term = opts.term ?? name
  const run = () =>
    findAutomaticPhoto(
      { term, sessionId: 'example', signal: controller.signal },
      {
        request: async (action, body, signal) => {
          logs.push({ action, body })
          if (opts.abort === 'intent') controller.abort()
          if (opts.offline) throw Error('offline')
          return { subject: term, kind: 'place', query: name, exclude: [], ...opts.intent }
        },
        fetcher: async (url, options) => {
          logs.push({ url, options })
          if (url.startsWith('https://commons.wikimedia.org/w/api.php?')) {
            const jpg = {
              title: 'File:' + (opts.title || name + '.jpg'),
              imageinfo: [
                {
                  width: 1600,
                  height: 1080,
                  mime: 'image/jpeg',
                  thumburl: opts.preview ?? preview,
                  descriptionurl: opts.ref ?? ref,
                  extmetadata: {
                    LicenseShortName: { value: opts.license ?? 'CC0' },
                    Artist: { value: opts.author ?? 'Example Photographer' },
                    ImageDescription: { value: opts.description ?? 'Golden Gate Bridge over the bay.' },
                  },
                },
              ],
            }
            if (opts.abort === 'search') controller.abort()
            return Response.json({ query: { pages: { 1: jpg } } })
          }
          if (opts.abort === 'download') controller.abort()
          return new Response(opts.bytes ?? jpeg, {
            headers: { 'Content-Type': opts.mime ?? 'image/jpeg', ...opts.headers },
          })
        },
        decode: opts.decode ?? decode,
      },
    )
  return { run, logs, controller }
}
test('only a named landmark or object crosses the boundary', () => {
  assert.equal(photoTerm('现在请看 Golden Gate Bridge。'), name)
  assert.equal(photoTerm('这里是哈勃空间望远镜。'), '哈勃空间望远镜')
  assert.equal(photoTerm('请看巴黎埃菲尔铁塔。'), '巴黎埃菲尔铁塔')
  for (const x of [
    '这座大桥',
    '某地大桥',
    '大桥',
    '先别看巴黎埃菲尔铁塔',
    '请看地址长江大桥',
    '王老师',
    '我家的大桥',
    '北方大学天文望远镜',
    '这是产品截图',
    '私下说旧金山金门大桥',
    'Golden Gate Bridge?',
    '介绍 Tessa Tower 2.0',
    'Old Tower',
    '需要展示巴黎埃菲尔铁塔吗？',
    '先展示图片，稍后再看金门大桥。',
    '新闻材料',
  ])
    assert.equal(photoTerm(x), '', x)
})
test('real JPEG bytes via simulated intent and Commons. No transcript, author or bearer credentials on lookup', async () => {
  const { run, logs } = fixture()
  const item = await run()
  assert.deepEqual(item, {
    src: 'data:image/jpeg;base64,' + jpeg.toString('base64'),
    title: name + '.jpg',
    source: ref,
    author: 'Example Photographer',
    license: 'CC0',
    credit: 'Wikimedia Commons · Example Photographer · CC0',
  })
  assert.deepEqual(logs[0], {
    action: 'photo-intent',
    body: { term: name, sessionId: 'example', approved: true },
  })
  assert.equal(logs.length, 3)
  for (const x of logs.slice(1)) {
    assert.equal(x.options.credentials, 'omit')
    assert.equal(x.options.redirect, 'error')
    assert.equal(x.options.referrerPolicy, 'no-referrer')
    assert.equal(x.options.signal.aborted, false)
  }
  assert.equal(logs[2].url, preview)
  const bilingual = fixture({
    term: '旧金山金门大桥',
    description: 'Golden Gate Bridge, 旧金山金门大桥',
    license: 'Public domain',
  })
  assert.equal((await bilingual.run())?.license, 'Public domain')
})
test('declines ambiguous names, model substitutions, missing attribution, untrusted links and private text', async () => {
  for (const options of [
    { term: '请看 Golden Gate Bridge' },
    { term: '旧金山金门大桥' },
    { intent: { query: 'Golden Gate' } },
    { intent: { skip: true } },
    { intent: { query: 'Tower Bridge' } },
    { intent: { subject: 'Bridge' } },
    { intent: { kind: 'person' } },
    { intent: { exclude: ['bay'] } },
    { description: 'Golden Gate Bridge replica.' },
    { description: 'Unrelated bay' },
    { description: '' },
    { description: 'Golden Gate Bridge version II' },
    { title: 'Golden Gate Bridge House.jpg' },
    { ref: ref + '?id=1' },
    { ref: ref.replace('Golden', 'Copper') },
    { ref: ref.replace('.org/', '.org.example/') },
    { preview: preview.replace('a/ab/', '../') },
    { preview: preview.replace('Golden', 'Copper') },
    { preview: preview.replace('upload.', 'upload.bad.') },
    { license: 'CC BY-SA 4.0' },
    { license: '' },
    { author: 'Anonymous' },
    { author: 'https://example.org' },
    { author: '' },
    { offline: true },
  ]) {
    const { run, logs } = fixture(options)
    assert.equal(await run(), null, JSON.stringify(options))
    assert.ok(logs.every((x) => !x.url || x.url.startsWith('https://commons.wikimedia.org/w/api.php?')))
    if (options.term?.startsWith('请看')) assert.equal(logs.length, 0)
  }
})
test('rejects malformed, mismatched, oversized or undecodable payloads and cancelled work', async () => {
  for (const opts of [
    { mime: 'image/png' },
    { mime: 'text/html' },
    { bytes: 'not a jpeg' },
    { bytes: createCanvas(100, 80).toBuffer('image/jpeg') },
    { bytes: new Uint8Array(4 * 1024 * 1024 + 1) },
    { headers: { 'Content-Length': '9900000' } },
    {
      decode: async () => {
        throw Error('corrupt')
      },
    },
    { abort: 'intent' },
    { abort: 'search' },
    { abort: 'download' },
  ])
    assert.equal(await fixture(opts).run(), null)
  const { controller, run, logs } = fixture()
  controller.abort()
  assert.equal(await run(), null)
  assert.equal(logs.length, 0)
})

test('compact Commons title and a numbered file require a separate matching location in the caption', async () => {
  // Commons page 213628, metadata retrieved 2026-12-28. The image bytes
  // remain a locally generated test raster; the test does not fetch a file.
  const term = '旧金山金门大桥'
  assert.equal(photoTerm('我们在介绍旧金山金门大桥的结构。'), term)
  const title = 'GoldenGateBridge1.jpg'
  const options = {
    term,
    title,
    license: 'Public domain',
    author: 'Jon Sullivan',
    ref: ref.replace(filename, title),
    preview:
      'https://thumb.wikimedia.org/wikipedia/commons/thumb/f/f8/GoldenGateBridge1.jpg/960px-GoldenGateBridge1.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail',
    description: 'The Golden Gate Bridge and Fort Point in San Francisco.',
    intent: {
      gallery: 'Golden Gate Bridge',
      query: 'Golden Gate Bridge San Francisco',
      exclude: ['Golden Gate Park'],
    },
  }
  const sample = fixture(options)
  assert.equal((await sample.run())?.title, title)
  assert.equal(sample.logs.at(-1).url, options.preview.split('?')[0])
  assert.equal(await fixture({ ...options, preview: options.preview + '&target=attacker' }).run(), null)
  for (const description of [
    'Golden Gate Bridge',
    'Model of Golden Gate Bridge in San Francisco',
    'San Francisco and a different bridge',
  ])
    assert.equal(await fixture({ ...options, description }).run(), null)
})

test('实景主语可以跟随物理描述，地点通名与活动句不会变成外发的专名', () => {
  for (const [line, expected] of [
    ['北岭国家公园位于群山之中。', '北岭国家公园'],
    ['现在看到的是晨光海港大桥，横跨蓝色海湾。', '晨光海港大桥'],
    ['Newcastle Bridge spans the river.', 'Newcastle Bridge'],
    ['Here is Lake Victoria.', 'Lake Victoria'],
    ['这里是深空科学探测器。', '深空科学探测器'],
  ]) assert.equal(photoTerm(line), expected, line)
  for (const line of [
    '白鹭飞过湿地', '旅人穿越沙漠', '游客走过大桥', '航船驶过海湾',
    '这是某座教堂', '在山上画一座城堡', '画面里是一艘飞船',
    '长桥位于我家的小区里', '我们先去海湾', '哥哥喜欢沙漠',
    '晨光大桥横跨海湾，我说错了。', '明天介绍晨光大桥',
    'Our Private Island', 'My Green Valley', 'Someone Visiting River',
  ]) assert.equal(photoTerm(line), '', line)
})
