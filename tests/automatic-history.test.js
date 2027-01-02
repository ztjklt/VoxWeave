import test from 'node:test'
import assert from 'node:assert/strict'
import { publishScene } from '../src/composition.js'
import { stageView } from '../src/editorial.js'
import { legacyProjection } from '../src/legacyPublication.js'
import { cueList, findCorrections, manualFor, snapshot, sourcesFor } from '../src/playbook.js'
import { publicHistory, sceneAllowed } from '../src/publicHistory.js'
import { roundtable } from '../src/roundtable.js'
import { storyFor } from '../src/story.js'

test('讲者从自动选图的编排中发送当前内置画，历史可重开', () => {
  const view = legacyProjection(stageView(roundtable('talk')))
  const live = view.fallback
  const cues = cueList(live.records, live, true, [], 'talk').deck
  const cards = storyFor(cues, live, 'talk', [], findCorrections(live.records))
  const item = cards.find(c => c.kind === 'illustration')
  const ids = sourcesFor(item, live)
  const scene = publishScene(item, 'ink', true)
  const shot = snapshot(scene, item, live, live.records)
  assert.match(scene.img, /^data:image\/svg\+xml;base64,/)
  assert.equal(ids.length, 1)
  // Automatic art remains automatic in ordinary cue generation.
  assert.equal(manualFor(live).has(ids[0]), false)
  assert.equal(sceneAllowed(view, scene, ids), true)
  assert.deepEqual(publicHistory(view, [shot]), [shot])
  assert.equal(sceneAllowed(view, scene, []), false)
  assert.equal(sceneAllowed(view, scene, [ids[0], ids[0]]), false)
})

test('当前公开的自动图只能随唯一原文出现，不能补回撤下的同图或替代原件', () => {
  const src = 'data:image/png;base64,c2FtZQ=='
  const auto = { src, automatic: true }
  const text = '河畔开了很多花。'
  const data = {
    id: 'local', writer: 'excerpt', title: '春天',
    records: [{ text, at: '00:00' }, { text: '另一条路经过街角。', at: '00:04' }],
    outline: [
      { topicId: 'a', label: '河边', points: [text] },
      { topicId: 'b', label: '街道', points: ['另一条路经过街角'] },
    ],
    sources: { 河边: [0], 街道: [1] },
    photos: { 河边: auto },
  }
  const img = { kind: 'illustration', theme: 'ink', source: '原文', text, img: src }
  const permits = (updates, scene = img) => sceneAllowed(legacyProjection({ ...data, ...updates }), scene, [0])
  assert.equal(permits({}), true)
  assert.equal(permits({ photos: {} }), false)
  assert.equal(permits({ photos: { 街道: auto } }), false)
  assert.equal(permits({ sources: { 河边: [0, 1] } }), false)
  assert.equal(permits({ sources: { 河边: [0], 街道: [0] } }), false)
  assert.equal(permits({ photos: { 河边: { ...auto, src: 'data:image/png;base64,b3RoZXI=' } } }), false)
  assert.equal(permits({ records: data.records.map(r => ({ ...r, private: true })) }), false)
  const request = '请看原件中的河岸照片。'
  const records = [{ ...data.records[0], text: request }, data.records[1]]
  assert.equal(permits({ records }), false)
  assert.equal(permits({}, { ...img, text: request }), false)
  assert.equal(permits({ records, photos: { 河边: { src } } }, { ...img, text: request }), true)
})
