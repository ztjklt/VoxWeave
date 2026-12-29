import test from 'node:test'
import assert from 'node:assert/strict'
import { drawingOffer, initialIllustration } from '../src/artProvider.js'
import { routeDefaults } from '../src/ai.js'
import { fillUsage, remainingImages, unlimited, validImageLimit } from '../src/imageLimits.js'
import { fillAccess } from '../src/engine/canvasFill.js'
import { launchArt, initialArtLimit } from '../src/presentation.js'
import { createPhotoSearch } from '../server/publicPhotos.js'
import { presets } from '../server/setupGuide.js'

test('新场按服务默认启用 Gemini 和 DeepSeek，不转用其他生图服务', () => {
  const services = ['gemini', 'deepseek', 'openai']
  const offer = drawingOffer(services, routeDefaults)
  const status = { gemini: true, deepseek: true, openai: true }
  assert.equal(presets(status)[0].routes.art, 'gemini')
  assert.equal(offer.provider, 'gemini')
  const choice = initialIllustration(services, offer)
  const launch = launchArt(choice, true)
  assert.equal(initialArtLimit(launch, {}, launch.startArtLimit), unlimited)
  assert.equal(initialArtLimit({ ...launch, id: 'saved' }, {}, unlimited), 0)
  assert.equal(initialArtLimit({ ...launch, showcase: true }, {}, unlimited), 0)
  assert.equal(choice.photos, true)
  assert.equal(choice.photoLimit, unlimited)
  assert.equal(initialIllustration([], null).photos, false)
  assert.equal(initialIllustration([], null).artLimit, 0)
  const other = initialIllustration(services, { ...offer, provider: 'openai' })
  assert.equal(other.artGrant, null)
  assert.equal(other.photos, true)
  assert.equal(initialIllustration(['gemini'], offer).photos, false)
})

test('允许任意正整数，不限次数和关闭明确分开，异常输入不放行', () => {
  const grant = { provider: 'gemini', status: { gemini: true } }
  for (const n of [1, 4, 7, 39, 1000, unlimited]) {
    assert.equal(validImageLimit(n), true)
    const enabled = fillAccess({ grant, limit: n, photos: true, photoLimit: n })
    assert.equal(enabled.artLimit, n)
    assert.equal(enabled.canvasFill.photoLimit, n)
    assert.equal(initialArtLimit({ autoArt: true, artGrant: grant }, {}, n), n)
    assert.equal(remainingImages(n, 8), n === unlimited ? Infinity : Math.max(0, n - 8))
    assert.doesNotMatch(fillUsage(enabled), /NaN|Infinity|unlimited|undefined/)
  }
  for (const n of [null, 0, -1, 1.25, NaN, Infinity, 2 ** 53, '6', '', true]) {
    assert.equal(validImageLimit(n), false)
    assert.equal(fillAccess({ grant, limit: n, photos: true, photoLimit: n }).canvasFill, null)
    assert.equal(remainingImages(n, 0), 0)
  }
  assert.equal(fillAccess(null).canvasFill, null)
})

test('实景服务默认不限次，切换上限不清空已用次数，命中缓存不会重复付费', async () => {
  const terms = ['江边', '山林', '沙滩', '海岸', '河流', '隧道', '水库', '草原']
  const calls = []
  const search = createPhotoSearch(async (_, provider, { data }) => {
    assert.equal(provider, 'deepseek')
    calls.push(data)
    return {}
  })
  for (const term of terms) assert.equal((await search({}, 'demo', term)).remaining, null)
  assert.equal((await search({}, 'demo', terms[0], 8)).cached, true)
  await assert.rejects(search({}, 'demo', '公园', 8), /上限/)
  assert.equal((await search({}, 'demo', '公园', 9)).remaining, 0)
  assert.equal((await search({}, 'demo', '花园', unlimited)).remaining, null)
  for (const limit of [-1, 0, 0.5, '5', null]) await assert.rejects(search({}, 'demo', '山谷', limit), /上限/)
  assert.deepEqual(
    calls,
    [...terms, '公园', '花园'].map((term) => ({ term })),
  )
})
