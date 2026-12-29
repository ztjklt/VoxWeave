import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { spokenRevision, resolveSpokenChoice } from '../src/engine/spokenEdits.js'
import { modelSource, legacyProjection } from '../src/legacyPublication.js'
import { publicReport } from '../src/publicReport.js'
import { contextPayload } from '../src/asrSession.js'

function scenario(speech, options = {}) {
  const { hide, text = '库存改为28台', named = false, different = false, importFirst = false } = options
  const records = ['东区库存13台', '西区库存13台', text].map((s, i) => ({
    speaker: i === 0 && different ? '丙' : '乙',
    text: s + '。', recorded: true, ...(i === 0 && hide && { private: true }),
    ...(i === 0 && importFirst && { imported: true }),
  }))
  const labels = ['东区', '西区'].map(name => named ? name + '库存' : name)
  const outline = labels.map((label, i) => ({
    label, topicId: 't' + (i + 1), points: [records[i].text.slice(0, -1)], pointSources: [i],
  }))
  const sources = Object.fromEntries(labels.map((name, i) => [name, [i]]))
  const live = { id: 'two-places', writer: 'deepseek', speech, title: '清点', records, sources, outline }
  const shadow = createShadow(live.id)
  shadow.sync(records)
  return { live, shadow, revision: spokenRevision(live, [2], shadow.rows) }
}
test('仅报共用属性时，即使另一方刚被隐藏，也不能自动改写剩下的一方', () => {
  for (const speech of ['aliyun','whisper','whisper-speakers']) for (const hide of [false,true]) {
    const { live, revision, shadow } = scenario(speech, { hide })
    assert.equal(revision?.choices?.length, hide ? 1 : 2)
    assert.equal(revision.outline, undefined)
    assert.equal(modelSource(live).available(2), false)
    for (const choice of revision.choices) {
      const result = resolveSpokenChoice(live, 2, shadow.rows, choice.token)
      assert.equal(result?.spokenEdits?.at(-1).manual, true)
      if (hide) assert.equal(result.spokenEdits.at(-1).priorRef, 1)
      const current = { ...live, ...result }
      for (const output of [publicReport(current), contextPayload(current), modelSource(current),
        legacyProjection(current, shadow.rows).fallback]) assert.doesNotMatch(JSON.stringify(output), /28台/u)
    }
  }
})
test('明确主体、不同发言人及唯一相邻数值沿用原来的核对条件，转述或疑问不能生成操作', () => {
  for (const options of [{ text: '西区库存改为28台' }, { different: true }, { importFirst: true }]) {
    const { revision } = scenario('aliyun', options)
    assert.equal(revision?.spokenEdits?.at(-1).priorRef, 1)
    assert.equal(revision?.spokenEdits?.at(-1).manual, undefined)
  }
  for (const text of ['据说库存改为28台', '库存改为28台吗', '不把库存改为28台', '假设库存改为28台']) {
    const { revision } = scenario('aliyun', { text })
    assert.equal(revision?.choices, undefined)
    assert.equal(revision?.outline, undefined)
  }
})
test('同属性确认按钮不能跨场或跨版本复用', () => {
  const { live, shadow, revision } = scenario('whisper-speakers', { named: true })
  assert.equal(revision?.choices?.length, 2)
  const target = revision.choices[0]
  assert.equal(resolveSpokenChoice({ ...live, id: 'new' }, 2, shadow.rows, target.token), undefined)
  live.records[0] = { ...live.records[0], text: '东区库存21台。' }
  shadow.sync(live.records)
  assert.equal(resolveSpokenChoice(live, 2, shadow.rows, target.token), undefined)
})
