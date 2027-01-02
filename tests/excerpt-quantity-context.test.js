import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { resolveSpokenChoice } from '../src/engine/spokenEdits.js'
import { projectStage } from '../src/engine/project.js'
import { pointEvidence } from '../src/engine/evidence.js'
import { stageView } from '../src/editorial.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { spokenExcerpt } from '../src/spokenExcerpt.js'
import { fieldTextLimits } from '../src/outlineText.js'

// The microphone submits a whole final. Never split a word or prepare
// the answer as an outline, and check the graph the viewer receives.
function show(...lines) {
  let session = {
    id: 'quantity', writer: 'excerpt', speech: 'whisper-speakers', title: '现场试讲',
    sceneMode: 'auto', theme: 'ink', outline: [], sources: {}, records: [], page: 0,
  }
  const shadow = createShadow(session.id)
  let projection, graph, next
  for (const [i, line] of lines.entries()) {
    const row = { recorded: true, speaker: '发言人1', ...(typeof line === 'string' ? { text: line } : line) }
    const records = [...session.records, row]
    shadow.sync(records, session.outline.map(({ topicId: id, label }) => ({ id, label })),
      { begin: i * 4, end: i * 4 + 3 })
    next = recordedExcerpt(session, row, i, shadow.rows)
    if (!next.reason && !next.revisit) session = { ...session, outline: next.outline, sources: next.sources,
      ...(next.spokenEdits && { spokenEdits: next.spokenEdits }) }
    session = { ...session, records }
    projection = projectStage(stageView(session), shadow, {}, projection)
    graph = stabilizeField(projection.graph, graph)
  }
  const world = layoutField(graph, { simpleMotion: true })
  return { session, projection, world, next, shadow, labels: world.nodes.map(n => n.label) }
}

for (const [scenario, phrase] of [
  ['申报量和实收量', '快递单上填了三箱，实际收到两箱'],
  ['预期和实际次数', '我们原定排练十次，最后只练了六次'],
  ['跨期对比', '这个剧原先演九场，今年只演三场'],
  ['负数和现值', '储藏间以前是零下三度，现在是五度'],
  ['承前的两个部分', '其中东站来了五班，西站来了七班'],
  ['带不同主体的并列数量', '南摊卖了3斤，北摊卖了5斤'],
  ['使用前后项代词的两数', '前者重六公斤，后者重8公斤'],
]) {
  test('同一条定稿保留' + scenario + '的连续原话与来源', () => {
    const text = phrase + '。'
    const { projection, session, world, labels, shadow } = show(text)
    assert.deepEqual(session.records.map(r => r.text), [text])
    assert.equal(session.outline.flatMap(b => b.points).length, 1)
    assert.ok(labels.includes(phrase))
    const node = projection.knowledge.nodes.find(n => n.label === phrase)
    assert.equal(node.refs.length, 1)
    const [ref] = node.refs
    assert.equal(ref.revision, 1)
    assert.ok(text.slice(ref.start, ref.end).includes(phrase))
    assert.deepEqual(pointEvidence(projection, shadow.rows).find(p => p.label === phrase)?.links,
      [{ index: 0, role: '原话' }])
    assert.equal(projection.knowledge.edges.length, 0)
    assert.equal(world.wires.some(w => w.label), false)
  })
}

test('后文说出合计时，两项来路都在原位，无自动求和或因果箭头', () => {
  const phrase = '南摊卖了3斤，北摊卖了5斤'
  const first = show(phrase + '。')
  assert.ok(first.labels.includes(phrase))
  assert.doesNotMatch(first.labels.join(''), /8|八/u)
  const second = show(phrase + '。', '两边加起来一共是8斤。')
  assert.ok(second.labels.includes(phrase))
  assert.ok(second.labels.includes('两边加起来一共是8斤'))
  assert.deepEqual(pointEvidence(second.projection, second.shadow.rows)
    .map(p => p.links.map(link => link.index)), [[0], [1]])
  assert.equal(second.projection.knowledge.edges.length, 0)
  assert.equal(second.session.records.length, 2)
})

test('原有可精确更正的独立数量保持可编辑，不能错换另一个主体', () => {
  for (const [prior, command, after] of [
    ['东库有三箱，西库有五箱。', '更正一下，东库有四箱。', '东库有4箱'],
    ['前门有五人，后门有七人。', '更正一下，前门有六人。', '前门有6人'],
    ['南店卖了三箱，北店卖了五箱。', '更正一下，南店卖了四箱。', '南店卖了4箱'],
    ['展位有三箱，现在展位有五箱。', '展位改为四箱。', '现在展位有4箱'],
    ['前者重三公斤，后者重五公斤。', '更正一下，前者重四公斤。', '前者重4公斤'],
  ]) {
    const result = show(prior, command)
    assert.ok(result.labels.includes(after))
    assert.equal(result.session.spokenEdits.length, 1)
    assert.equal(result.session.spokenEdits[0].after, after)
    assert.ok(!result.labels.includes(prior.slice(0, -1)))
  }
})

test('不拼接不同记录，不为可疑型号、日期或三项数列增加双数量待遇', () => {
  for (const value of ['这台是A7型，那台是A9型', '这本书买于二月，那本买于十月',
    '北线有两班，中线有五班，南线有六班', '南摊卖了3斤，北摊卖了5箱'])
    assert.ok(!show(value + '。').labels.includes(value))
  const { session } = show('南摊卖了3斤。', '北摊卖了5斤。')
  assert.deepEqual(session.outline.flatMap(b => b.pointSources), [0, 1])
})

test('待核、隐私、撤下、超限与引述仍走各自边界', () => {
  const phrase = '前者重六公斤，后者重8公斤'
  for (const flag of ['private', 'withdrawn', 'draft', 'speakerReview', 'partial'])
    assert.equal(spokenExcerpt({ text: phrase, recorded: true, [flag]: true }, 40), undefined)
  assert.notEqual(spokenExcerpt({ text: phrase, recorded: true }, 8)?.point, phrase)
  for (const result of [show({ text: phrase, private: true }), show(phrase, '请撤回上一句。')])
    assert.doesNotMatch(result.labels.join(''), /公斤/u)
  const quote = '志愿者说，白队有六人，红队有三人'
  assert.ok(show(quote + '。').labels.includes(quote))
})

test('补上的另一项后来存疑或被更正时，不能继续显示旧数', () => {
  const text = '东库有3箱，西库有5箱。'
  assert.ok(show(text).labels.includes(text.slice(0, -1)))
  assert.ok(show(text, { text: '刚才说错了。', speaker: '发言人2' }).labels.includes(text.slice(0, -1)))
  for (const command of ['更正一下，西库有4箱。', '西库改为4箱。', '刚才说错了。', '这个数字不对。']) {
    const result = show(text, command)
    assert.doesNotMatch(result.labels.join(''), /西库有5箱|西库有4箱/u)
    assert.ok(!result.session.spokenEdits?.length)
  }
})

test('陌生单位仍须现场手选，旧令牌和另一场无权改口', () => {
  const inputs = ['东摊卖了三斤，西摊卖了五斤。', '更正一下，东摊卖了四斤。']
  const { session, next, shadow, labels } = show(...inputs)
  assert.equal(next.choices?.length, 1)
  assert.ok(!labels.includes('东摊卖了4斤'))
  const { token } = next.choices[0]
  const other = show(...inputs)
  assert.equal(resolveSpokenChoice(other.session, 1, other.shadow.rows, token), undefined)
  const choice = resolveSpokenChoice(session, 1, shadow.rows, token)
  assert.equal(choice.spokenEdits[0].manual, true)
  assert.equal(choice.spokenEdits[0].after, '东摊卖了4斤')
  const records = session.records.map((r, i) => i === 1 ? { ...r, private: true } : r)
  shadow.sync(records)
  assert.equal(resolveSpokenChoice({ ...session, records }, 1, shadow.rows, token), undefined)
})

test('已经编辑、重开、换来源、被遮罩时，没有重新扩大原摘录的权限', () => {
  const text = '东门进了三人，西门进了七人。'
  const { session, shadow, projection, labels } = show(text)
  assert.ok(labels.includes(text.slice(0, -1)))
  const clipped = session.outline[0].points[0]
  assert.notEqual(clipped, text.slice(0, -1))
  const check = (live, adapter = shadow, options = {}) => {
    const result = projectStage(stageView(live), adapter, options, projection)
    assert.ok(!result.knowledge.nodes.some(n => n.label === text.slice(0, -1)))
  }
  check({ ...session, corrected: true })
  check({ ...session, summaryReview: true })
  check({ ...session, id: 'other' })
  check(session, shadow, { hidden: true })
  check({ ...session, records: session.records.map(r => ({ ...r })) })
  const reopened = createShadow(session.id)
  reopened.sync(session.records)
  check(session, reopened)
  const held = session.records.map(r => ({ ...r, private: true }))
  shadow.sync(held)
  check({ ...session, records: held })
  shadow.sync(session.records)
  check(session)
})

test('超过画布原文上限时不截半个数、补半句话或生成引用', () => {
  const text = '讲解员在今天上午清点入口发出的临时通行证有三张，另一位值班员下午清点侧门发出的临时通行证有五张'
  assert.ok(Array.from(text).length > fieldTextLimits.point)
  const { labels, session } = show(text + '。')
  assert.ok(!labels.includes(text))
  assert.ok(session.outline.flatMap(t => t.points).every(p => text.includes(p) && p.length <= fieldTextLimits.point))
})
