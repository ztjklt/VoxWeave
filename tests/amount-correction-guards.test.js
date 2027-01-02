import test from 'node:test'
import assert from 'node:assert/strict'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'
import { legacyProjection, modelSource } from '../src/legacyPublication.js'
import { publicReport } from '../src/publicReport.js'
import { contextPayload } from '../src/asrSession.js'
import { liveMarkdown } from '../src/live.js'

const first = '弦乐票价为23元'
const second = '声乐票价为23元'
function check(lines, { speech = 'whisper-speakers', speaker = '甲', last = speaker } = {}) {
  const live = { id: 'recital', title: '音乐厅', speech, writer: 'excerpt', theme: 'ink',
    records: [], outline: [], sources: {} }
  const journal = createShadow(live.id)
  let result, frame, early
  const source = [first + '。', second + '。', ...lines]
  for (const [i, text] of source.entries()) {
    const who = i === source.length - 1 ? last : speaker
    const row = { text, recorded: true, ...(who !== null && { speaker: who }) }
    const records = [...live.records, row]
    journal.sync(records)
    early = legacyProjection({ ...live, records }, journal.rows).available(i)
    result = recordedExcerpt(live, row, i, journal.rows)
    Object.assign(live, { records, outline: result.outline, sources: result.sources })
    if (result.spokenEdits) live.spokenEdits = result.spokenEdits
    frame = projectStage(stageView(live), journal, {}, frame)
  }
  assert.deepEqual(live.records.map(row => row.text), source)
  const shown = frame.graph.branches.flatMap(b => b.groups.flatMap(g => g.items.map(n => n.text)))
  const held = () => {
    assert.ok(result.reviewOnly && result.reason, lines.join(''))
    assert.ok(!result.choices && !live.spokenEdits)
    assert.equal(early, false)
    assert.ok(shown.includes(first) && shown.includes(second))
    for (const copy of [live, structuredClone(live)]) {
      const index = source.length - 1
      assert.equal(legacyProjection(copy).available(index), false)
      assert.equal(modelSource(copy).available(index), false)
      for (const output of [publicReport(copy), contextPayload(copy), liveMarkdown(copy)]) {
        assert.ok(!JSON.stringify(output).includes(lines.at(-1).replace(/。$/u, '')))
      }
    }
  }
  return { held, live, shown, result }
}

test('commas, colons and ratios cannot change a price to just the first digit group', () => {
  for (const value of ['1,360元', '2，850元', '8:45', '11：30', '6:15至7:30', '3, 5欧元',
    '9， 4元', '50:8', '37,6', '25： 05', '￥27.80', '€13.50', '48美元',
    '3。50元', '4；12元', '7\n35元', '1，约200元', '1，￥250', '2 ， ￥ 600元', '1 ，约 200元']) {
    check(['弦乐票价更正为' + value + '。']).held()
  }
  check(['请更正一下。', '弦乐票价1,250元。']).held()
})

test('an incomplete companion correction holds the whole final, in either order', () => {
  const command = '弦乐票价改成41元'
  for (const other of ['声乐票价更正为', '声乐票价改成了', '声乐票价改为未知', '声乐票价改为1，350元',
    '声乐票价改为4人', '声乐票价改为11:30', '声乐票价改为19元吗']) {
    for (const pair of [[command, other], [other, command]]) check([pair.join('，') + '。']).held()
  }
  check([command + '，另一个还不确定。']).held()
})

test('a missing or blank identity in diarized speech does not prove common authorship', () => {
  for (const speaker of [null, '', ' \u3000 ', '\u200b']) {
    check(['弦乐票价更正为31元。'], { speaker }).held()
  }
  check(['弦乐票价更正为31元。'], { last: '乙' }).held()
})

test('a separate example introduces no new public assertion', () => {
  for (const cue of ['接下来是个例子。', '以下只是一个示例。', '这是一个假设。']) {
    check([cue, '弦乐票价更正为41元。']).held()
    check([cue + '弦乐票价更正为41元。']).held()
  }
})

test('explicit same-speaker edits, unchanged peers and a complete pair are still actionable', () => {
  for (const [speech, speaker] of [['whisper-speakers', '甲'], ['whisper', ''], ['aliyun', '乙']]) {
    const single = check(['弦乐票价改为43元，声乐票价不变。'], { speech, speaker })
    assert.deepEqual(single.shown, ['弦乐票价为43元', second])
    assert.equal(single.live.spokenEdits[0].priorRef, 0)
    assert.deepEqual(publicReport(single.live).indices, [1, 2])
    const pair = check(['声乐票价改为45元，弦乐票价改为39元。'], { speech, speaker })
    assert.deepEqual(pair.shown, ['弦乐票价为39元', '声乐票价为45元'])
    assert.deepEqual(pair.live.spokenEdits.map(e => e.priorRef), [1, 0])
    assert.deepEqual(publicReport(pair.live).indices, [2])
    assert.ok(modelSource(pair.live).available(2))
  }
})
