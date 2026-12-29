import test from 'node:test'
import assert from 'node:assert/strict'
import { legacyProjection, modelSource, presenterSourceNotes } from '../src/legacyPublication.js'
import { publicReport } from '../src/publicReport.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage, screenSources } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'

const row = (text, flags = {}) => ({ text, recorded: true, at: '00:00', to: '00:03', speaker: '', ...flags })
const make = (...records) => ({
  id: 'speaker-note', title: '现场录音', speech: 'aliyun', writer: 'excerpt',
  records, outline: [], sources: {}, theme: 'ink',
})
const notices = (live, existing, journal) =>
  presenterSourceNotes(live.records, legacyProjection(live, journal).pendingClaims, existing)

test('只为真实被挡的长数字定稿提供本机提示，不在提示中复述数值', () => {
  for (const text of ['广场流量为51720人次。', '货梯累计运载２６９４１箱。', '三号楼预算为29 413元。']) {
    const source = row(text)
    const live = make(row('南向车道照常开放。'), source)
    const before = JSON.stringify(live)
    const notes = notices(live)
    assert.equal(notes?.size, 1)
    const note = notes.get(source)
    assert.equal(note.reviewOnly, true)
    assert.match(note.reason, /长数字.*未上屏/u)
    assert.doesNotMatch(note.reason, /[\p{N}]|重试|发送|拆开|拆写|分开输入/u)
    assert.equal(JSON.stringify(live), before)
    assert.equal(modelSource(live).available(1), false)
    for (const v of [modelSource(live), publicReport(live), legacyProjection(live).fallback]) {
      const json = JSON.stringify(v)
      assert.ok(!json.includes(text) && !json.includes(note.reason))
    }
  }
})

test('拒绝把不同步、撤回、非录音或待核条目归因为长数字', () => {
  const text = '大桥累计通过五吨车37561辆。'
  for (const flags of [
    { recorded: false }, { imported: true }, { private: true }, { final: false }, { withdrawn: true },
    { provisional: true }, { draft: true }, { speakerReview: true }, { gapReview: true },
    { captionCheck: true }, { checking: true }, { unverified: true }, { review: true },
    { partial: true }, { repair: true }, { visibility: 'private' }, { hidden: true },
  ]) assert.equal(notices(make(row(text, flags)))?.size || 0, 0)
  const current = make(row(text))
  assert.equal(notices(current, null, [row('另一条定稿。')])?.size || 0, 0)
  assert.equal(notices(current, null, [])?.size || 0, 0)
  for (const s of ['桥面照常通行。', '实验室型号为P4921。', '这条通道2026年6月完工。', '刚才的话收回。'])
    assert.equal(notices(make(row(s)))?.size || 0, 0)
})

test('原有更正选项优先，修订或换场不会把旧提示挂在普通行上', () => {
  const held = row('首月累计订单共入库19328份。')
  const live = make(held)
  const existing = new Map([[held, { choices: [{ token: 'fix' }], reason: '选择校对对象' }]])
  const together = notices(live, existing)
  assert.equal(together.get(held), existing.get(held))
  const next = make(row('首月订单核对已经完成。'))
  const old = legacyProjection(live).pendingClaims
  assert.equal(presenterSourceNotes(next.records, old, null)?.size || 0, 0)
  assert.equal(presenterSourceNotes([{ ...held }], old, null)?.size || 0, 0)
  assert.equal(presenterSourceNotes([row('相邻仓库入库68695份。')], old, null)?.size || 0, 0)
  assert.equal(notices(next)?.size || 0, 0)
  assert.equal(existing.size, 1)
})

test('同版公开投影的编辑器结果才提供提示，公开图、原文快照和费用均不变', () => {
  const held = row('大桥累计通过车辆31568辆。')
  const live = make(held)
  const shadow = createShadow(live.id, () => 1)
  shadow.sync(live.records, [])
  const stage = stageView(live)
  const before = JSON.stringify(live)
  const plain = projectStage(stage, shadow)
  const enhanced = projectStage(stage, shadow, { editorProjection: legacyProjection })
  const pending = enhanced.editor?.pendingClaims
  const note = presenterSourceNotes(live.records, pending)?.get(held)
  assert.ok(note?.reviewOnly)
  assert.equal(screenSources(live, shadow.rows).blocked.has(0), true)
  assert.deepEqual(plain.graph, enhanced.graph)
  assert.equal(JSON.stringify(live), before)
  assert.doesNotMatch(JSON.stringify(enhanced.graph), /31568|长数字|未上屏/u)
})

test('金额核对、转述核对和数字提示互不覆盖，受保护的数字不能被当作待重试', () => {
  const live = make(row('同事表示检修结束。'), row('可以发车了。'), row('月度货运达65130吨。'))
  live.outline = [{ label: '发车', points: ['可以发车了'], pointSources: [1] }]
  live.sources = { 发车: [1] }
  const pinned = { choices: [{ token: 'one' }], reason: '核对金额归属' }
  const local = new Map([[live.records[0], pinned], [live.records[2], '上次提炼未成功']])
  // Identical three-second intervals are not adjacent utterances.
  const overlap = notices(live, local)
  assert.equal(overlap.has(live.records[1]), false)
  assert.match(overlap.get(live.records[2])?.reason, /长数字/u)
  live.records[1] = { ...live.records[1], at: '00:04', to: '00:07' }
  live.records[2].at = '00:08'
  live.records[2].to = '00:11'
  const notes = notices(live, local)
  assert.equal(notes.get(live.records[0]), pinned)
  assert.match(notes.get(live.records[1])?.reason, /转述/u)
  assert.equal(notes.get(live.records[2])?.reviewOnly, true)
  assert.match(notes.get(live.records[2])?.reason, /长数字/u)
  assert.equal(local.get(live.records[2]), '上次提炼未成功')
})
