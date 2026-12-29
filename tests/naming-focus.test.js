import test from 'node:test'
import assert from 'node:assert/strict'
import { motionPoint } from '../src/motionScore.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { stageView } from '../src/editorial.js'
import { identifyTopics } from '../src/topicFlow.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'

const cases = [
  ['我们想到了一个新词，叫三色套版。', '三色套版'],
  ['大家为这部作品起了个名字，叫：海面涟漪。', '海面涟漪'],
  ['我给它取了个名称，叫Leaf Cache。', 'Leaf Cache'],
  ['大家给这种方法想了一个词，叫，交错编织。', '交错编织'],
  ['大家给它取了个名字，叫山谷流域雨水汇集分析仪。', '山谷流域雨水汇集分析仪'],
]

for (const [text, name] of cases) {
  test('近景仍有完整名称，撤下后同一投影不再出现 · ' + name, () => {
    const row = { text, recorded: true, speaker: '甲', at: '00:00', to: '00:02' }
    const live = {
      id: 'test',
      title: '现场',
      theme: 'ink',
      writer: 'excerpt',
      speech: 'whisper',
      outline: [],
      sources: {},
      records: [],
      photos: {},
    }
    const shadow = createShadow(live.id, () => 0)
    shadow.sync([row])
    const patch = recordedExcerpt(live, row, 0, shadow.rows)
    const session = { ...live, ...patch, outline: identifyTopics(patch.outline), records: [row] }
    const approved = projectStage(stageView(session), shadow)
    for (const simpleMotion of [true, false]) {
      const world = layoutField(stabilizeField(approved.graph), { simpleMotion })
      const node = world.byId.get(world.activeId)
      const shot = motionPoint(node, world.byId.get(node.inside) || world.byId.get(node.owner))
      assert.ok(node.label.includes(name))
      if (simpleMotion) {
        assert.equal(shot?.naming?.label, name)
        assert.ok(text.includes(shot.text))
        assert.ok(shot.naming.font >= 29)
        assert.ok(!shot.naming.intro || shot.naming.lead < shot.naming.font)
      } else {
        assert.ok(node.performance.phrase.includes(name))
        assert.ok(text.includes(node.performance.phrase))
      }
    }
    const later = { ...session, records: [{ ...row, withdrawn: true }] }
    shadow.sync(later.records)
    const revoked = projectStage(stageView(later), shadow, { hidden: true }, approved)
    assert.ok(!JSON.stringify(revoked.graph).includes(name))
  })
}

test('不从推断的父分支、无关详情或问句借名称', () => {
  const parent = { id: 'root', label: '采石计划' }
  const node = {
    id: 'leaf',
    owner: parent.id,
    label: '叫采石计划',
    composition: 'single',
    panel: true,
    kind: 'note',
    detail: '想了个名字，叫采石计划。',
  }
  for (const patch of [
    { label: '叫别的名称' },
    { detail: '有人提议取个名字，叫采石计划。' },
    { detail: '暂时想了个名字，叫采石计划。' },
    { detail: '我给它取个名字，叫采石计划吗？' },
    { detail: '有了一个名称。' },
    { detail: '' },
    { composition: 'compare' },
    { image: 'data:preview' },
  ])
    assert.equal(motionPoint({ ...node, ...patch }, parent)?.naming, undefined)
})

test('独立命名只在自动跟随居中。总览、第二个事实和带内容的标题保留整张图', async () => {
  const { narrationView, resolveFieldView, insideFrame } = await import('../src/fieldCamera.js')
  const { soloName } = await import('../src/motionScore.js')
  for (const [text] of cases) {
    const row = { text, recorded: true, at: '00:00', to: '00:02' }
    const live = {
      id: 'focus',
      title: '现场',
      theme: 'ink',
      writer: 'excerpt',
      speech: 'whisper',
      outline: [],
      sources: {},
      records: [],
      photos: {},
    }
    const shadow = createShadow(live.id, () => 0)
    shadow.sync([row])
    const patch = recordedExcerpt(live, row, 0, shadow.rows)
    const session = { ...live, ...patch, outline: identifyTopics(patch.outline), records: [row] }
    const graph = stabilizeField(projectStage(stageView(session), shadow).graph)
    const world = layoutField(graph, { simpleMotion: true })
    const leaf = world.byId.get(world.activeId)
    const root = world.byId.get(leaf.owner)
    assert.equal(soloName(world), true)
    for (const [w, h] of [
      [1024, 574],
      [1280, 600],
      [1920, 920],
      [3840, 1900],
      [390, 610],
    ]) {
      const near = narrationView(world, w, h)
      assert.equal(near.x, leaf.x)
      assert.equal(near.y, leaf.y)
      assert.ok(insideFrame(leaf, near, w, h))
      const wide = resolveFieldView(world, { fit: true }, w, h)
      assert.ok(insideFrame(root, wide, w, h, 1.001))
      assert.ok(insideFrame(leaf, wide, w, h, 1.001))
    }
    const [wire] = world.wires
    for (const delta of [
      { nodes: [...world.nodes, { id: 'third' }] },
      { previewFocus: root.id },
      { simpleMotion: false },
      { narration: false },
      { bridge: { id: 'bridge' } },
      { connections: [{ from: root.id }] },
      { wires: [{ ...wire, label: '因为' }] },
      { wires: [{ ...wire, kind: 'reference' }] },
      { wires: [] },
      { wires: [wire, wire] },
      { activeId: root.id },
    ])
      assert.equal(soloName({ ...world, ...delta }), false)
    for (const [target, delta] of [
      [root, { image: 'data:image/png;base64,' }],
      [root, { detail: '另有说明' }],
      [root, { label: '其他标题' }],
      [root, { mark: true }],
      [root, { hasNotes: true }],
      [leaf, { artSlot: { state: 'pending' } }],
      [leaf, { annotation: true }],
      [leaf, { hasNotes: true }],
      [leaf, { image: 'data:image/png;base64,' }],
    ]) {
      const byId = new Map(world.byId).set(target.id, { ...target, ...delta })
      assert.equal(soloName({ ...world, byId }), false)
    }
  }
})

test('终止句号不占第二行，保留原话及问句、数值与限定的实际差异', () => {
  const text = '本次记录保留三个样本'
  for (const detail of [
    text,
    text + '。',
    text + '？',
    text + '！',
    text + '，只供参考。',
    '本次记录保留十三个样本。',
  ]) {
    const item = { id: 'pt', text, detail, visual: 'text' }
    const g = {
      engineVersion: 2,
      narrated: true,
      activeId: 'pt',
      branches: [{ id: 't', label: '记录说明', groups: [{ items: [item] }] }],
    }
    const point = layoutField(g, { simpleMotion: true }).byId.get('pt')
    assert.equal(point.label, text)
    assert.equal(point.detail, detail === text || detail === text + '。' ? '' : detail)
    assert.equal(item.detail, detail)
  }
})
