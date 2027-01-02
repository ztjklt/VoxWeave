import test from 'node:test'
import assert from 'node:assert/strict'
import { initialIllustration, photoChoice, photoModeLabel } from '../src/artProvider.js'
import { openingFields } from '../src/launchReview.js'

function preview(startFill, prepared = false) {
  const options = { startFill }
  if (prepared) options.desk = { presentation: { sections: [], cards: [] } }
  return openingFields({ options, prepared, hints: '', exceeded: [] }, { speech: 'local', writer: 'excerpt' })
}

test('新场已有实景服务时默认自动，缺少服务不能靠模式开启检索', () => {
  const fresh = initialIllustration(['deepseek'], null)
  assert.deepEqual(photoChoice(fresh), { photos: true, photoMode: 'auto' })
  assert.equal(fresh.artGrant, null)
  for (const services of [[], ['gemini'], ['openai']]) {
    const off = initialIllustration(services, null)
    assert.equal(off.photos, false)
    assert.equal(off.photoMode, undefined)
  }
})

test('即兴和文档的开场检查都保留明确的自动或手选，不把模式当作授权', () => {
  for (const prepared of [false, true]) {
    for (const photoMode of ['auto', 'manual']) {
      const enabled = Object.freeze({ photos: true, photoMode, photoLimit: 3 })
      const fields = preview(enabled, prepared)
      assert.equal(fields.photos, true)
      assert.equal(fields.photoMode, photoMode)
      assert.equal(enabled.photoLimit, 3)
    }
    for (const photos of [false, undefined, 1, 'true']) {
      const fields = preview({ photos, photoMode: 'auto', grant: { provider: 'gemini' } }, prepared)
      assert.equal(fields.photos, false)
      assert.equal(fields.photoMode, undefined)
      assert.equal(fields.drawing, 'gemini')
    }
  }
})

test('旧场和未知标志均保留逐图手选，关闭后不留自动标志', () => {
  for (const photoMode of [undefined, null, 'AUTO', true, 'manual']) {
    const old = Object.freeze({ photos: true, photoMode })
    assert.deepEqual(photoChoice(old), { photos: true, photoMode: 'manual' })
    assert.equal(preview(old).photoMode, 'manual')
    assert.equal(photoModeLabel(photoMode), '手选后上屏')
  }
  assert.equal(photoModeLabel('auto'), '自动上屏')
  for (const value of [undefined, null, false, { photoMode: 'auto' }, { photos: false, photoMode: 'auto' }]) {
    assert.deepEqual(photoChoice(value), { photos: false })
  }
})

test('实景设置不带出文档、作业或计次内容，手选不会成为下一场默认', () => {
  const first = initialIllustration(['deepseek'], null)
  const manual = photoChoice({ ...first, photoMode: 'manual', photoLimit: 1, photoJobs: [{}], cards: [{}] })
  assert.deepEqual(manual, { photos: true, photoMode: 'manual' })
  assert.equal(initialIllustration(['deepseek'], null).photoMode, 'auto')
})
