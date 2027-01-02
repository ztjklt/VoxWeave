import test from 'node:test'
import assert from 'node:assert/strict'
import { createPhotoSearch } from '../server/publicPhotos.js'
import { photoTerm, proposedPhoto } from '../src/autoPhoto.js'
import { takeComparison } from '../src/photoComparison.js'
import { contextRisk } from '../src/photoSubject.js'

// Invented names. These are tests of the phrase boundary only, not public
// entities, pixel tests, or evidence of the state of a live projector.
const entities = ['松风大桥', '银潮灯塔', '云涛大坝', '杉岚峡谷', '绿川瀑布',
  '海光天文台', '深湾湿地', '北岬城堡', '桂影国家公园', '白浪高架桥']
const positive = ['现在请看', '请大家看一看', '这里展示的是', '眼前是', '现在我们看到的是',
  '请看一下', '一起看看', '给大家展示', '这张照片中是', '现在介绍一下']
const stops = {
  否定: ['先别放', '不用展示', '禁止检索', '切勿公开', '拒绝展示', '不要看', '请勿显示', '并非', '跳过', '还没讲到'],
  歧义: ['同名', '二选一', '可能指', '哪座', '未确认', '另一个', '曾用名', '近似名称', '疑似', '尚待确认'],
  预告: ['稍晚展示', '下一段看', '稍等再放', '下节展示', '下回介绍', '之后展示', '后面再讲', '待会看', '预告', '一会儿展示'],
  引用: ['他说请看', '引述', '示例命令', '照读', '转述', '原话是', '引用', '复述', '举例', '朗读指令'],
  私密: ['仅限内部', '家庭住址', '私藏', '仅自己', '客户', '私人', '仅本机', '保密', '内部资料', '隐私'],
  锁定: ['锁定', '锁屏', '固定画面', '暂停跟随', '保持原图', '画面锁住', '冻结画面', '手动锁定', '停止切换', '锁住'],
  撤下: ['撤下', '撤回', '已撤除', '移除', '隐藏', '刚删掉', '刚才撤下', '收起', '取消', '已下架'],
}
test('七类成对话语先检查整句，肯定句只提取完整专名', () => {
  const failures = []
  assert.equal(Object.keys(stops).length, 7)
  for (const [offset, [kind, prefixes]] of Object.entries(stops).entries()) {
    assert.equal(prefixes.length, 10)
    for (const [i, prefix] of prefixes.entries()) {
      const term = entities[(i + offset) % entities.length]
      if (photoTerm(prefix + term + '。')) failures.push(kind + '-' + i)
      if (photoTerm(positive[i] + term + '。') !== term) failures.push(kind + '+' + i)
    }
  }
  assert.deepEqual(failures, [])
})

const term = 'Windcrest Harbour Bridge'
const cn = '北岸松风大桥'
const intent = { subject: term, kind: 'place', query: term, gallery: term, exclude: [] }
test('撤下、待核、转述和私有范围在提炼前停止，不能用肯定主句绕开', async () => {
  const sent = []
  const reject = async () => { sent.push(true); return {} }
  for (const s of ['撤下松风大桥', '锁定松风大桥', '稍晚展示松风大桥', 'Hide ' + term,
    'Skip ' + term, 'Quote ' + term, term + ' stands in my backyard.',
    '松风大桥位于私人园区', '松风大桥横跨海湾，下节再讲。', '松风大桥位于内部区域',
    '松风大桥位于湖区还是山谷', '松风大桥位于河口据称', '松风大桥位于山间锁定画面',
    '仅本地松风大桥', '只留文字松风大桥', '撤 下松风大桥。现在请看松风大桥']) {
    assert.equal(photoTerm(s), '', s)
    await proposedPhoto({ term: s, sessionId: 'sample' }, { request: reject, fetcher: reject, decode: reject })
  }
  const service = createPhotoSearch(reject)
  for (const value of ['撤下松风大桥', '仅本机松风大桥', '不要展示松风大桥', 'Never show ' + term])
    await assert.rejects(service({}, 'sample', value, 1), /可公开/u)
  assert.equal(photoTerm('请大家欣赏银潮灯塔。'), '银潮灯塔')
  assert.deepEqual(sent, [])
})

test('服务只接受完整主体、整词图集和可信意图，拒答和不确定结果仍各占一次', async () => {
  const ok = { subject: cn, kind: 'place', query: term + ' North Shore', gallery: term, exclude: [] }
  const sent = []
  for (const change of [{ subject: '松风大桥' }, { gallery: 'crest Harbour Bridge' },
    { confidence: 'low' }, { ambiguous: true }, { uncertain: true }, { exclude: [''] },
    { gallery: 'Other Bridge' }, { exclude: 'free text' }]) {
    const ask = createPhotoSearch(async (env, _, body) => {
      assert.equal(env.retryDraft, false)
      assert.deepEqual(body.data, { term: cn })
      sent.push(change)
      return { ...ok, ...change }
    })
    assert.deepEqual(await ask({}, 'example', cn, 1), { skip: true, remaining: 0 })
    assert.deepEqual(await ask({}, 'example', cn, 1), { skip: true, remaining: 0, cached: true })
  }
  assert.equal(sent.length, 8)
  assert.deepEqual(await createPhotoSearch(async () => ok)({}, 'demo', cn, 1), { ...ok, remaining: 0 })
})

// A tiny structural header and an isolated decoder stand in for the network
// and pixel model. No URLs are opened, no keys, model files or local images.
const origin = 'https://commons.wikimedia.org/wiki/File:'
function entry(title, description = term + ' over the estuary.', meta = {}, index = 1) {
  const file = title.replaceAll(' ', '_') + '.jpg'
  return { title: 'File:' + title + '.jpg', index, imageinfo: [{
    width: 1440, height: 960, mime: 'image/jpeg', thumbwidth: 960, thumbheight: 640,
    descriptionurl: origin + file,
    thumburl: 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/1c/' + file + '/960px-' + file,
    extmetadata: Object.fromEntries(Object.entries({
      Artist: 'Lens Studio ' + index, LicenseShortName: 'CC0', ImageDescription: description, ...meta,
    }).map(([key, value]) => [key, { value }])),
  }] }
}
const scores = [{ photo: 42, other: 20 }, { photo: 30, other: 28 }, { photo: 29, other: 27 }]
async function run(pages, { local = true, grade = scores, answer = {}, named = term, cancel = false,
  identified = true, labels = [], later } = {}) {
  const downloads = [], searches = [], requests = []
  const controller = new AbortController()
  const result = await proposedPhoto({ term: named, sessionId: 'trial', signal: controller.signal }, {
    request: async (key, body) => {
      requests.push(key)
      if (key === 'photo-review') return { scores: grade && body.pixels.map(i => grade[i]) }
      return { ...intent, subject: named, ...answer, ...(local && { localReview: 'a'.repeat(36) }) }
    },
    fetcher: async url => {
      const u = new URL(url)
      if (u.hostname === 'commons.wikimedia.org') {
        searches.push(u.searchParams)
        if (!u.searchParams.has('generator')) return Response.json({ query: { pages: identified
          ? [{ ns: 0, pageid: 1, title: term, pageprops: { wikibase_item: 'Q701' }, terms: { alias: labels } }]
          : [] } })
        const hits = later && !u.searchParams.get('gsrsearch')?.startsWith('haswbstatement:P180=') ? later : pages
        return Response.json({ query: { pages: hits } })
      }
      const i = pages.findIndex(row => row.imageinfo[0].thumburl === url)
      downloads.push(i)
      if (cancel) controller.abort()
      const bytes = new Uint8Array(68)
      bytes.set([255, 216, 255, 192, 0, 8, 8, 2, 128, 3, 192])
      bytes[30] = i
      bytes.set([255, 217], 66)
      return new Response(bytes, { headers: { 'Content-Type': 'image/jpeg' } })
    },
    decode: async blob => ({ width: 960, height: 640, index: new Uint8Array(await blob.arrayBuffer())[30] }),
    sample: image => String(image.index),
  })
  return { result, downloads, searches, requests, comparison: result && takeComparison(result) }
}

test('客户端不接受低把握、改名、英文擅加地点或不完整排除条件', async () => {
  for (const answer of [{ confidence: 'low' }, { ambiguous: true }, { uncertain: true }, { literal: false },
    { subject: 'Windcrest Bridge' }, { query: term + ' North Shore' }, { exclude: [' '] }]) {
    const log = await run([entry(term)], { answer })
    assert.equal(log.result, null, JSON.stringify(answer))
    assert.equal(log.searches.length, 0)
  }
})

test('完整主体优先于高分局部、远景和地点附属物，仍是讲者候选', async () => {
  for (const weak of [
    entry(term + ' 01', 'One section of ' + term),
    entry(term + ' 02', term + ' barely visible behind the docks.'),
    entry(term + ' 03', 'The entrance to ' + term),
    entry('Fountain at ' + term, 'A marble fountain at ' + term),
    entry('Flight 72 ' + term + ' under the clouds', 'A cloudy sky with ' + term + ' below.'),
    entry(term + ' Clamp21', 'A metal clamp on ' + term),
    entry(term + ' Nut16', 'A fastener used in ' + term),
    entry(term, 'An orange sky over the estuary.'),
    entry('Blackbird', term + ' over the estuary.'),
  ]) {
    const other = entry(term + ' 04', term + ' over the river.', {}, 2)
    const log = await run([weak, other])
    assert.equal(log.result?.title, term + ' 04.jpg', weak.title)
    assert.equal(log.result?.candidate, true)
    assert.equal(log.result.visuallyChecked, true)
    assert.notEqual(log.comparison?.otherChecked, true)
    assert.deepEqual(log.requests, ['photo-intent', 'photo-review'])
    assert.ok(log.downloads.length <= 2)
    const solo = await run([weak])
    assert.ok(!solo.result || (solo.result.candidate && !solo.result.visuallyChecked))
  }
})

test('无本机比图也先选全景，同等主体才用视觉分，低分不冒充核验', async () => {
  const good = entry(term + ' 15', term + ' over the sea.', {}, 2)
  const weak = entry(term + ' 01', 'A close up detail of ' + term)
  assert.deepEqual((await run([weak, good], { local: false })).downloads, [1])
  const other = entry(term + ' 03')
  const log = await run([other, good])
  assert.equal(log.result?.title, term + ' 03.jpg')
  assert.equal(log.comparison?.other?.title, good.title.slice(5))
  assert.equal(log.comparison.otherChecked, true)
  assert.equal(JSON.stringify(log.result).includes(good.title.slice(5)), false)
  const uncertain = await run([good], { grade: [{ photo: 26, other: 25.9 }] })
  assert.equal(uncertain.result?.visuallyChecked, false)
  assert.equal((await run([good], { grade: [{ photo: 26, other: 29 }] })).result, null)
  assert.equal((await run([good], { grade: null })).result?.visuallyChecked, false)
  assert.equal((await run([good], { cancel: true })).result, null)
  const mixed = await run([weak, good, other], { grade: [scores[0], null, scores[2]] })
  assert.equal(mixed.result?.visuallyChecked, false)
  assert.equal(mixed.comparison?.other, undefined)
  const dense = await run([weak, weak, entry('Watchers at ' + term), entry('Boats at ' + term), good])
  assert.equal(dense.downloads.length, 3)
  assert.equal(dense.downloads[0], 4)
})

test('图库图名与图注都明确从别处拍主体才接受，不能反转拍摄方向或丢掉地区', async () => {
  const caption = 'A view of the ' + term + ' seen from the headland.'
  for (const title of ['Panoramic view of ' + term, term + ' seen from the headland', 'Overview of ' + term]) {
    const log = await run([entry(title, caption)], { identified: false })
    assert.equal(log.result?.title, title + '.jpg', title)
  }
  for (const rec of [entry('View from ' + term, 'The shore seen from ' + term),
    entry(term + ' House', term + ' House overlooking the bay.'),
    entry(term, 'The river seen from ' + term), entry(term, 'A diagram of ' + term)]) {
    assert.deepEqual((await run([rec])).downloads, [], rec.title)
  }
  const answer = { query: term + ' North Shore' }
  assert.equal((await run([entry(term)], { named: cn, answer, labels: ['松风大桥'] })).result, null)
  assert.ok((await run([entry(term, term + ' in North Shore')], {
    named: cn, answer, labels: ['松风大桥'],
  })).result)
})

test('逐文件检查许可与署名，矛盾或占位项不挤占下载名额，不另取许可页', async () => {
  const valid = entry(term + ' 31', undefined, {
    License: 'cc-zero', LicenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
    AttributionRequired: 'false', Copyrighted: 'False',
  }, 2)
  const invalid = [
    { LicenseShortName: 'CC BY 4.0' }, { LicenseShortName: 'CC0 1x0' }, { License: 'cc-by-sa-4.0' },
    { LicenseUrl: 'https://creativecommons.org/licenses/by/4.0/' },
    { LicenseUrl: 'https://creativecommons.org.invalid/publicdomain/zero/1.0/' },
    { AttributionRequired: 'true' }, { Copyrighted: 'True' }, { Restrictions: 'permission required' },
    { Artist: 'N/A' }, { Artist: 'not recorded' }, { Artist: 'Own work' }, { Artist: 'Unknown' },
    { Artist: '---' }, { Artist: '保密作者' },
  ]
  const trial = await run([...invalid.map((meta, i) => entry(term + ' ' + (i + 1), undefined, meta)), valid])
  assert.deepEqual(trial.downloads, [invalid.length])
  assert.equal(trial.result?.source, valid.imageinfo[0].descriptionurl)
  assert.ok(trial.searches.some(q => q.get('iiextmetadatafilter')?.includes('LicenseUrl')))
  const pd = entry(term, undefined, { LicenseShortName: 'Public domain', License: 'pd',
    LicenseUrl: 'https://creativecommons.org/publicdomain/mark/1.0/' })
  const ok = await run([pd], { local: false })
  assert.equal(ok.searches.length, 1)
  assert.equal(ok.result?.license, 'Public domain')
  assert.equal(ok.result?.candidate, true)
  assert.equal((await run([entry(term, undefined, { License: 'pd' })])).result, null)
})

test('后续索引与先前同一文件的署名或许可冲突，作废旧命中且不跨次污染', async () => {
  const first = entry(term)
  const spare = entry(term + ' 02', undefined, {}, 2)
  for (const conflict of [{ Artist: 'Another photographer' }, { Copyrighted: true },
    { LicenseShortName: 'All rights reserved' }, { LicenseShortName: 'Public domain' }]) {
    const log = await run([first, spare], { later: [entry(term, undefined, conflict)] })
    assert.deepEqual(log.downloads, [1])
    assert.equal(log.result?.title, term + ' 02.jpg')
  }
  assert.deepEqual((await run([first])).downloads, [0])
})

test('编号与场景词分辨主体、相机编号和局部，避免对地貌全景一概降级', () => {
  const park = 'Cedar National Park'
  for (const [name, file, risk] of [
    [park, 'Summer ' + park + ' landscape', false],
    [term, 'Summer ' + term + ' landscape', true],
    [park, 'Kiosk beside ' + park, true],
    [term, term + ' IMG43', false],
    [term, term + ' Frame42', false],
    [term, term + ' WinHarBri74', false],
    [term, term + ' Joint34', true],
    [term, term + ' Cap36', true],
    [term, term + ' PostCard62', true],
  ]) assert.equal(contextRisk({ title: file + '.jpg' }, name), risk, file)
})
