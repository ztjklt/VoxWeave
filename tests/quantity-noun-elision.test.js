import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { pointEvidence } from '../src/engine/evidence.js'
import { stageView } from '../src/editorial.js'
import { projectStage } from '../src/engine/project.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { createShadow } from '../src/engine/adapters.js'

function exercise(...inputs) {
  const source = streamProjector('whisper-speakers')
  let placed
  const steps = inputs.map((input, i) => {
    const event = { time: i * 5000 + 4000, at: i * 5, to: i * 5 + 4, speaker: 1,
      ...(typeof input === 'string' ? { final: input } : input) }
    const { graph } = source.advance(event)
    placed = stabilizeField(graph, placed)
    const simple = layoutField(placed, { simpleMotion: true })
    const full = layoutField(placed, { simpleMotion: false })
    assert.deepEqual(simple.nodes.map(n => [n.id,n.label]), full.nodes.map(n => [n.id,n.label]))
    return { labels: simple.nodes.map(n => n.label), links: simple.wires.filter(w => w.label) }
  })
  return { steps, live: source.session() }
}

for (const phrase of [
  '第一队拾到2枚徽章，第二队拾到4枚',
  '左侧安了三扇窗，右侧安了两扇',
  '第一船带回五箱陶罐，第二船带回3箱',
  '白色要四卷，蓝色只要两卷彩带',
  '前排摆了八张凳子，后排摆了六张',
  '一楼有两盏灯，二楼有三盏灯',
  '今天来了四名同学，昨天也有三名同学',
]) {
  test('同一短定稿只保留原句，不展开物名或计算关系 · ' + phrase, () => {
    const { steps, live } = exercise(phrase + '。')
    assert.ok(steps[0].labels.includes(phrase))
    assert.equal(steps[0].links.length, 0)
    assert.equal(live.records[0].text, phrase + '。')
    assert.equal(live.records.length, 1)
    assert.ok(!live.spokenEdits?.length)
  })
}

test('分项和明说的合计各回到自己的来源，同一条原话没有补字、改单位或拆成两条', () => {
  const inputs = ['第一队拾到2枚徽章，第二队拾到4枚。', '总共拾到了6枚徽章。']
  let live = { id: 'qa-noun', speech: 'whisper-speakers', writer: 'excerpt',
    title: '现场试讲', page: 0, records: [], outline: [], sources: {} }
  const shadow = createShadow(live.id)
  let projection
  for (const [i,text] of inputs.entries()) {
    const record = { text, recorded: true, speaker: '发言人1' }
    const records = [...live.records, record]
    shadow.sync(records)
    const { outline, sources } = recordedExcerpt(live, record, i, shadow.rows)
    live = { ...live, records, outline, sources }
    projection = projectStage(stageView(live), shadow, {}, projection)
    const refs = pointEvidence(projection, shadow.rows)
    assert.equal(refs.length, i + 1)
    for (const [j, ref] of refs.entries()) {
      assert.equal(ref.label, inputs[j].slice(0,-1))
      assert.deepEqual(ref.links, [{ index: j, role: '原话' }])
    }
    assert.equal(projection.knowledge.edges.length, 0)
    if (!i) assert.doesNotMatch(JSON.stringify(projection.graph.branches), /6枚|4枚徽章/u)
  }
  // The old outline remains the edit target, never a guessed new field.
  assert.equal(live.outline[0].points[0], '第一队拾到2枚徽章')
})

test('单位截断、名词不同、型号、否定、三项都不触发扩展', () => {
  for (const phrase of [
    '第一段走了五公里，第二段走了三公',
    '甲车有两箱香料，乙车有三箱布料',
    '第一组没领到五支笔，第二组领了三支',
    '左边装了3袋米，右边装了4箱',
    '第一个是A7型机，第二个是B9型',
    '第1排有三盏灯，第2排有四盏，第3排有两盏',
  ]) assert.ok(!exercise(phrase + '。').steps[0].labels.includes(phrase), phrase)
})

test('跨人、独立定稿、遮罩、待核、撤下和更正都不能沿用旧上下文', () => {
  const phrase = '展柜里有九件陶器，门口还有三件'
  const final = phrase + '。'
  const [a, b] = phrase.split('，')
  const separate = exercise(a + '。', { final: b + '。', speaker: 2 })
  assert.ok(!separate.steps[1].labels.includes(phrase))
  for (const flags of [{ private: true }, { withdrawn: true }, { draft: true }, { speakerReview: 'uncertain' }])
    assert.doesNotMatch(exercise({ final, ...flags }).steps[0].labels.join(''), /陶器|门口/u)
  const withdrawal = exercise(final, '撤回上一句。')
  assert.ok(withdrawal.steps[0].labels.includes(phrase))
  assert.doesNotMatch(withdrawal.steps[1].labels.join(''), /陶器|门口/u)
  const changed = exercise(final, '更正一下，门口有四件。')
  assert.ok(!changed.steps[1].labels.includes(phrase))
  assert.ok(!changed.live.spokenEdits?.length)
})
