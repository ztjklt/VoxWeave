import test from 'node:test'
import assert from 'node:assert/strict'
import { stagePerformances } from '../src/motion/score.js'
import { mapTextPanel, motionPanel } from '../src/motionScore.js'
import { layoutField } from '../src/fieldLayout.js'

test('命名章节的书写动作仍属于完整页，简洁正文不会伪造引文来源',()=>{
  for (const [role,text] of [['claim','相邻记录保持独立'],['question','如何安排复核？']]) {
    const graph={engineVersion:2,theme:'ink',narrated:true,sceneMode:'auto',activeId:'n',
      branches:[{id:'c',label:'记录规则',groups:[{id:'g',label:'',items:[{id:'n',role,text}]}]}]}
    stagePerformances(graph)
    const full=layoutField(graph).byId.get('n')
    assert.equal(full.performance?.writeMark,true)
    assert.equal(full.performance?.quotation,undefined)
    assert.equal(mapTextPanel(full),full)
    const simple=layoutField(graph,{simpleMotion:true}).byId.get('n')
    assert.equal(simple.performance,undefined)
    assert.equal(simple.label,text)
    assert.equal(mapTextPanel(simple),simple)
  }
})

function checkQuotations({ assert, stagePerformances, layoutField, mapTextPanel, motionPanel }) {
  function graph(text) {
    const point = { id: 'p', role: 'claim', text }
    return {
      engineVersion: 2, narrated: true, theme: 'ink', sceneMode: 'auto', activeId: point.id,
      branches: [{ id: 'b', label: '片段 1', groups: [{ id: 'g', label: '', items: [point] }] }],
    }
  }
  const point = g => g.branches[0].groups[0].items[0]
  const simple = g => layoutField(g, { simpleMotion: true })
  const shape = w => w.nodes.map(n => [n.id, n.x, n.y, n.w, n.h, n.font, n.label])
  const text = '各段主旨彼此有别'
  const input = graph(text)
  const baseline = simple(graph(text))
  stagePerformances(input, ['p'])
  const source = point(input).performance
  assert.equal(source?.picture, 'verse')
  assert.equal(source.quotation, true)
  const before = structuredClone(input)
  const check = g => {
    const world = simple(g)
    const node = world.byId.get('p')
    assert.equal(world.activeId, 'p')
    assert.equal(world.nodes.find(n => n.id === 'p'), node)
    assert.deepStrictEqual(node.performance, { ...point(g).performance, layout: 'map' })
    assert.deepStrictEqual(shape(world), shape(baseline))
    assert.equal(motionPanel(node), motionPanel(baseline.byId.get('p')))
    const face = mapTextPanel(node)
    assert.equal(face.label, text)
    assert.equal(Object.hasOwn(face, 'performance'), false)
    assert.ok(Object.hasOwn(node, 'performance'))
  }
  check(input)
  check(structuredClone(input))
  assert.deepStrictEqual(input, before)
  const full = layoutField(input).byId.get('p')
  assert.deepStrictEqual(full.performance, source)
  assert.equal(mapTextPanel(full), full)
  assert.equal(layoutField(input, { simpleMotion: true, scenes: false }).byId.get('p').performance, undefined)

  // Invalidating one permission, ownership or source check must suffice.
  for (const flags of [
    { withdrawn: true }, { private: true }, { provisional: true }, { draft: true },
    { speakerReview: true }, { final: false }, { role: 'question' },
    { text: '依据已经修订' }, { artSlot: { state: 'pending', kind: 'photo' } },
    { performance: { ...source, owner: 'gone' } },
    { performance: { ...source, phrase: '旧版内容' } },
    { performance: { ...source, source: '异源内容' } },
  ]) {
    const g = structuredClone(input)
    Object.assign(point(g), flags)
    assert.equal(simple(g).byId.get('p')?.performance, undefined)
  }

  // Mutate only this synthetic control. A shape-preserving projection must
  // carry through an actual word, an absent key and an own undefined exactly.
  const { accent, ...withoutAccent } = source
  assert.equal(accent, '')
  for (const fields of [{ accent: '主旨' }, { accent: undefined }, { accent: null }, {}]) {
    const g = structuredClone(input)
    point(g).performance = { ...withoutAccent, ...fields }
    check(g)
  }
  const stale = structuredClone(input)
  point(stale).performance = { ...source, quotation: false }
  assert.equal(simple(stale).byId.get('p').performance, undefined)
  const receipt = graph('我核对这张收据，总额是64元。')
  stagePerformances(receipt)
  const actor = simple(receipt).byId.get('p')
  assert.equal(actor.performance?.kind, 'receipt')
  assert.equal(mapTextPanel(actor), actor)
}

test('简洁视图保留公开引文，不复用撤回或归属不明的动作', () => {
  checkQuotations({ assert, stagePerformances, layoutField, mapTextPanel, motionPanel })
})
