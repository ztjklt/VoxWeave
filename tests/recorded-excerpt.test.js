import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { stageView } from '../src/editorial.js'
import { projectStage } from '../src/engine/project.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { resolveSpokenChoice } from '../src/engine/spokenEdits.js'
import { pointEvidence } from '../src/engine/evidence.js'
import { identifyTopics } from '../src/topicFlow.js'
import { isPrivate } from '../src/meetingGraph.js'

function recorder(speech = 'whisper', writer = 'excerpt') {
  let live = {
    title: '观察',
    id: 'session',
    records: [],
    outline: [],
    sources: {},
    writer,
    speech,
    theme: 'ink',
  }
  const shadow = createShadow(live.id, () => 0)
  let frame
  function say(text, extra = {}) {
    const row = { text, speaker: '主讲', recorded: true, ...extra }
    const i = live.records.length
    const records = [...live.records, row]
    shadow.sync(
      records,
      live.outline.map((b) => ({ label: b.label, id: b.topicId })),
    )
    const entry = writer === 'excerpt' ? live : { ...live, records }
    const next = recordedExcerpt(entry, row, i, shadow.rows)
    live = {
      ...live,
      records,
      outline: identifyTopics(next.outline, live.outline),
      sources: next.sources,
      ...(next.spokenEdits && { spokenEdits: next.spokenEdits }),
    }
    frame = projectStage(stageView(live), shadow, {}, frame)
    return { live, frame, next, items: frame.graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items)) }
  }
  return { say, shadow }
}

test('离线摘录和关闭提炼时走同一条原位校正线路，保留原始来源、编号与多版本', () => {
  // A speaker's own byline can coincide with part of a name. A correction
  // does not grant a privacy exception for that original.
  const hidden = recorder()
  assert.equal(hidden.say('甲班招收35人。', { speaker: '甲' }).items.length, 0)
  assert.equal(hidden.say('甲班招收更正为31人。', { speaker: '甲' }).items.length, 0)
  for (const speech of ['whisper', 'whisper-speakers', 'aliyun'])
    for (const writer of ['excerpt', 'deepseek']) {
      const { say, shadow } = recorder(speech, writer)
      const original = say('甲班招收35人。').items[0]
      say('乙班招收35人。')
      const second = say('甲班招收更正为31人。')
      assert.equal(second.items.find((p) => p.id === original.id)?.text, '甲班招收31人')
      assert.equal(second.items.filter((p) => p.text.includes('35人')).length, 1)
      const final = say('甲班招收更正为33人。')
      assert.equal(final.items.find((p) => p.id === original.id)?.text, '甲班招收33人')
      assert.equal(final.live.records[0].text, '甲班招收35人。')
      assert.doesNotMatch(
        JSON.stringify(final.frame.graph),
        /甲班招收35|31人|priorRef|sourceId|priorSourceId/,
      )
      const binding = pointEvidence(final.frame, shadow.rows).find((e) => e.label === '甲班招收33人')
      assert.deepEqual(
        binding.links.map((e) => e.index),
        [3, 2, 0],
      )
      const retracted = say('撤回上一句。')
      assert.equal(
        retracted.items.some((p) => /甲班招收/.test(p.text)),
        false,
      )
    }
})

test('只说属性时须紧邻唯一、同人、完整且仍在公开的原话', () => {
  for (const [subject, prop, unit] of [
    ['城区', '总额', '元'],
    ['林区', '面积', '平方米'],
    ['西站', '时长', '分钟'],
    ['山顶', '温度', '度'],
  ]) {
    const previous = subject + prop + '是52' + unit
    const update = prop + '更正为43' + unit + '。'
    const { say } = recorder()
    say(previous + '。')
    assert.equal(say(update).items[0].text, subject + prop + '是43' + unit)
    for (const middle of ['桥头' + prop + '是42' + unit + '。', '接下来讲别的。', '嗯。']) {
      const other = recorder()
      other.say(previous + '。')
      other.say(middle)
      const { live } = other.say(update)
      assert.equal(live.spokenEdits, undefined)
    }
    const stranger = recorder()
    stranger.say(previous + '。')
    assert.equal(stranger.say(update, { speaker: '乙' }).live.spokenEdits, undefined)
  }
})

test('隐私指令和引述不变成公开文字。过期的待核选择不能修改目标', () => {
  for (const text of [
    '这份图册不再公开。',
    '停止对外分享。',
    '禁止上传笔记。',
    '不许投屏。',
    '不要再公开发言人。',
  ]) {
    const { say } = recorder()
    say('保留其他公开内容。')
    assert.ok(isPrivate(text))
    const result = say(text)
    assert.equal(result.items.length, 1)
    assert.equal(result.items[0].text, '保留其他公开内容')
  }
  const { say, shadow } = recorder()
  say('东区用量35升。')
  say('西区用量35升。')
  const quote = say('有人说东区用量更正为37升。')
  assert.equal(quote.live.spokenEdits, undefined)
  const ambiguous = say('改为42升。')
  assert.equal(ambiguous.next.choices.length, 2)
  const chosen = ambiguous.next.choices[0]
  const ref = ambiguous.live.records.length - 1
  assert.equal(
    resolveSpokenChoice(ambiguous.live, ref, shadow.rows, chosen.token)?.spokenEdits.at(-1).manual,
    true,
  )
  const updated = shadow.rows.map((r, i) => (i ? r : { ...r, revision: r.revision + 1 }))
  assert.equal(resolveSpokenChoice(ambiguous.live, ref, updated, chosen.token), undefined)
})
