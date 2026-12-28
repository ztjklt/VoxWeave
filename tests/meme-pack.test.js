import test from 'node:test'
import assert from 'node:assert/strict'
import { memeCatalogue, memeFrames } from '../src/memeArt.js'
import { resolveAsset, rulePlan } from '../server/animation.js'
import { animationStatus } from '../server/setupGuide.js'

const conceptFor = (subject) => ({
  scene: 'concept',
  motion: 'connect',
  subjects: [subject],
  emphasis: subject,
  duration: 2.4,
})
const trend = { scene: 'trend', motion: 'rise', subjects: ['9.3%'], emphasis: '9.3%', duration: 2.6 }

test('meme pack contains all 20 curated original ink assets with local data URIs', () => {
  assert.equal(memeCatalogue.length, 20)
  assert.equal(memeFrames.vince.length, 3)
  assert.equal(memeFrames.dongzhuo.length, 3)
  const tiers = memeCatalogue.reduce((acc, item) => ((acc[item.tier] = (acc[item.tier] || 0) + 1), acc), {})
  assert.deepEqual(tiers, { primary: 11, limited: 5, archive: 4 })
  for (const item of memeCatalogue) {
    assert.match(item.src, /^data:image\/svg\+xml;utf8,/)
    assert.ok(item.caption && item.tags.length >= 4)
    assert.ok(!/<image|href="https?:/i.test(decodeURIComponent(item.src)))
  }
})

test('every meme in the pack is triggerable by its own cue', async () => {
  for (const item of memeCatalogue) {
    const cue = item.tags[0]
    const final = `我们聊到了${cue}`
    const asset = await resolveAsset(final, conceptFor(cue), {
      theme: 'ink',
      allowArchive: true,
      catalogue: [],
      portraits: {},
    })
    assert.ok(asset?.meme, `${item.id} should resolve via ${cue}`)
    assert.ok(asset.caption)
  }
})

test('verified quantities and trends always go to deterministic charts, not memes', async () => {
  const chart = await resolveAsset('CPI同比上涨9.3%，大家都很震惊', trend, { theme: 'ink' })
  assert.equal(chart.kind, 'chart')
  assert.equal(chart.type, 'trend')
  assert.equal(chart.meme, undefined)
  const rule = await rulePlan('CPI同比上涨9.3%，大家都很震惊', {}, { theme: 'ink' })
  assert.equal(rule.animation.asset.type, 'trend')
})

test('meme sequences, archive gating and explicit opt-out work', async () => {
  const vince = await resolveAsset('这一步比一步离谱', conceptFor('离谱'), { theme: 'ink' })
  assert.equal(vince.kind, 'frames')
  assert.equal(vince.src.length, 3)
  assert.equal(vince.meme, true)

  const dong = await resolveAsset('真是一对苦命鸳鸯', conceptFor('苦命鸳鸯'), { theme: 'ink' })
  assert.equal(dong.kind, 'chart')
  const archived = await resolveAsset('真是一对苦命鸳鸯', conceptFor('苦命鸳鸯'), {
    theme: 'ink',
    allowArchive: true,
  })
  assert.equal(archived.kind, 'frames')
  assert.equal(archived.src.length, 3)

  const off = await resolveAsset('今天真的摆烂了', conceptFor('摆烂'), { theme: 'ink', meme: false })
  assert.equal(off?.meme, undefined)
  const studio = await resolveAsset('今天真的摆烂了', conceptFor('摆烂'), { theme: 'studio' })
  assert.equal(studio?.meme, undefined)
  const on = await resolveAsset('今天真的摆烂了', conceptFor('摆烂'), { theme: 'ink' })
  assert.equal(on.kind, 'sprite')
  assert.equal(on.meme, true)
})

test('setup guide declares the meme pack and its guardrails', () => {
  const status = animationStatus({ animation: true })
  assert.equal(status.memePack.total, 20)
  assert.equal(status.memePack.primary, 11)
  assert.equal(status.memePack.limited, 5)
  assert.equal(status.memePack.archive, 4)
  assert.ok(status.assetSources.some((s) => s.includes('20 项')))
})
