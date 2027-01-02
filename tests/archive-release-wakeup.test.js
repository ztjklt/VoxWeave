import test from 'node:test'
import assert from 'node:assert/strict'
import { shareArchive } from '../src/archiveFence.js'

const turn = () => new Promise(resolve => setImmediate(resolve))
async function fixture(t) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let acknowledge, refuse
  const response = new Promise((resolve, reject) => { acknowledge = resolve; refuse = reject })
  const state = { requests: 0, pending: false, readers: 0, masks: 0, resumed: 0, unavailable: 0 }
  const expected = 'zhiyu-archive-write/synthetic'
  const locks = {
    async query() { return { pending: state.pending ? [{ name: expected, mode: 'exclusive' }] : [] } },
    async request(name, mode, callback) {
      assert.equal(name, expected)
      assert.deepEqual(mode, { mode: 'shared', ifAvailable: true })
      state.requests++
      if (state.pending) return callback(null)
      state.readers++
      try { return await callback({ name, mode: 'shared' }) }
      finally { state.readers-- }
    },
  }
  const reader = shareArchive(locks, 'synthetic', {
    prepare() { state.masks++; return response },
    resume() { state.resumed++ },
    unavailable() { state.unavailable++ },
  })
  t.after(() => reader.close())
  assert.equal(await reader.ready, true)
  state.pending = true
  const cover = reader.wake()
  await turn()
  const advance = async ms => { t.mock.timers.tick(ms); await turn() }
  await advance(20)
  await advance(40)
  assert.deepEqual(state, { requests: 4, pending: true, readers: 1, masks: 1, resumed: 0, unavailable: 0 })
  return { reader, state, acknowledge, refuse, advance, cover }
}

test('a completed cover can retry sooner but only a real new shared lock resumes publication', async t => {
  const { state, acknowledge, advance, cover } = await fixture(t)
  await advance(5)
  acknowledge()
  await cover
  await turn()
  assert.equal(state.readers, 0)
  assert.equal(state.resumed, 0, 'the queued writer is still exclusive')
  state.pending = false
  await advance(20)
  assert.equal(state.resumed, 1, 'do not spend the next 75 ms in the earlier retry delay')
  assert.equal(state.readers, 1)
  assert.equal(state.unavailable, 0)
  await advance(1000)
  assert.equal(state.resumed, 1)
})

test('no early release on failure or timeout and no repeated high-frequency polling', async t => {
  const { state, refuse, advance, cover } = await fixture(t)
  refuse(new Error('unable to confirm'))
  await cover
  await advance(79)
  assert.equal(state.requests, 4)
  assert.equal(state.readers, 1)
  await advance(1)
  assert.equal(state.requests, 5)
  await advance(159)
  assert.equal(state.requests, 5)
  assert.equal(state.resumed, 0)
  state.pending = false
  await advance(1)
  assert.equal(state.resumed, 1)
  assert.equal(state.readers, 1)
})

test('a delayed writer stays protected after cover and a closed reader never republishes', async t => {
  const { reader, state, acknowledge, advance, cover } = await fixture(t)
  acknowledge()
  await cover
  await turn()
  for (const n of [20, 40, 80, 160, 160, 160]) await advance(n)
  assert.equal(state.resumed, 0)
  assert.ok(state.requests <= 11)
  reader.close()
  state.pending = false
  await advance(160)
  assert.equal(state.readers, 0)
  assert.equal(state.resumed, 0)
})

test('cleanup before the receipt cannot release the original share or authorize publication', async t => {
  const { reader, state, acknowledge, advance, cover } = await fixture(t)
  reader.close()
  await advance(80)
  assert.equal(state.readers, 1)
  acknowledge()
  await cover
  await turn()
  state.pending = false
  await advance(160)
  assert.equal(state.readers, 0)
  assert.equal(state.resumed, 0)
})
