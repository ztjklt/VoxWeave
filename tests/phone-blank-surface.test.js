import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../server/mapViewer.js', import.meta.url),'utf8')
  .replace(/^import .* from '\.\/(?:fieldWires|mapProtocol)\.js'$/gmu, '')

function mobile() {
  let receive, next = 0, replies = 0
  const frames = new Map(), elements = new Map()
  function get(id) {
    if (!elements.has(id)) elements.set(id, {
      firstElementChild:{}, lastElementChild:{}, clientWidth:360, clientHeight:520,
      replaceChildren() { this.firstChild = null },
    })
    return elements.get(id)
  }
  const document = { getElementById:get, querySelector:get, visibilityState:'visible', hidden:false }
  runInNewContext(source, {
    document, connectMap: ({ onMap }) => { receive = onMap },
    requestAnimationFrame(fn) { frames.set(++next,fn); return next },
    cancelAnimationFrame(id) { frames.delete(id) },
    ResizeObserver:class { observe() {} },
  })
  return {
    get, document, frames,
    clear() { receive(null, 3, undefined, () => { replies++ }) },
    supersede() { receive(null, 4) },
    count() { return replies },
    step() {
      const now = [...frames.values()]
      frames.clear()
      for (const fn of now) fn()
    },
  }
}

test('手机清空旧图和详情，空白页排版后才交给原两帧确认', () => {
  const page = mobile()
  page.get('world').firstChild = page.get('contents').firstChild = {}
  page.clear()
  assert.equal(page.count(), 0)
  assert.equal(page.get('world').firstChild, null)
  assert.equal(page.get('contents').firstChild, null)
  assert.ok(page.get('detail').hidden)
  page.step()
  assert.equal(page.count(), 1)
  page.step()
  assert.equal(page.count(), 1)
})

test('清空时页面隐藏、旧画面复现、无可见空间和新版本打断均不确认', () => {
  for (const change of [
    p => { p.document.hidden = true },
    p => { p.document.visibilityState = 'hidden' },
    p => { p.get('empty').hidden = true },
    p => { p.get('empty').clientHeight = 0 },
    p => { p.get('empty').clientWidth = 0 },
    p => { p.get('contents').firstChild = {} },
    p => { p.get('world').firstChild = {} },
    p => { p.get('detail').hidden = false },
    p => p.supersede(),
  ]) {
    const page = mobile()
    page.clear()
    change(page)
    page.step()
    assert.equal(page.count(), 0)
    assert.equal(page.frames.size, 0)
  }
})
