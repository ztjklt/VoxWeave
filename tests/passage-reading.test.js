import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { layoutField } from '../src/fieldLayout.js'
import { stagePerformances } from '../src/motion/score.js'
import { lettering, drawSpread } from '../src/motion/spread.js'
import { passageWords } from '../src/motion/passageWords.js'
import { performanceText } from '../src/motion/performanceStill.js'

function page(text, label = '片段 9') {
  const item = { id: 'p', role: 'claim', text, detail: text }
  const graph = {
    engineVersion: 2, theme: 'ink', sceneMode: 'talk', narrated: true, activeId: 'p',
    branches: [{ id: 'topic', label, groups: [{ id: 'g', label: '', items: [item] }] }],
  }
  stagePerformances(graph)
  return graph
}
const all = rows => rows.map(r => r.letters.map(l => l.ch).join(''))
function printed(shot, sharedTitle) {
  const g = createCanvas(800, 424).getContext('2d')
  const ink = [], put = g.fillText.bind(g)
  g.fillText = function (ch, ...args) {
    ink.push({ ch, size: Number(g.font.match(/(\d+)px/)?.[1]) })
    return put(ch, ...args)
  }
  drawSpread(g, shot, { still: true, sharedTitle })
  return ink
}
const count = (text, sub) => text.split(sub).length - 1

test('在摘录小节用左侧导航保留原题，画面内只写一次完整原句', () => {
  for (const text of ['这封邮件已经收到了。', '这本书介绍了人们怎样安排时间。']) {
    const graph = page(text)
    const before = structuredClone(graph)
    const title = graph.branches[0].subjectTitle
    assert.ok(title && text.includes(title), text)
    for (const simpleMotion of [false, true]) {
      const scene = layoutField(graph, { simpleMotion })
      const shot = scene.byId.get('p').performance
      const sharedTitle = scene.byId.get('p').sharedTitle
      assert.equal(sharedTitle, true, text)
      assert.equal(shot.sharedTitle, undefined)
      assert.equal(shot.phrase, text)
      assert.equal(scene.byId.get('topic').label, title)
      assert.equal(scene.byId.get('topic').sequenceLabel, '片段 9')
      assert.equal(performanceText(shot).heading, text)
      const printedText = printed(shot, sharedTitle).map(v => v.ch).join('')
      assert.ok(printedText.includes(text))
      assert.equal(count(printedText, title), count(text, title))
      assert.equal(scene.activeId, 'p')
    }
    assert.deepEqual(graph, before)
  }
})

test('不把相近标题、独立图板、预览、封面、表情、错主语或旧主题误作同题', () => {
  const plain = page('我打开了这本书。')
  const plainShot = layoutField(plain).byId.get('p').performance
  assert.ok(!plainShot?.word)
  assert.equal(layoutField(plain).byId.get('p').sharedTitle, undefined)
  const graph = page('这本书介绍了人们怎样安排时间。')
  const b = graph.branches[0]
  const item = b.groups[0].items[0]
  const base = item.performance
  assert.ok(base?.word)
  for (const patch of [
    { feeling: { mood: 'happy' } }, { cover: true }, { live: true },
    { label: '临时标签' }, { phrase: '后来去看展览。' }, { picture: 'verse' },
  ]) {
    item.performance = { ...base, ...patch }
    assert.equal(layoutField(graph).byId.get('p').sharedTitle, undefined)
  }
  item.performance = base
  for (const title of ['新' + base.word, null]) {
    b.subjectTitle = title
    assert.equal(layoutField(graph).byId.get('p').sharedTitle, undefined)
  }
})

test('换行时保留正负号、小数、金额、时长、单位、序列和表情字素', () => {
  const g = createCanvas(800, 424).getContext('2d')
  for (const atom of ['−12.75℃', '不到 15 分钟', '￥1,234.50元', '4.5e-3 mm', '−22.3%', '10:05', '12毫米', '53 kg', '👩🏽‍💻', 'A\u0308', '1️⃣']) {
    const text = '实验记录显示' + atom + '，留待明天复查。'
    for (const accent of ['', '记录', '2', '复查']) {
      const words = passageWords(text, accent)
      assert.ok(words.some(p => p.text.includes(atom)), [atom, accent].join('/'))
      const rows = lettering(g, text, accent, 299, 283, 48, true)
      const lines = all(rows)
      assert.equal(lines.join(''), text)
      assert.ok(lines.some(s => s.includes(atom)), [atom, accent].join('/'))
      for (const row of rows) {
        assert.ok(row.width <= 299.01)
        assert.ok(row.size >= 22)
        assert.ok(rows.length * row.size * 1.48 <= 283)
      }
      assert.ok(lines.every(line => line && !/^[，。！？、]/u.test(line)))
    }
  }
})

test('每次量字使用当前内容与强调字重，缓存不能在斜线分隔处误命中', () => {
  const seen = new Set()
  const g = { font: '', measureText(text) {
    seen.add(this.font)
    return { width: [...text].length * (this.font.startsWith('680 ') ? 37 : 27) }
  } }
  for (const [s, key] of [['a/b', 'c'], ['a', 'b/c'], ['原始资料请在会后复查', '资料']]) {
    g.font = ''
    const rows = lettering(g, s, key, 122, 360, 32)
    assert.equal(all(rows).join(''), s)
    for (const row of rows) {
      const measured = row.letters.reduce((n, ch) => n + (ch.hot ? 37 : 27), 0)
      assert.ok(measured <= 122)
      assert.equal(measured, row.width)
    }
  }
  assert.ok([...seen].some(k => k.startsWith('680 ')))
  assert.deepEqual(lettering(g, '', '', 100, 260, 26), [])
})
