import test from 'node:test'
import assert from 'node:assert/strict'
import { detectRepair } from '../server/asrRepair.js'
import { createShadow } from '../src/engine/adapters.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'
import { spokenExcerpt } from '../src/spokenExcerpt.js'

function read(lines) {
  const shadow = createShadow('trip', () => 0)
  let talk = { id: 'trip', title: '行程', theme: 'ink', writer: 'excerpt', speech: 'aliyun',
    records: [], outline: [], photos: {}, sources: {} }
  const frames = []
  for (const [i, row] of lines.entries()) {
    const records = [...talk.records, row]
    shadow.sync(records)
    talk = { ...talk, ...recordedExcerpt(talk, row, i, shadow.rows), records }
    const { graph } = projectStage(stageView(talk), shadow)
    frames.push(graph.branches.flatMap(b => b.groups.flatMap(g => g.items.map(it => it.text))))
  }
  return { talk, frames }
}

test('待核的重复起句留在原记录，不把较早的公开段落变成待核来源', () => {
  const first = { recorded: true, text: '队伍明天一起去北门等车。' }
  const text = '队伍明天一起去西门候车。'
  const retry = { recorded: true, text, repair: detectRepair(text, [first.text]) }
  assert.equal(retry.repair?.falseStart, true)
  const { talk, frames } = read([first, retry])
  assert.deepEqual(frames[0], [first.text.slice(0, -1)])
  assert.deepEqual(frames[1], frames[0])
  assert.equal(talk.records[1].text, text)
  assert.deepEqual(talk.outline[0].pointSources, [0])
  assert.equal(spokenExcerpt(retry, 40), undefined)
})

test('不根据字面相似自行撤销新句，不把纠正或隐私指令当作起句重试', () => {
  const row = { text: '大家明天一起去南门候车。', recorded: true }
  assert.equal(spokenExcerpt(row, 40).point, row.text.slice(0, -1))
  assert.deepEqual(spokenExcerpt({ ...row, repair: { selfCorrection: true } }, 40), spokenExcerpt(row, 40))
  assert.equal(spokenExcerpt({ ...row, private: true }, 40), undefined)
  assert.equal(spokenExcerpt({ ...row, text: '刚才说错了。' }, 40), undefined)
  const hidden = read([row, { recorded: true, text: '请不要公开上一句。' }])
  assert.deepEqual(hidden.frames.at(-1), [])
})
