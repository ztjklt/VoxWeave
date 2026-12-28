import test from 'node:test'
import assert from 'node:assert/strict'
import { stagePerformances, previewIntent } from '../src/motion/score.js'
import { printPractice, voiceRehearsal } from '../src/voiceRehearsal.js'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { layoutField } from '../src/fieldLayout.js'

function publish(items) {
  const graph = {
    narrated: true,
    sceneMode: 'auto',
    activeId: items.at(-1).id,
    branches: [{ id: 'a', label: '片段 1', groups: [{ id: 'b', label: '', items }] }],
  }
  stagePerformances(graph)
  return graph.branches[0].groups[0].items
}
test('画布演出保留讲者的海报、指定素材和数字图表', () => {
  for (const extra of [
    { poster: true, image: 'poster' },
    { image: 'user' },
    { generated: true, image: 'gpt' },
    { mark: { kind: 'percent' } },
    { role: 'question' },
  ]) {
    const sample = { id: 'p0', text: '这张账单是四百元', ...extra }
    const items = publish([sample, { id: 'p1', text: '第一笔是五元' }])
    assert.deepEqual(items[0], sample)
    assert.ok(items.every((p) => !p.actorId && !p.performance))
  }
})
test('临时词只发动作，不透露数值，不把单个候选或否定当作确认', () => {
  for (const [kind, word] of [
    ['receipt', '第一笔138元'],
    ['software', '展开这个窗口'],
    ['media', '预览视频'],
    ['document', '翻开这张纸'],
  ]) {
    assert.equal(previewIntent(kind, '', word), '')
    assert.equal(previewIntent(kind, word, '先不要' + word), '')
    assert.ok(['expand', 'inspect'].includes(previewIntent(kind, word, word + '。')))
  }
})
test('试讲的每一章只使用当时听到的文字，情绪开场与六类对象各占一个分支，最后回访原账单', () => {
  const { lines } = voiceRehearsal('press')
  const shadow = createShadow('press', () => 0)
  const owners = new Set()
  const words = []
  let first, prior
  for (let i = 0; i < lines.length; i++) {
    const live = { id: 'press', ...printPractice(i + 1) }
    assert.deepEqual(
      live.records.map((r) => r.text),
      lines.slice(0, i + 1).map((line) => line[3]),
    )
    shadow.sync(
      live.records,
      live.outline.map((b) => ({ label: b.label })),
    )
    prior = projectStage(stageView(live), shadow, { playable: () => false }, prior)
    const world = layoutField(prior.graph)
    const shot = world.byId.get(world.activeId).performance
    assert.equal(shot?.phrase, lines[i][3])
    owners.add(shot.kind)
    if (i === 0) assert.equal(shot.kind, 'aside')
    if (shot.feeling) words.push(shot.feeling.word)
    if (lines[i][2] === '账单') first = shot.owner
    if (i === lines.length - 1) assert.equal(shot.owner, first)
  }
  assert.deepEqual(words, ['紧张', '纳闷', '没想到', '得意', '尴尬', '兴奋', '松了一口气'])
  assert.equal(owners.size, 7)
  assert.equal(prior.graph.branches.length, 7)
  assert.ok(prior.graph.branches.every((b) => b.subjectTitle))
})

test('原声回放保留公开原词，私密和撤回的句子不产生表情，能单独关掉表情而不改原话', async () => {
  const { measure } = await import('../scripts/motion/measure.mjs')
  const row = (id, final, extra = {}) => ({
    id,
    final,
    time: id * 5000,
    at: id * 5,
    to: id * 5 + 4,
    ...extra,
  })
  const input = {
    hints: '',
    provider: 'whisper',
    events: [
      row(1, '我有点得意，这是不能显示的。', { private: true }),
      row(2, '讲到这里，我有点紧张。'),
      row(3, '我松了口气，不能展示。', { withdrawn: true }),
      row(4, '我有点尴尬，那次已经结束了。'),
    ],
  }
  const items = (graph) => graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items))
  const frames = measure(input)
  for (const frame of frames) {
    assert.doesNotMatch(JSON.stringify(frame.graph), /得意|松了口气/)
    assert.equal(frame.graph.reactions, false)
  }
  const on = items(frames.at(-1).graph),
    off = items(measure(input, false).at(-1).graph)
  assert.deepEqual(
    on.map((p) => p.performance?.feeling?.word),
    ['紧张', '尴尬'],
  )
  assert.ok(!on[1].text.includes('尴尬') && on[1].detail.includes('尴尬'))
  assert.deepEqual(
    on.map((p) => p.text),
    off.map((p) => p.text),
  )
  assert.ok(off.every((p) => !p.performance && !p.feeling))
})
test('只在公开节点提到本人感受时画头像，不替换海报或给别人配表情', () => {
  for (const extra of [
    { poster: true, image: '海报' },
    { generated: true, image: '新图' },
    { role: 'question' },
  ]) {
    const [item] = publish([{ id: 'p1', text: '我有点紧张', ...extra }])
    assert.equal(item.performance, undefined)
  }
  for (const text of ['他有点紧张', '我没有紧张', '你是不是觉得我有点紧张？']) {
    const [item] = publish([{ id: 'p1', text }])
    assert.equal(item.performance, undefined)
  }
})
