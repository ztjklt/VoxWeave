// 合成、非真人。手动从待核候选根执行。只观察产品函数，不加载原审计夹具或原件。
import test from 'node:test'
import assert from 'node:assert/strict'

const source = name => import(new URL('../src/' + name, import.meta.url))
const { voiceLines, voiceMotionChange, voiceBeats } = await source('fieldVoice.js')
const { accentByVoice } = await source('motion/cadence.js')
const { stagePerformances } = await source('motion/score.js')

function inspect(prior, next, stress = 0, sampled = false) {
  const change = voiceMotionChange(prior, next)
  const packet = !next.final && !next.clipped ? change : undefined
  const lines = voiceLines(next.text, 20, 2, packet)
  assert.ok(Object.hasOwn(lines, 'accent'), 'voiceLines 必须自有 accent')
  const words = accentByVoice(lines, change, packet ? stress : 0, !!packet && sampled)
  assert.ok(Object.hasOwn(words, 'accent'), 'accentByVoice 不得删键')
  if (words.accent !== undefined) {
    assert.ok(words.visible.flat().includes(words.accent), '重音必须指向本次可见词对象')
    assert.match(words.accent.word, /\S/u)
  }
  const cells = voiceBeats(words, change, next.final).flat()
  for (const cell of cells) {
    assert.ok(Object.hasOwn(cell, 'emphasis'))
    assert.ok(Object.hasOwn(cell, 'motion'))
  }
  const painted = cells.filter(c => ['word', 'amount', 'revision'].includes(c.motion))
    .map(c => c.glyph).join('')
  // 原审计 transcript() 两个字段的投影。不能用这份投影替代原来的完整记录。
  return { words, cells, focus: { accent: words.accent?.word, painted } }
}
const draft = text => ({ text, serial: 1, final: false })

test('无候选词和强音引语都保留自有 undefined，逐字是 null，JSON 对象不带该键', () => {
  for (const text of ['。', '“83元”']) {
    const { words, cells, focus } = inspect(null, draft(text), 1, true)
    assert.equal(words.accent, undefined)
    assert.deepStrictEqual(focus, { accent: undefined, painted: '' })
    assert.deepStrictEqual(JSON.parse(JSON.stringify(focus)), { painted: '' })
    assert.equal(cells.map(c => c.glyph).join(''), text)
    for (const cell of cells) {
      assert.equal(cell.emphasis, null)
      assert.equal(cell.motion, 'reveal')
    }
  }
})

// 可选的只读诊断，在原始对象仍在内存时取值。不能回填旧记录或送入评分器。
function traceAccent(row) {
  if (!Object.hasOwn(row, 'accent')) return ['absent']
  if (row.accent === undefined) return ['undefined']
  if (row.accent === null) return ['null']
  return [typeof row.accent, row.accent]
}

test('比较器负对照。缺省、自有 undefined、null、空串、空白、false 互不相等', () => {
  const records = [{ painted: '' }, ...[undefined, null, '', ' ', false].map(accent => ({ accent, painted: '' }))]
  assert.deepStrictEqual(JSON.parse(JSON.stringify(records.map(traceAccent))), [
    ['absent'], ['undefined'], ['null'], ['string', ''], ['string', ' '], ['boolean', false],
  ])
  for (let i = 0; i < records.length; i++)
    for (let j = i + 1; j < records.length; j++)
      assert.notDeepStrictEqual(records[i], records[j])
})

test('同一金额的初到、重复、改口和定稿分开检查。静止不等于没选词', () => {
  const first = draft('83元')
  const edit = draft('84元')
  const steps = [
    [null, first, '83元', '83元', ['amount', 'amount', 'amount']],
    [first, first, '83元', '', [undefined, undefined, undefined]],
    [first, edit, '84元', '', [undefined, 'correct', undefined]],
    [edit, { ...edit, final: true }, '84元', '', [undefined, undefined, undefined]],
  ]
  for (const [prior, next, accent, painted, motions] of steps) {
    const { cells, focus } = inspect(prior, next)
    assert.deepStrictEqual(focus, { accent, painted })
    assert.deepStrictEqual(JSON.parse(JSON.stringify(focus)), { accent, painted })
    assert.deepStrictEqual(cells.map(c => c.emphasis), ['amount', 'amount', 'amount'])
    assert.deepStrictEqual(cells.map(c => c.motion), motions)
  }
  const denial = inspect(null, draft('并非83元'), 1, true)
  assert.deepStrictEqual(denial.focus, { accent: '并非83元', painted: '并非83元' })
  assert.deepStrictEqual(denial.cells.map(c => c.emphasis), Array(5).fill('revision'))
})

test('重建必须从输入恢复同词的具体位置。把中间对象写入 JSON 会破坏引用', () => {
  const input = draft('83元，83元')
  const observed = inspect(null, input)
  assert.equal(observed.words.accent.offset, 4)
  assert.deepStrictEqual(observed.cells.map(c => c.emphasis),
    [null, null, null, null, 'amount', 'amount', 'amount'])
  const lost = JSON.parse(JSON.stringify(observed.words))
  assert.equal(lost.visible.flat().includes(lost.accent), false)
  const rebuilt = inspect(null, JSON.parse(JSON.stringify(input)))
  assert.notEqual(rebuilt.words.accent, observed.words.accent)
  assert.deepStrictEqual(rebuilt, observed)
})

test('公开画布无语义重点的引文显式写空串。撤回后从同一事实重新投影，不应产生演出', () => {
  function publish(flags) {
    const item = { id: 'a', role: 'claim', text: '彼此各有侧重', ...flags }
    const graph = {
      engineVersion: 2, narrated: true, theme: 'ink', sceneMode: 'auto', activeId: 'a',
      branches: [{ label: '片段 1', groups: [{ label: '', items: [item] }] }],
    }
    stagePerformances(graph, ['a'])
    return graph.branches[0].groups[0].items[0]
  }
  const shot = publish({}).performance
  assert.equal(shot?.picture, 'verse', '必须实际命中引文路径')
  assert.ok(Object.hasOwn(shot, 'accent'))
  assert.equal(shot.accent, '')
  assert.equal(JSON.parse(JSON.stringify(shot)).accent, '')
  for (const flags of [{ withdrawn: true }, { private: true }, { draft: true }]) {
    const blocked = publish(flags)
    assert.equal(Object.hasOwn(blocked, 'performance'), false)
    assert.equal(Object.hasOwn(blocked, 'actorId'), false)
  }
  assert.deepStrictEqual(publish({}).performance, shot)
})
