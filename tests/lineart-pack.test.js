import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  lineartCatalogue,
  lineartById,
  lineartFor,
  companionFor,
  idleLineart,
  idlePlaylist,
  IDLE_LINEART,
  POINTER_ASSET,
} from '../src/lineartArt.js'

test('every line-art asset is a real local file in the whitelist', () => {
  assert.equal(lineartCatalogue.length, 12)
  for (const item of lineartCatalogue) {
    assert.match(item.src, /^\/art\/lineart\/[a-z-]+\.(gif|webp)$/)
    assert.ok(item.caption && item.tier >= 1)
    if (item.tags.length) assert.ok(item.tags.length >= 4)
    const file = resolve('public', item.src.slice(1))
    assert.ok(existsSync(file), `${item.id} -> ${file} must exist`)
    assert.ok(readFileSync(file).length > 1000)
    assert.equal(lineartById(item.id).src, item.src)
  }
  assert.deepEqual([...IDLE_LINEART], ['morshu', 'skeleton-shield', 'skeleton-dance', 'debate'])
  assert.ok(existsSync(resolve('public', POINTER_ASSET.src.slice(1))), 'the Soyjak pointer frame must exist')
})

test('importance tiers put oh-my-gosh hand-drawn above the loop, then Soyjak and the explainer', () => {
  assert.equal(lineartById('oh-my-gosh-hand').tier, 1)
  assert.equal(lineartById('oh-my-gosh').tier, 1)
  assert.equal(POINTER_ASSET.tier, 2)
  assert.equal(lineartById('explain').tier, 2)
  assert.equal(lineartFor('天哪，这也太震惊了').src, '/art/lineart/oh-my-gosh-hand.webp')
  assert.equal(lineartFor('天哪，这也太震惊了', { shockTurn: 2 }).src, '/art/lineart/oh-my-gosh-hand.webp')
  assert.equal(lineartFor('天哪，这也太震惊了', { shockTurn: 1 }).src, '/art/lineart/oh-my-gosh.gif')
  assert.equal(lineartFor('这一块我很好奇').src, '/art/lineart/curious-hand.webp')
  assert.equal(lineartFor('这一块我很好奇', { curiousTurn: 1 }).src, '/art/lineart/curious.gif')
})

test('character matching uses literal words only and respects decoration guardrails', () => {
  assert.equal(lineartFor('这个方案大家都很赞同，我觉得非常棒。').id, 'nod')
  assert.equal(lineartFor('解释一下这里的逻辑').id, 'explain')
  assert.equal(lineartFor('这个观点我很不同意').id, 'debate')
  assert.equal(lineartFor('CPI同比上涨9.3%'), null, 'quantities stay with charts')
  assert.equal(lineartFor('如果存款利率上升，可能带来资金回流'), null, 'conditional sentences stay with concepts')
  assert.equal(lineartFor('保密，大家都很赞同'), null, 'private phrasing blocks decoration')
  assert.equal(lineartFor('我们讨论了方案'), null)
})

test('companions rotate through the everyday cast, not the waiting-only clips or nod', () => {
  assert.equal(companionFor(1).id, 'explain')
  assert.equal(companionFor(1).pointer, 'blackboard')
  const rotation = Array.from({ length: 6 }, (_, i) => companionFor(i + 2).id)
  assert.deepEqual(rotation, ['curious-hand', 'brow', 'question', 'curious', 'explain', 'curious-hand'])
  for (const id of rotation) {
    assert.ok(!IDLE_LINEART.includes(id), `${id} is reserved for waiting`)
    assert.notEqual(id, 'nod', 'nod is reserved for approval')
  }
  assert.equal(companionFor(2).pointer, undefined)
  assert.equal(companionFor(1).src, companionFor(1).src)
  assert.equal(companionFor(2, 'peak').id, 'oh-my-gosh-hand')
  assert.equal(companionFor(3, 'peak').id, 'oh-my-gosh')
  assert.equal(companionFor(2, 'peak').peak, true)
})

test('waiting characters are deterministic and play all four clips in order', () => {
  assert.equal(idleLineart(1).id, 'morshu')
  assert.equal(idleLineart(2).id, 'skeleton-shield')
  assert.equal(idleLineart(3).id, 'skeleton-dance')
  assert.equal(idleLineart(4).id, 'debate')
  const list = idlePlaylist(1)
  assert.deepEqual(
    list.map((item) => item.id),
    ['morshu', 'skeleton-shield', 'skeleton-dance', 'debate'],
  )
  for (const item of list) assert.ok(item.durationMs >= 1000, `${item.id} has a loop duration`)
  assert.equal(idlePlaylist(2)[0].id, 'skeleton-shield')
  assert.deepEqual(
    idlePlaylist(2).map((item) => item.id),
    ['skeleton-shield', 'skeleton-dance', 'debate', 'morshu'],
  )
})
