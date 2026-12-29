import assert from 'node:assert/strict'
import test from 'node:test'
import { createShadow } from '../src/engine/adapters.js'
import { screenSources } from '../src/engine/project.js'
import { currentPoints, resolveSpokenChoice, spokenRevision } from '../src/engine/spokenEdits.js'
import { modelSource } from '../src/legacyPublication.js'

const local = ['whisper', 'whisper-speakers']
function trial(speech, request, first = '南坡采购32台', other = '北岸采购32台') {
  const speaker = speech === 'whisper' ? '' : '乙'
  const records = [first, other, request].map(text => ({ text: text + '。', recorded: true, speaker }))
  const outline = [first, other].map((p, n) => ({
    label: n ? '北岸' : '南坡', topicId: 't' + (n + 1), points: [p], pointSources: [n],
  }))
  const live = { id: 'local-edit', speech, writer: 'deepseek', records, outline, sources: { 南坡: [0], 北岸: [1] } }
  const journal = createShadow(live.id)
  journal.sync(records)
  return { live, journal, apply: () => spokenRevision(live, [2], journal.rows) }
}

test('两种本机听写都在提交模型前核对一条完整改口，保留同值另一方和讲者原话', () => {
  for (const speech of local) {
    const { live, apply } = trial(speech, '南坡采购更正为27台')
    const result = apply()
    assert.equal(result?.spokenEdits?.length, 1)
    assert.deepEqual(result.outline.map(b => b.points[0]), ['南坡采购27台', '北岸采购32台'])
    assert.equal(result.spokenEdits[0].priorRef, 0)
    assert.equal(result.spokenEdits[0].at, 2)
    assert.equal(live.records[0].text, '南坡采购32台。')
    Object.assign(live, result)
    assert.ok(apply().revisit)
  }
})

test('本机无归属改口仍须手选，手选本身不允许云端复用', () => {
  for (const speech of local) {
    const { live, apply, journal } = trial(speech, '采购改成41台')
    const pending = apply()
    assert.equal(pending?.choices?.length, 2)
    assert.equal(modelSource(live).available(2), false)
    const change = resolveSpokenChoice(live, 2, journal.rows, pending.choices[0].token)
    assert.equal(change?.spokenEdits?.[0]?.manual, true)
    Object.assign(live, change)
    assert.equal(modelSource(live).available(2), false)
    assert.doesNotMatch(JSON.stringify(modelSource(live)), /41台/u)
  }
})

test('无关普通语句、待核、私有、跨人、导入、重放、错版本和多行均不执行更正', () => {
  for (const speech of local) {
    for (const text of ['山上在下雨', '有人说南坡采购改到27台', '南坡采购不改为27台', '南坡采购改到27台吗']) {
      assert.equal(trial(speech, text).apply()?.outline, undefined, text)
    }
    for (const ref of [0, 2]) for (const fields of [
      { speaker: '丙' }, { speakerReview: '待核' }, { private: true }, { draft: true },
      { partial: true }, { final: false }, { withdrawn: true }, { imported: true },
      { replayed: true }, { recorded: false }, { visibility: 'private' }, { provisional: true },
    ]) {
      const { live, journal, apply } = trial(speech, '南坡采购改为27台')
      Object.assign(live.records[ref], fields)
      journal.sync(live.records)
      assert.equal(apply()?.outline, undefined, ref + '-' + Object.keys(fields)[0])
    }
    const { live, apply, journal } = trial(speech, '南坡采购改为27台')
    assert.equal(spokenRevision(live, [1, 2], journal.rows), undefined)
    live.records[2] = { ...live.records[2], text: '南坡采购改为78台。' }
    assert.equal(apply(), undefined)
  }
  assert.equal(trial('unknown', '南坡采购改到44台').apply(), undefined)
})

test('晚到的旧数字和旧方向不能覆盖本机已核改口，其他来源同值保留', () => {
  for (const speech of local) {
    const { live, apply } = trial(speech, '南坡采购更正为27台')
    Object.assign(live, apply())
    const incoming = [{ label: '动态', points: ['南坡采购32台', '北岸采购32台'], pointSources: [0, 1] }]
    assert.deepEqual(currentPoints(live, incoming), [{ label: '动态', points: ['北岸采购32台'], pointSources: [1] }])
    const pair = trial(speech, '前半句说反了，后面才对', '方禾邀请肖岳', '肖岳邀请方禾')
    const next = pair.apply()
    assert.equal(next?.spokenEdits?.at(-1)?.kind, 'direction')
    Object.assign(pair.live, next)
    assert.deepEqual(currentPoints(pair.live, [{ label: '邀请', points: ['方禾邀请肖岳'] }]), [])
  }
})

test('明确百分比的本机改口到达但尚未提交时，暂停旧图，异主体不受影响', () => {
  for (const speech of local) {
    const { live, journal } = trial(speech, '南坡完成率更正为52%', '南坡完成率28%', '北岸完成率28%')
    const view = screenSources(live, journal.rows)
    assert.equal(view.retired('南坡完成率28%'), true)
    assert.equal(view.retired('北岸完成率28%'), false)
    assert.equal(view.metrics.has(0), false)
    assert.equal(view.metrics.has(1), true)
  }
})
