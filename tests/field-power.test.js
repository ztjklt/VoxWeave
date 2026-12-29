import assert from 'node:assert/strict'
import test from 'node:test'

test('低耗是本机选项。同源投影能接收开关，自动低核或节流仍然有效', async (t) => {
  const props = ['navigator', 'window', 'addEventListener', 'removeEventListener']
  const original = props.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)])
  const events = new EventTarget()
  const link = new EventTarget()
  link.saveData = false
  const values = new Map()
  const localStorage = {
    getItem(k) { return values.get(k) || null },
    setItem(k, v) { values.set(k, v) },
    removeItem(k) { values.delete(k) },
  }
  const device = { connection: link, hardwareConcurrency: 8 }
  for (const [k, value] of Object.entries({
    navigator: device, window: { localStorage },
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
  })) Object.defineProperty(globalThis, k, { configurable: true, value })
  t.after(() => {
    for (const [k, desc] of original) {
      if (desc) Object.defineProperty(globalThis, k, desc)
      else delete globalThis[k]
    }
  })
  const main = await import('../src/fieldPower.js?desk')
  const remote = await import('../src/fieldPower.js?audience')
  const seen = []
  const close = remote.subscribePower(() => seen.push(remote.economyMode()))
  assert.equal(remote.economyMode(), false)
  main.setEconomy(true)
  assert.equal(values.size, 1)
  const change = () => events.dispatchEvent(Object.assign(new Event('storage'), { key: 'zhiyu.field.economy' }))
  change()
  assert.deepEqual(seen, [true])
  main.setEconomy(false)
  change()
  device.hardwareConcurrency = 2
  assert.equal(main.economyMode(), true)
  assert.equal(remote.automaticEconomy(), true)
  assert.equal(values.size, 0)
  device.hardwareConcurrency = 8
  link.saveData = true
  link.dispatchEvent(new Event('change'))
  close()
  link.saveData = false
  link.dispatchEvent(new Event('change'))
  assert.deepEqual(seen, [true, false, true])
  assert.equal(remote.economyMode(), false)
  Object.defineProperty(globalThis.window, 'localStorage', { get() { throw Error('storage denied') } })
  main.setEconomy(true)
  assert.equal(main.economyMode(), true)
  main.setEconomy(false)
  assert.equal(main.economyMode(), false)
})
