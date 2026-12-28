import test from 'node:test'
import assert from 'node:assert/strict'
import { albumPractice, voiceRehearsal } from '../src/voiceRehearsal.js'
import { layoutField } from '../src/fieldLayout.js'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { nextPicture } from '../src/motion/album.js'
import { createCanvas } from '@napi-rs/canvas'
import { paintPerformance } from '../src/motion/painting.js'

test('连播从公开上屏内容选图，收起镜头后同一节点保留在画布上', () => {
  const shadow = createShadow('album', () => 0)
  let previous
  const { lines } = voiceRehearsal('album')
  const pictures = []
  for (let i = 0; i <= lines.length; i++) {
    const live = { id: 'album', ...albumPractice(i) }
    assert.deepEqual(
      live.records.map((r) => r.text),
      lines.slice(0, i).map((row) => row[3]),
    )
    shadow.sync(
      live.records,
      live.outline.map((b) => ({ label: b.label })),
    )
    previous = projectStage(stageView(live), shadow, { playable: () => false }, previous)
    const world = layoutField(previous.graph)
    const shot = (i ? world.byId.get(world.activeId) : world.nodes[0]).performance
    assert.ok(shot)
    assert.equal(shot.phrase, i ? live.records.at(-1).text : live.title)
    if (shot.picture) assert.ok(shot.phrase.includes(shot.word))
    pictures.push(shot.picture || shot.kind)
    if (i) assert.equal(world.nodes.filter((n) => !!n.performance).length, i)
  }
  assert.deepEqual(pictures, [
    'garden',
    'garden',
    'river',
    'aside',
    'river',
    'workshop',
    'orbit',
    'cinema',
    'aside',
    'garden',
  ])
})
test('提到画面需同一句稳定两次。新句、撤回、截断、定稿与改口都不能触发临时画', () => {
  const a = { text: '湖面', serial: 2 },
    b = { text: '湖面很安静', serial: 2 }
  assert.equal(nextPicture(a, b)?.picture, 'river')
  for (const patch of [
    { serial: 3 },
    { final: true },
    { withdrawn: true },
    { private: true },
    { clipped: true },
    { speakerReview: 'change' },
    { text: '湖面说错了' },
    { text: '躲开镜头' },
  ]) {
    assert.equal(nextPicture(a, { ...b, ...patch }), undefined)
    assert.equal(nextPicture({ ...a, ...patch }, b), undefined)
  }
})
test('自带素材和动图有完整图文位置，保留原图、来源和整句', () => {
  for (const extra of [{ poster: true }, { generated: true }, {}]) {
    const point = {
      id: 't',
      text: '这张照片是我在春天拍的',
      detail: '当时湖面很安静',
      image: 'data:image/gif;base64,R0lGODlh',
      ...extra,
    }
    const g = {
      engineVersion: 2,
      activeId: 't',
      narrated: true,
      theme: 'ink',
      sceneMode: 'auto',
      branches: [{ id: 'a', label: '片段 1', groups: [{ id: 'b', label: '', items: [point] }] }],
    }
    const n = layoutField(g).byId.get('t')
    assert.ok(n.folio)
    assert.equal(n.w, 800)
    assert.equal(n.image, point.image)
    assert.equal(n.label, point.text)
    assert.equal(n.detail, point.detail)
    assert.equal(n.generated, extra.generated)
    assert.equal(n.performance, undefined)
  }
})
test('五类图过入场后依然会动；减弱动效时相同原话保持一致', () => {
  const g = createCanvas(800, 424).getContext('2d')
  for (const [picture, word] of [
    ['orbit', '数据'],
    ['garden', '花开'],
    ['cinema', '电影'],
    ['workshop', '智能体'],
    ['river', '小船'],
  ]) {
    const shot = { kind: 'spread', picture, word, phrase: '我想介绍一下' + word }
    const draw = (time, still) => {
      paintPerformance(g, shot, { landscape: true, age: time, time, pictureTime: time, still })
      return Buffer.from(g.getImageData(364, 70, 415, 286).data)
    }
    assert.ok(!draw(4, false).equals(draw(6.65, false)), picture)
    assert.ok(draw(4, true).equals(draw(7, true)), picture)
  }
})
