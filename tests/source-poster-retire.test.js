import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage, screenSources } from '../src/engine/project.js'
import { publicationRights, revoked } from '../src/engine/publication.js'
import { appendExcerpt, transcriptRows } from '../src/corrections.js'
import { identifyTopics } from '../src/topicFlow.js'
import { stageView } from '../src/editorial.js'
import { layoutField } from '../src/fieldLayout.js'
import { illustrationCue } from '../src/pen/library.js'

const illustrations = [
  { id:'map', title:'候鸟迁徙图', src:'data:image/png;base64,bWFw' },
  { id:'drawing', title:'巢箱剖面图', src:'data:image/png;base64,YmlyZA==' },
]
const nest = '请看巢箱剖面图。'
const migration = '请看候鸟迁徙图。'
const decline = '这张图先不要展示。'
function view(lines, previous, cards = illustrations) {
  const records = transcriptRows(lines.map((line, i) => ({
    recorded: true, speaker:'甲', begin:i * 3, end:i * 3 + 2,
    ...(typeof line === 'string' ? {text:line} : line),
  })))
  let content = { outline: [], sources: {} }
  for (const [i, row] of records.entries()) content = appendExcerpt(content.outline, content.sources, row, i)
  const live = {
    ...content, records, outline: identifyTopics(content.outline), title:'野外观察', id:'sample',
    speech:'whisper', writer:'excerpt', theme:'ink', autoArt:false,
  }
  const shadow = createShadow(live.id)
  shadow.sync(live.records, [], { restoring: true })
  const projection = projectStage(stageView(live), shadow, { presentationCards:cards }, previous?.projection)
  const rights = publicationRights(live, projection, shadow.rows, false)
  return {
    projection, rights, masked: screenSources(live, shadow.rows).masked,
    json: JSON.stringify(projection.graph), images: [...rights.posters.values()],
  }
}
const [a, b] = illustrations.map(card => card.src)
test('a withheld image instruction retires its immediate image and invalidates a held view', () => {
  const first = view([nest])
  assert.deepEqual(first.images, [b])
  const after = view([nest, decline], first)
  assert.equal(after.masked.length, 1)
  assert.deepEqual(after.images, [])
  assert.equal(revoked(first.rights, after.rights), true)
  assert.ok(!after.json.includes(decline) && !after.json.includes(b))
  assert.doesNotMatch(after.json, /posterVeto|撤图|不要展示|sourceId/)
  assert.deepEqual(view([nest, decline]).images, [])
  assert.deepEqual(view([nest, decline, '现在大家可以提问了。'], after).images, [])
  assert.deepEqual(view([nest, decline, nest], after).images, [b])
  assert.deepEqual(view([nest, decline, nest], after, []).images, [])
})
test('an image veto has narrow scope even after reopening', () => {
  const first = view([migration, nest])
  assert.deepEqual(first.images, [a, b])
  const after = view([migration, nest, decline], first)
  assert.deepEqual(after.images, [a])
  assert.ok(after.json.includes(a) && !after.json.includes(b))
  assert.deepEqual(view([migration, nest, decline]).images, [a])
  assert.deepEqual(view([nest, '接下来介绍团队。', decline]).images, [b])
})
test('do not read unverified or private records as speaker instructions', () => {
  for (const override of [
    {speaker:'乙'}, {speakerReview:true}, {draft:true}, {partial:true}, {private:true},
    {provisional:true}, {final:false}, {checking:true}, {gapReview:true}, {captionCheck:true},
    {imported:true}, {recorded:false}, {withdrawn:true}, {begin:9,end:11},
  ]) {
    const actual = view([nest, {text:decline,...override}])
    assert.deepEqual(actual.images,[b], JSON.stringify(override))
    assert.ok(!actual.json.includes(decline))
  }
})
test('a question, report, unrelated private line or hypothetical prohibition confers no authority', () => {
  for (const text of [
    '这张图先不要展示吗？', '同事说这张图先不要展示。', '我没说这张图先不要展示。',
    '如果这张图先不要展示，我们就跳过。', '不要展示我的电话。', '不要展示另一张图。',
  ]) assert.deepEqual(view([nest,text]).images, [b], text)
})


test('撤下原图也不应在相同位置再用自动图库把内容补回来', () => {
  const card = {...illustrations[0], title:'舞台插图'}
  const show = '现在请看舞台插图。'
  for (const instruction of [decline, '请撤下这张图。']) {
    const before = view([show],null,[card])
    assert.deepEqual(before.images,[a])
    const after = view([show,instruction],before,[card])
    assert.deepEqual(after.images,[])
    const point = after.projection.graph.branches.flatMap(b=>b.groups.flatMap(g=>g.items))
      .find(p=>p.text?.includes('舞台'))
    assert.ok(point)
    assert.equal(point.allowArt,false)
    const world=layoutField(after.projection.graph,{ simpleMotion:true })
    const n=world.byId.get(point.id)
    assert.ok(n && n.paperBlank)
    assert.equal(illustrationCue(n),undefined)
    assert.ok(!n.artSlot && !n.penKey && !n.performance && !n.image)
    assert.deepEqual(view([show,instruction,show],after,[card]).images,[a])
  }
})
