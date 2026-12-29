import test from 'node:test'
import assert from 'node:assert/strict'
import {
  liveLimits, liveKinds, liveBudget, reopenedBudget, pausedBudget, startRestoredBudget,
  liveAvailability, usedLive, reserveLive,
} from '../src/liveBudget.js'

test('missing history forces local excerpts through repeated saves and unpause attempts', () => {
  let b = reopenedBudget(undefined)
  for (let i = 0; i < 4; i++) {
    assert.equal(b.paused, true)
    assert.equal(b.needsLimit, true)
    for (const lane of liveKinds) {
      assert.equal(reserveLive(b, lane), null)
      assert.equal(reserveLive({ ...b, paused: false }, lane), null)
    }
    assert.equal(liveAvailability(b).remaining, 0)
    b = pausedBudget(JSON.parse(JSON.stringify(b)))
  }
  for (const value of [0, -1, 2, 100, '25', null, undefined, NaN, Infinity])
    assert.equal(startRestoredBudget(b, value), undefined)
})

for (const limit of liveLimits.filter(n => n > 0)) {
  test('only an explicit finite allowance starts paid lanes after missing history ' + limit, () => {
    const original = reopenedBudget()
    let active = startRestoredBudget(original, limit)
    assert.equal(original.needsLimit, true)
    assert.equal(active.limit, limit)
    assert.equal(usedLive(active), 0)
    for (let n = 0; n < limit; n++) {
      active = reserveLive(active, liveKinds[n % liveKinds.length])
      assert.ok(active)
      const saved = reopenedBudget(JSON.parse(JSON.stringify(active)))
      assert.equal(saved.earlierUnknown, true)
      assert.equal(saved.paused, true)
      assert.equal(saved.limit, limit)
      assert.equal(usedLive(saved), n + 1)
      assert.equal(startRestoredBudget(saved, limit), undefined)
      assert.equal(reserveLive(saved, 'outline'), null)
    }
    assert.equal(reserveLive(active, 'outline'), null)
    assert.equal(liveAvailability(active).remaining, 0)
  })
}

test('an explicitly saved ceiling including an original unlimited session cannot be reset', () => {
  for (const limit of liveLimits) {
    const saved = reopenedBudget(reserveLive(liveBudget(limit), 'repair'))
    assert.equal(saved.limit, limit)
    assert.equal(saved.paused, true)
    assert.equal(saved.needsLimit, undefined)
    assert.equal(usedLive(saved), 1)
    assert.equal(startRestoredBudget(saved, 25), undefined)
  }
})

test('an unreadable ledger never becomes a missing ledger', () => {
  const missing = reopenedBudget()
  for (const data of [null, {}, { limit: 0 }, { ...missing, invalid: true }, { ...missing, limit: 25 },
    { ...missing, needsLimit: 'yes' }, { ...missing, earlierUnknown: true },
    { ...missing, counts: { ...missing.counts, repair: 10 } }, { ...liveBudget(), earlierUnknown: true }]) {
    const saved = reopenedBudget(data)
    assert.equal(saved.invalid, true)
    assert.equal(startRestoredBudget(saved, 25), undefined)
    assert.equal(reserveLive({ ...saved, paused: false }, 'outline'), null)
  }
})
