import test from 'node:test'
import assert from 'node:assert/strict'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'
import { fieldIllustrations } from '../src/fieldIllustrations.js'
import { plates } from '../src/inkArt.js'

function page(point) {
  return { engineVersion:2, theme:'ink', sceneMode:'talk', narrated:true, activeId:'item',
    branches:[{ id:'topic', label:'片段 1', groups:[{ id:'group', label:'',
      items:[{ id:'item', role:'claim', ...point }] }] }] }
}
const points = (graph) => graph.branches[0].groups[0].items
const map = (g, options) => layoutField(g, { simpleMotion:true, ...options })

test('当页有确切图文时缩入分支，保留标题、原句、强调词与父级连线', () => {
  for (const text of ['日出时我们沿着湖面划船。', '花园里的蝴蝶落在花瓣上。', '放映厅里有一台老放映机。']) {
    const graph = page({ text })
    stagePerformances(graph)
    const save = structuredClone(graph)
    const source = points(graph)[0].performance
    assert.equal(source.kind, 'spread')
    assert.notEqual(source.picture, 'verse')
    assert.ok(text.includes(source.word))
    const world = map(graph)
    const node = world.byId.get(world.activeId)
    assert.deepEqual(node.performance, { ...source, layout:'map' })
    assert.equal(node.label, text)
    assert.equal(world.wires.find(w=>w.to===node.id)?.from, 'topic')
    assert.ok(node.w < layoutField(graph).byId.get(node.id).w)
    assert.ok(Math.abs(node.w / node.h - 800 / 424) < 1e-8)
    assert.deepEqual(graph, save)
    assert.equal(map(graph, { scenes:false }).byId.get(node.id).performance, undefined)
  }
})

test('旧图、仅排版页、提问、未公开项和指定配图都不能占用自动插画', () => {
  const text = '花园里有一朵花。'
  const graph = page({ text })
  stagePerformances(graph)
  const { performance } = points(graph)[0]
  assert.equal(performance.kind, 'spread')
  for (const patch of [
    { text:'另一句讲述。' }, { private:true }, { withdrawn:true }, { provisional:true },
    { draft:true }, { speakerReview:true }, { final:false }, { role:'question' },
    { artSlot:'hold' }, { image:plates.lake }, { hasNotes:true },
    { performance:{ ...performance, picture:'verse' } }, { performance:{ ...performance, id:'gone' } },
    { performance:{ ...performance, owner:'other' } }, { performance:{ ...performance, word:'无关词' } },
  ]) {
    const item = map(page({ text, performance, ...patch })).byId.get('item')
    assert.equal(item.performance, undefined)
  }
})

test('本地通用贴图遵守同名排除，讲者选图、原图、外部图与占位不丢失', () => {
  const local = { image:plates.lab, autoPhoto:true }
  for (const [text, kind] of [
    ['我们拿来一支试管。', 'lab'],
    ['音频取样率有变化。', undefined],
    ['这只是文件目录。', undefined],
    ['门口停着一辆自行车。', 'bicycle'],
    ['云端配送服务。', undefined],
  ]) {
    const world = map(page({ ...local, text }))
    assert.equal(world.byId.get('item').image, undefined)
    assert.equal(fieldIllustrations(world.nodes).get('item')?.kind, kind)
  }
  for (const other of [{ autoPhoto:false }, { image:'data:image/png;base64,AA==' },
    { generated:true }, { poster:{ id:'example' } }, { artSlot:'hold' }]) {
    const point = { text:'我们拿来一支试管。', ...local, ...other }
    assert.equal(map(page(point)).byId.get('item').image, point.image)
  }
})
