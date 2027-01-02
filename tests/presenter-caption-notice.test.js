import test from 'node:test'
import assert from 'node:assert/strict'
import { captionChannel } from '../src/fieldVoice.js'
import { drafts } from '../src/listen.js'

function present() {
  const wire = [], view = [], marks = []
  const channel = captionChannel(payload => wire.push(payload), () => 600)
  channel.configure('one', true)
  channel.connect(true)
  const stop = channel.notice.subscribe(() => marks.push(channel.notice.getSnapshot()))
  channel.subscribe(a => view.push(a))
  const session = { records: [], outline: [] }
  return { channel, wire, view, stop, marks, listen: drafts(channel, () => session) }
}

test('整句被挡也给讲者提示，下一句能正常展示，观众端收不到原因', () => {
  const { channel, wire, view, marks, listen, stop } = present()
  listen({ id: 'a', partial: '未公开的材料', private: true })
  listen({ id: 'a', partial: '先看这批样品。', replace: true })
  listen({ id: 'a', final: '请看展柜。' })
  assert.deepEqual(marks, [true])
  assert.deepEqual(wire, [])
  assert.deepEqual(view, [])
  assert.equal(JSON.stringify(channel.notice), '{}')
  listen({ id: 'b', partial: '接下来我们讨论交通。' })
  assert.deepEqual(marks, [true, false])
  assert.equal(wire.length, 1)
  assert.equal(wire[0].text, '接下来我们讨论交通。')
  assert.deepEqual(wire, view)
  stop()
})

test('临时字幕在先，撤回优先于讲者提示，同一发言末尾不会被重新发送', () => {
  const { channel, wire, view, marks, listen, stop } = present()
  const before = []
  const release = channel.notice.subscribe(() => before.push(wire.at(-1)))
  listen({ id: 1, partial: '下一个展区即将开放。' })
  listen({ id: 1, partial: '这句话先不说。', withdrawn: true, replace: true })
  listen({ id: 1, final: '这句临时改了。' })
  assert.deepEqual(marks, [true])
  assert.deepEqual(before, [{ clear: true }])
  assert.equal(wire.length, 2)
  assert.deepEqual(wire, view)
  listen({ reconnecting: true })
  assert.deepEqual(marks, [true, false])
  release()
  stop()
})

test('关闭字幕、换场、停收、断开提示订阅和跨窗来信都不能留下旧提示', () => {
  const { channel, marks, wire, stop } = present()
  channel.receive({ clear: true, reason: 'withheld' })
  assert.deepEqual(marks, [])
  channel.clear('withheld')
  channel.configure('one', false)
  channel.clear('withheld')
  assert.deepEqual(marks, [true, false])
  channel.configure('one', true)
  channel.clear('withheld')
  channel.configure('two', true)
  channel.clear('withheld')
  channel.clear('stop')
  channel.clear('withheld')
  stop()
  assert.deepEqual(marks, [true, false, true, false, true, false, true])
  assert.equal(channel.notice.getSnapshot(), false)
  assert.deepEqual(wire, [])
})

test('连续拦截只报一次，最后一次之后自动消退，不给发送端附加计时', t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const { channel, marks, wire, stop } = present()
  channel.clear('withheld')
  t.mock.timers.tick(2000)
  channel.clear('withheld')
  t.mock.timers.tick(2599)
  assert.deepEqual(marks, [true])
  t.mock.timers.tick(1)
  assert.deepEqual(marks, [true, false])
  assert.deepEqual(wire, [])
  stop()
})
