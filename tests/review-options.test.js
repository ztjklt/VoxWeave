import assert from 'node:assert/strict'
import test from 'node:test'
import { group2, liveOptions, reviewOptions } from '../src/modelGroup.js'

test('Flash 提炼和本机跟随不会默认启用额外的 Pro 复核', () => {
  assert.deepEqual(liveOptions('deepseek', true), {
    startExploring: true, threadMode: true, reviewStructure: false, reviewRelations: false,
  })
  assert.deepEqual(reviewOptions('deepseek'), { structure: false, relations: false, changed: false })
  assert.equal(liveOptions('deepseek', true, 'yes', 1).reviewRelations, false)
  assert.equal(liveOptions('deepseek', true, 'yes', 1).reviewStructure, false)
})

test('分区与关系按本场分别同意，切换模型不会沿用勾选', () => {
  for (const writer of ['deepseek', group2]) {
    for (const structure of [true, false]) for (const relations of [true, false]) {
      const choice = { writer, structure, relations }
      assert.deepEqual(reviewOptions(writer, choice), {
        structure, relations, changed: writer === group2 ? !structure || !relations : structure || relations,
      })
      const other = writer === group2 ? 'deepseek' : group2
      assert.deepEqual(reviewOptions(other, choice), reviewOptions(other))
      for (const w of ['excerpt', 'local', 'qwen', 'other']) {
        assert.equal(reviewOptions(w, choice).structure, false)
        assert.equal(reviewOptions(w, choice).relations, false)
      }
      for (const enabled of [true, false]) {
        const live = liveOptions(writer, enabled, structure, relations)
        assert.equal(live.reviewStructure, enabled && structure)
        assert.equal(live.reviewRelations, enabled && relations)
      }
    }
  }
})
