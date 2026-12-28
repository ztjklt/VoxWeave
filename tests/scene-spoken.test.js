import assert from 'node:assert/strict'
import test from 'node:test'
import { initialStory, storiesFor, storyAccent } from '../src/fieldStory.js'
import { plantingLead, sceneEvidenceSteps } from '../src/sceneEvidence.js'

// Dictated finals retain ASR wording, including the missing punctuation.
const inventory = '这个地区上面我们就评估过当时是有八条原生态的河涌大概一千多亩的红树上面生态价值挺好的'
const damage =
  '好可怜我们发现的时候其实它已经把那个地方大概推平了有五条河涌基本给填埋上面有大概七百亩的红树给砍了'
const promise = '两岸的300多亩红树也会保留下来而且最重要就是他们答应之后这个地方重建完以后就会补种700亩红树'
const accent = (text, draft = false) => storyAccent(text, initialStory('wetland'), draft)

test('unpunctuated inventory keeps each count with its own feature', () => {
  for (const draft of [true, false]) {
    assert.deepEqual(accent(inventory, draft).items, [
      { key: 'survey-water', label: '八条原生态河涌' },
      { key: 'survey-trees', label: '大概一千多亩红树' },
    ])
  }
  assert.deepEqual(
    accent('当时是有二条原生态的河冲约九十亩红树').items.map((i) => i.label),
    ['二条原生态河涌', '约九十亩红树'],
  )
})

test('three consecutive observations retain the order, extents and affected quantities', () => {
  const mark = accent(damage)
  assert.equal(mark.layers, 'site trees water')
  assert.deepEqual(mark.items, [
    { key: 'grade-site', label: '岸地大致被推平' },
    { key: 'fill-water', label: '五条河涌基本被填埋' },
    { key: 'cut-trees', label: '大概七百亩红树被砍伐' },
  ])
  const incomplete = damage.replace('七百亩的红树给砍了', '700亩的')
  assert.deepEqual(accent(incomplete, true).items, mark.items.slice(0, 2))
  assert.deepEqual(
    sceneEvidenceSteps(damage, '湿地').map((s) => [s.impact, s.phase]),
    [
      ['site', 'damaged'],
      ['water', 'damaged'],
      ['trees', 'damaged'],
    ],
  )
})

test('补种预览只在明确时间条件时注明重建后', () => {
  for (const line of ['他们承诺重建、补种700亩红树', '他们答应补种红树', '取消重建后补种', '承诺重建后修路，后来承诺补种红树'])
    assert.equal(plantingLead(line), '计划补种')
  assert.equal(plantingLead(promise), '承诺重建后补种')
  assert.equal(accent(promise, true).items.at(-1).label, '承诺重建后补种700亩红树')
})

test('keeping existing trees and promising more are separate plans', () => {
  const mark = accent(promise)
  assert.deepEqual(mark.items, [
    { key: 'keep-trees', label: '拟保留300多亩红树' },
    { key: 'plant-trees', label: '承诺重建后补种700亩红树' },
  ])
  assert.ok(mark.steps.every((s) => s.phase === null && s.signal === 'plan'))
  const continuous = '他们口头承诺三条河涌原地保留' + promise
  assert.deepEqual(accent(continuous).items, [
    { key: 'keep-water', label: '拟原地保留三条河涌' },
    ...mark.items,
  ])
  assert.deepEqual(accent(promise.split('重建')[0], true).items, mark.items.slice(0, 1))
})

test('the published waterway observation also establishes grading of its adjoining terrain', () => {
  const point = { id: 'loss', text: '五条河涌被填平，地势已推平' }
  const expected = [
    { key: 'fill-water', label: '五条河涌被填埋' },
    { key: 'grade-site', label: '岸地被推平' },
  ]
  for (const text of [point.text, point.text.replace('，', '')]) {
    assert.deepEqual(accent(text).items, expected)
    assert.deepEqual(
      sceneEvidenceSteps(text, '', { actions: true }).map((s) => s.action),
      ['fill', 'grade'],
    )
  }
  const graph = {
    engineVersion: 2,
    branches: [{ label: '河涌生态', groups: [{ label: '生态破坏', items: [point] }] }],
  }
  const story = storiesFor(graph).get(point.id)
  assert.deepEqual([story.site, story.water, story.trees], ['damaged', 'damaged', 'intact'])
  assert.deepEqual(accent('这片湿地，地势已经被铲平了').items, expected.slice(1))
})

test('a title, a different site or an intervening clause cannot supply a terrain observation', () => {
  for (const text of [
    '地势已推平',
    '五条河涌被填平，接着去看停车场，地势已推平',
    '五条河涌被填平，隔壁地块的地势已推平',
    '河涌旁的农田被填平，地势已推平',
    '我们离开了湿地，地势已推平',
    '听说五条河涌被填平，地势已推平',
    '如果五条河涌被填平，地势已推平',
    '五条河涌被填平，地势还没有推平',
    '五条河涌被填平，地势已推平吗',
    '五条河涌被填平，地势已推平，我说错了',
  ]) {
    assert.ok(!sceneEvidenceSteps(text, '湿地', { actions: true }).some((s) => s.action === 'grade'), text)
  }
})

test('inferred boundaries respect scope, corrections and location', () => {
  for (const text of [
    '如果' + inventory,
    '听说' + damage,
    '听朋友说' + damage,
    '据传' + damage,
    '前提是' + damage,
    '没有证据说明' + damage,
    damage + '的话该怎么办',
    damage + '这只是谣传',
    damage + '这个消息有待证实',
    damage + '我刚才说错了',
    promise + '他们随后撤回了承诺',
    '是否' + promise,
    '湿地旁边的停车场已经推平了有五条河涌基本给填埋',
    '那片停车场他们已经把那个地方大概推平了有三条河涌被填埋了',
    damage + '说的是学校的操场',
    '说的是另一个地方' + damage,
    '演练的内容是' + damage,
  ])
    assert.equal(accent(text, true), null, text)
  assert.ok(!sceneEvidenceSteps(damage + '只是明年的计划', '湿地').some((s) => s.phase === 'damaged'))
})
