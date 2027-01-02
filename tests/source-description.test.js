import test from 'node:test'
import assert from 'node:assert/strict'
import { requestedMedium } from '../src/sourceMedia.js'
import { offerOriginalPicker } from '../src/presentation.js'
import { permittedArtwork } from '../src/artPlan.js'
import { arrange } from '../src/composition.js'
import { legacyProjection } from '../src/legacyPublication.js'
import { snapshot } from '../src/playbook.js'
import { publicHistory } from '../src/publicHistory.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'
import { appendExcerpt, transcriptRows } from '../src/corrections.js'
import { identifyTopics } from '../src/topicFlow.js'
import { layoutField } from '../src/fieldLayout.js'
import { fieldIllustrations } from '../src/fieldIllustrations.js'

const src = 'data:image/png;base64,cGFnZQ=='
const chosen = 'data:image/png;base64,bWluZQ=='
const shelf = { cards: [{ id: 'd', title: '附录', visibility: 'manual', src }] }
const prompt = text => offerOriginalPicker(shelf, { text })

function frame(text, cards = [], manual = false) {
  const records = transcriptRows([{ recorded: true, speaker: '讲者', begin: 0, end: 4, text }])
  const excerpt = appendExcerpt([], {}, records[0], 0)
  const outline = identifyTopics(excerpt.outline)
  const label = outline[0].label
  const photos = manual ? { [label]: { src: chosen, automatic: false } } : {}
  const stage = stageView({
    ...excerpt, outline, records, photos, id: 'desc', title: '现场说明', writer: 'excerpt',
    motionSession: true, sceneMode: 'auto', theme: 'ink', autoArt: true,
  })
  const shadow = createShadow(stage.id)
  shadow.sync(records, [], { restoring: true })
  const { graph } = projectStage(stage, shadow, { presentationCards: cards })
  const point = graph.branches.flatMap(b => b.groups.flatMap(g => g.items))[0]
  assert.ok(point?.text)
  const notes = [true, false].map(simpleMotion =>
    layoutField(graph, { simpleMotion, scenes: true }).byId.get(point.id))
  const scene = { kind: 'illustration', text, source: '原文', theme: 'ink', img: '/art/ink-camera.webp' }
  const shot = snapshot(scene, { indices: [0] }, stage, records)
  return { point, notes, stage: stage.photos[label], history: publicHistory(legacyProjection(stage), [shot]) }
}

test('图内位置、证据陈述、跨页引用保留原话，两种画布和回放均不拿题材画替代', () => {
  for (const text of [
    '照片中可以看到山上的灯塔。', '这张表画的是菜市场摊位的分布。', '图三反映的是公交车的运行方向。',
    '图上显示，海边停着两艘渔船。', '视频里可以看到海豚跃出水面。', '画面左侧是一座高楼。',
    '从这张表格上可以读出两个月的销量。', '卫生院布局图上标了两个出口。', '位置见下表。',
    '临时车站的位置请参见手册第十二页。', '如图３所示，车库布置在地下。', '铁路线路详见附图。',
  ]) {
    assert.equal(requestedMedium(text), 'original', text)
    assert.equal(prompt(text), false, text)
    assert.equal(permittedArtwork(text), false, text)
    assert.equal(permittedArtwork(text, true), false, text)
    assert.ok(!arrange([{ text }]).some(c => c.img), text)
    const { point, notes, stage, history } = frame(text)
    assert.deepEqual(history, [], text)
    assert.ok(!stage && !point.image, text)
    for (const n of notes) {
      assert.ok(n?.label && !n.image && !n.penKey, text)
      assert.ok(!n.performance || n.performance.variant === 'quote', text)
      assert.equal(fieldIllustrations([n]).size, 0, text)
    }
  }
})

test('听到已开放图名可直接对应原页，未开放时留字，具体手选图优先', () => {
  for (const [text, title] of [
    ['楼梯剖面图清楚展示了楼梯的走向。', '楼梯剖面图'],
    ['公园路线图上有一条河。', '公园路线图'],
  ]) {
    const card = { id: 'a', title, src, visibility: 'auto' }
    const held = frame(text, [card])
    assert.ok(held.point.poster)
    assert.ok(held.notes.every(n => n.image === src))
    assert.ok(frame(text, [card], true).notes.every(n => n.image === chosen))
    for (const visibility of ['manual', 'private']) {
      assert.ok(frame(text, [{ ...card, visibility }]).notes.every(n => !n.image && !n.penKey))
    }
    assert.equal(prompt(text), false)
  }
})

test('描述和读书顺序不自动催讲者选图，明确调图照常给入口', () => {
  for (const text of ['现在这张照片里能看见一座塔。', '这是我拍的雨林照片。', '读完第十页再休息。']) {
    assert.equal(prompt(text), false, text)
  }
  for (const text of ['请看我的原图。', '请打开讲义第三页。', '把那张截图放出来。']) {
    assert.equal(prompt(text), true, text)
  }
})

test('远景、拍摄与绘图、设备操作不等同于引用，公开搜图没有变成点名原件', () => {
  for (const text of [
    '站在山上能看到一片稻田。', '这台视频显示器还能修好。', '手表上显示的是当地时间。',
    '纸质地图上周就印好了。', '工程师在图纸上写了自己的名字。', '构图上要注意留白。',
    '我们试图显示运行速度。', '他在给图上色。', '远处的船就像照片里看到的一样。',
    '我们在窗边拍了一张照片。', '请画一张图中出现的火车。', '把图中看到的景色画出来。',
  ]) {
    assert.equal(requestedMedium(text), undefined, text)
    assert.equal(prompt(text), false, text)
  }
  for (const text of ['请找一张灯塔的照片。', '请从公开图库中搜一张湿地实景图。']) {
    assert.equal(requestedMedium(text), 'photo', text)
    assert.equal(prompt(text), false, text)
  }
})
