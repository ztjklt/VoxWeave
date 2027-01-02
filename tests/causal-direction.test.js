import test from 'node:test'
import assert from 'node:assert/strict'
import { buildKnowledge } from '../src/engine/graph.js'
import { evaluateProof } from '../src/engine/relationProofs.js'
import { evidenceLinks } from '../src/engine/connections.js'

const situations = [
  ['纤维受潮', '织物缩水'],
  ['畅销书缺货', '读者等待时间增加'],
  ['运河封冻', '驳船停航'],
]

function facts(names, text) {
  const topics = names.map((label, i) => ({ id: String(i), label, refs: [] }))
  const rows = [{ text, sourceId: 'r1', revision: 1, speaker: '甲' }]
  return buildKnowledge({ rows, topics }).edges.map(e => [e.kind, names[e.from], names[e.to]])
}

// The original names are introduced in independent turns, followed
// later by a complete explanation. Keep the third witness independent
// of the order of the two points and the proposed arrow.
function review(names, text, from, to, quote = text, kind = 'cause') {
  const keys = ['a-1', 'a-2', 'a-3']
  const index = new Map([...names, text].map((value, pos) => [keys[pos], {
    row: { text: value, sourceId: 'r' + pos, speaker: '甲' },
    p: { id: 'v' + pos, text: value }, hub: { id: 'h' + pos }, label: '', pos,
  }]))
  return evaluateProof(
    [kind, keys[names.indexOf(from)], keys[names.indexOf(to)], keys[2], 'explicit',
      [[keys[2], text.indexOf(quote), quote.length]]], index, [], [],
  )
}

test('因果箭头跟随实际谓词，主动、被动、先讲结果与先讲原因均不依赖建档顺序', () => {
  for (const [cause, effect] of situations) {
    for (const names of [[cause, effect], [effect, cause]]) {
      for (const text of [
        cause + '导致' + effect + '。', cause + '引起' + effect + '。',
        effect + '由' + cause + '引发。', effect + '是由' + cause + '造成的。',
        effect + '是因为' + cause + '。', '因为' + cause + '，所以' + effect + '。',
        effect + '的原因是' + cause + '。', effect + '源于' + cause + '。',
      ]) {
        assert.deepEqual(facts(names, text), [['cause', cause, effect]], text)
        assert.equal(review(names, text, cause, effect).status, 'cross', text)
        assert.equal(review(names, text, effect, cause).reason, 'reversed-direction', text)
      }
    }
  }
})

test('完整句、截短引文和撤销都要检查。转述、假设、先后、并列与未证实示例不能给出因果', () => {
  for (const [cause, effect] of situations) {
    const names = [cause, effect]
    const assertion = cause + '导致' + effect
    for (const text of [
      '对方指出，' + assertion + '。', '有人说。嗯。' + assertion + '。', '例如' + assertion + '。',
      '我不同意' + assertion + '。', assertion + '。这只是个假设。', assertion + '这个观点有争议。',
      assertion + '吗', '假如' + assertion + '。', assertion + '。这个说法有误。',
      cause + '之后' + effect + '。', cause + '和' + effect + '并列。',
    ]) {
      assert.equal(facts(names, text).some(e => e[0] === 'cause'), false, text)
      for (const clip of [text, text.includes(assertion) ? assertion : text])
        assert.notEqual(review(names, text, cause, effect, clip).status, 'cross', text)
    }
    const competing = assertion + '，' + effect + '导致' + cause + '。'
    assert.equal(review(names, competing, cause, effect).status, 'pending')
    assert.equal(review(names, competing, effect, cause).status, 'pending')
    const followUp = assertion + '。下一步怎么办？'
    assert.equal(review(names, followUp, cause, effect, assertion).status, 'cross')
  }
})

test('另起定稿引入转述或否认后，迟到建议与已存关系都失效，不跨讲者撤销', () => {
  const [a, b] = situations[0], text = a + '导致' + b + '。'
  const points = [a, b, text].map((text, i) => ({ text, id: 'p' + i }))
  const nodes = new Map(points.map((p, i) => [p.id, {
    id: p.id, label: p.text, role: 'claim', refs: [{ sourceId: 'r' + i, revision: 1 }],
  }]))
  function link(prior, tuple, intro = '', after = '', speaker = '甲') {
    const rows = [a, b, text].map((text, i) => ({ sourceId: 'r' + i, revision: 1, speaker: '甲', text }))
    if (intro) rows.splice(2, 0, { text: intro, sourceId: 'cue', revision: 1, speaker })
    if (after) rows.push({ text: after, sourceId: 'answer', revision: 1, speaker })
    const evidence = new Map(rows.map((row, order) => [row.sourceId, { ...row, order }]))
    const group = { id: 'g', label: '原话', items: points }
    const links = []
    const result = evidenceLinks({
      areas: [{ id: 'h', groups: [group] }], entries: [{ id: 't1', branch: group }],
      nodes, evidence, links, prior, relationReview: tuple && { checks: [{ tuple, index: 0 }] },
    })
    return { ...result, links }
  }
  const [x, y, s] = link().relationPoints.map(p => p.key)
  const tuple = ['cause', x, y, s, 'explicit', [[s, 0, text.length]]]
  assert.equal(link([], tuple).links.length, 1)
  for (const [prior, request] of [[[tuple], undefined], [[], tuple]]) {
    assert.deepEqual(link(prior, request, '有人提到。').links, [])
    assert.deepEqual(link(prior, request, '', '这是个假设。').links, [])
    assert.equal(link(prior, request, '', '这是个假设。', '乙').links.length, 1)
  }
})

test('先建的点不能反转证据到结论、整体到部分、方法到案例的方向', () => {
  for (const [kind, from, to, lines] of [
    ['support', '巡查记录', '节能方案', [
      '巡查记录支持节能方案。', '巡查记录为节能方案提供支持。',
      '节能方案被巡查记录证实。', '节能方案得到了巡查记录的支持。',
    ]],
    ['contains', '运输体系', '冷链配送', [
      '运输体系包括冷链配送。', '冷链配送属于运输体系。', '冷链配送是运输体系的一部分。',
    ]],
    ['contains', '志愿小组', '社区居民', ['志愿小组由社区居民组成。', '社区居民组成志愿小组。']],
    ['application', '激光测距', '桥梁勘察', [
      '桥梁勘察用到了激光测距。', '激光测距用于桥梁勘察。', '把激光测距用到桥梁勘察。',
    ]],
  ]) {
    for (const names of [[from, to], [to, from]]) {
      for (const text of lines) {
        if (kind !== 'application') assert.deepEqual(facts(names, text), [[kind, from, to]], text)
        assert.equal(review(names, text, from, to, text, kind).status, 'cross')
        assert.equal(review(names, text, to, from, text, kind).reason, 'reversed-direction')
        for (const intro of ['如果', '我不认为', '负责人称，']) {
          const raw = intro + text
          assert.deepEqual(facts(names, raw), [])
          assert.equal(review(names, raw, from, to, text, kind).status, 'rejected')
        }
      }
    }
  }
})
