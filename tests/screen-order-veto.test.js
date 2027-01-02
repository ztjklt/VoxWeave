import test from 'node:test'
import assert from 'node:assert/strict'
import { isPrivate, analysisInput } from '../src/meetingGraph.js'
import { noRecord, privateWithdrawal } from '../src/withdrawal.js'
import { hiddenSpeech } from '../src/speechRelations.js'
import { drafts } from '../src/listen.js'
import { correctionPatch } from '../src/corrections.js'
import { reportText } from '../src/reportPolicy.js'
import { stageView } from '../src/editorial.js'
import { legacyProjection, modelSource } from '../src/legacyPublication.js'
import { createShadow } from '../src/engine/adapters.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { projectStage } from '../src/engine/project.js'
import { publicationRights, revoked } from '../src/engine/publication.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { restrictedReading } from '../server/speechPrivacy.js'
import { privateTurn } from '../server/topicEvents.js'
import { publicRow } from '../server/asrContext.js'

const message = '请别在投影上显示，两边各有四本书，门口还有八本。'
const row = (text, speaker = '发言人1') => ({ text, recorded: true, speaker })
const blank = () => ({
  id: 'qa-screen', writer: 'excerpt', speech: 'whisper-speakers', title: '现场试讲',
  page: 0, theme: 'ink', sceneMode: 'auto', records: [], outline: [], sources: {},
})
function project(live, shadow = createShadow(live.id), previous) {
  shadow.sync(live.records)
  const p = projectStage(stageView(live), shadow, { editorProjection: legacyProjection }, previous)
  const world = layoutField(stabilizeField(p.graph), { simpleMotion: true })
  const rights = publicationRights(live, p, shadow.rows, false, p.graph)
  const model = modelSource(live, shadow.rows)
  const output = JSON.stringify([p.graph, p.editor.fallback, p.knowledge, world.nodes, world.wires, model])
  return { live, shadow, p, rights, model, output }
}
function say(...items) {
  let live = blank(), state
  const shadow = createShadow(live.id)
  for (const item of items) {
    const record = typeof item === 'string' ? row(item) : item
    const records = [...live.records, record]
    shadow.sync(records)
    const next = recordedExcerpt(live, record, records.length - 1, shadow.rows)
    if (!next.reason && !next.revisit) live = {
      ...live, outline: next.outline, sources: next.sources,
      ...(next.spokenEdits && { spokenEdits: next.spokenEdits }),
    }
    live = { ...live, records }
    state = project(live, shadow, state?.p)
  }
  return state
}
function legacy(text = '请别在投影上显示，门内是紫风铃。') {
  const records = [row('上午开放阅览室。'), row(text, '发言人2'), row('下午整理排班表。', '发言人3')]
  const outline = ['阅览室','紫风铃','排班表'].map((label,i) => ({
    label, topicId: 't' + i, points: [records[i].text.split('，').at(-1).slice(0,-1)], pointSources: [i],
  }))
  return { ...blank(), records, outline, sources: Object.fromEntries(outline.map(({label}, i) => [label,[i]])) }
}

test('明确不上屏的整句只留本机转写，服务、字幕和画布共同拦截，区分禁记', () => {
  for (const text of [
    message, '请不要在大屏幕上展示这段安排。', '请别把报名地点显示在投影上。',
    '别 在 投 影 上 显 示，这条先留给同事。', '投影上请别显示这段补充材料。',
    '请别在投影上，显示备用标题。', '这段先不要在字幕里出现。',
    '别在手机端展示下一页。', '别\u200b在画布上显示这张表。',
  ]) {
    assert.ok(isPrivate(text) && hiddenSpeech(text) && privateTurn(text) && restrictedReading(text), text)
    assert.equal(noRecord.test(text), false)
    assert.equal(reportText(text), false)
    assert.equal(publicRow(row(text)), false)
    assert.deepEqual(analysisInput({ ...blank(), records: [row(text)] }).turns, [])
    const { live, p, model, rights } = say(text)
    assert.equal(live.records[0].text, text)
    assert.ok(p.blocked.has(0))
    assert.equal(model.records[0].text, '')
    assert.equal(rights.sources.size, 0)
    assert.deepEqual(p.graph.branches, [])
  }
  assert.ok(noRecord.test('别记录这句。'))
})

test('分别、类别、询问与设备摆放不会变成屏蔽指令', () => {
  for (const text of ['两列分别在投影上显示。', '这个类别在白板上显示为绿色。',
    '要不要在画布上显示图例？', '不要在大屏幕旁边堆放纸箱。', '别在投影仪上放水杯。']) {
    assert.equal(isPrivate(text), false, text)
    assert.equal(privateTurn(text), false, text)
    assert.equal(privateWithdrawal(row(text)), false, text)
  }
})

test('同一字幕一旦出现禁令就清屏，替换、空草稿、较晚的定稿不能恢复，下一条可独立显示', () => {
  const events = []
  const merge = drafts({ clear: reason => events.push(['clear',reason]), text: t => events.push(['text',t]) }, blank)
  merge({ id: 1, partial: '今天临时增加两个展位。' })
  merge({ id: 1, partial: '请别在投影上' })
  merge({ id: 1, partial: '显示，后面的安排单独发。' })
  merge({ id: 1, partial: '', replace: true })
  merge({ id: 1, partial: '后面的安排单独发。', replace: true })
  merge({ id: 1, final: '后面的安排单独发。' })
  assert.equal(events[0][0], 'text')
  assert.ok(events.slice(2).every(([kind]) => kind === 'clear'))
  assert.deepEqual(events.at(-1), ['clear','withheld'])
  merge({ id: 2, final: '下午整理排班表。' })
  assert.deepEqual(events.at(-1), ['text','下午整理排班表。'])
})

test('原识别含屏幕禁令，替换后的文字也不能重回观众或模型', () => {
  const live = legacy(), record = live.records[1]
  live.records[1] = { ...record, text: '门内是紫风铃。', heard: record.text }
  const events = []
  drafts({ clear: () => events.push('clear'), text: () => events.push('text') }, () => live)(
    { id: 1, final: live.records[1].text, heard: record.text })
  assert.deepEqual(events, ['clear'])
  assert.equal(publicRow(live.records[1]), false)
  assert.equal(analysisInput(live, [1]).turns.length, 0)
  const state = project(live)
  assert.equal(state.shadow.rows[1].text, '')
  assert.doesNotMatch(state.output, /紫风铃/u)
})

test('重开无私密字段的旧档，两侧有来源的分支保留，受限记录不再通过授权', () => {
  const state = project(JSON.parse(JSON.stringify(legacy())))
  assert.ok(state.p.blocked.has(1))
  assert.deepEqual([...state.rights.sources.keys()], ['r1','r3'])
  assert.doesNotMatch(state.output, /紫风铃/u)
  assert.match(state.output, /阅览室/u)
  assert.match(state.output, /排班表/u)
})

test('旧档原文校对、从禁令正中拆开、从密文前拆开，均不能成为新的公开许可', () => {
  for (const edit of [
    { text: '门内是紫风铃。' },
    { text: '请别在投影上显示，', second: '门内是紫风铃。' },
    { text: '请别在投', second: '影上显示，门内是紫风铃。' },
  ]) {
    const live = legacy(), prior = project(live)
    const patch = correctionPatch(live, { index: 1, speaker: '发言人2', nextSpeaker: '发言人4', ...edit })
    assert.ok(patch.records.slice(1,-1).every(r => r.private))
    assert.ok(!patch.records[0].private && !patch.records.at(-1).private)
    // Studio reserves a new row for the second half before updating the
    // live session, so the neighbouring speaker keeps the original ID.
    prior.shadow.sync(patch.records, [], { split: edit.second == null ? -1 : 1 })
    const state = project({ ...live, ...patch }, prior.shadow, prior.p)
    assert.doesNotMatch(state.output, /紫风铃/u)
    assert.match(state.output, /阅览室/u)
    assert.match(state.output, /排班表/u)
    assert.deepEqual([...state.rights.sources.keys()], ['r1','r3'])
  }
})

test('明确说上一句才撤下相邻同讲者的已发布记录，之前的公开分支和后文独立可用', () => {
  for (const command of ['上一句请别在投影上显示。', '别在屏幕上展示上一句。', '先别把上一句话显示在大屏上。',
    '请不要把我刚才说的话放到画布上。', '上 一 句 请 别 在 投 影 上 显 示。']) {
    const initial = say(row('上午开放阅览室。','发言人2'), '门内是紫风铃。')
    const live = { ...initial.live, records: [...initial.live.records,row(command)] }
    const held = project(live, initial.shadow, initial.p)
    assert.ok(held.p.withdrawn.has(1),command)
    assert.equal(revoked(initial.rights, held.rights), true)
    assert.doesNotMatch(held.output, /紫风铃/u)
    assert.match(held.output, /阅览室/u)
    const later = say(row('上午开放阅览室。','发言人2'), '门内是紫风铃。', command, row('下午整理排班表。','发言人3'))
    assert.match(later.output, /排班表/u)
    assert.doesNotMatch(later.output, /紫风铃/u)
  }
})

test('演示例句、询问、下一句、另一位发言人、间隔、待核和未完稿都不能授权撤前句', () => {
  const command = '上一句请别在投影上显示。'
  const origin = '门内是紫风铃。'
  for (const text of ['请别在投影上显示。','请别在投影仪上播放这段内容。','接下来这句别在投影上显示。',
    '有人说上一句请别在投影上显示。','上一句不要在投影上显示吗？','上一句不要在投影上显示，新值还没核对。'])
    assert.ok(!privateWithdrawal(row(text)),text)
  for (const fields of [{ speaker: '发言人2' }, { speakerReview: 'uncertain' }, { private: true, draft: true },
    { partial: true }, { final: false }, { imported: true }]) {
    const live = say(origin).live
    const next = project({ ...live, records: [...live.records, { ...row(command), ...fields }] })
    assert.ok(!next.p.withdrawn.has(0))
  }
  const state = say(origin, { ...row('这里不公开。'), private: true }, command)
  assert.ok(!state.p.withdrawn.has(0))
})

test('带禁令的更正不覆盖已批准的值', () => {
  const result = say('东库有三箱。', '请不要在画布上展示，更正一下，东库有四箱。')
  assert.ok(!result.live.spokenEdits?.length)
  assert.ok(result.p.blocked.has(1))
  assert.doesNotMatch(result.output, /东库有[4四]箱/u)
})

test('旧式屏蔽和新式禁令都能随拆分保留，正常拆分和改名不扩大限制', () => {
  for (const lead of ['别上屏，', '不要给观众看，', '请不要投屏，', '请不要把这句话放在画布上，']) {
    const live = legacy(lead + '门内是紫风铃。')
    const patch = correctionPatch(live, {
      index: 1, text: lead, second: '门内是紫风铃。', speaker: '发言人2', nextSpeaker: '发言人4',
    })
    assert.ok(patch.records.slice(1,3).every(r => r.private))
    assert.doesNotMatch(project({ ...live, ...patch }).output, /紫风铃/u)
  }
  const live = legacy('请在投影上显示，门内是紫风铃。')
  const patch = correctionPatch(live, {
    index: 1, text: '请在投影上显示，', second: '门内是紫风铃。', speaker: '发言人2', nextSpeaker: '发言人4',
  })
  assert.ok(!patch.records.some(r => r.private))
  assert.match(project({ ...live, ...patch }).output, /紫风铃/u)
})

test('校对公开记录补入隐私请求后，旧内容失去原授权，其他来源不受影响', () => {
  const live = legacy('门内是紫风铃。')
  const before = project(live)
  assert.match(before.output, /紫风铃/u)
  const patch = correctionPatch(live, { index: 1, speaker: '发言人2', text: '请别在投影上显示，门内是紫风铃。' })
  const after = project({ ...live, ...patch }, before.shadow, before.p)
  assert.ok(revoked(before.rights, after.rights))
  assert.doesNotMatch(after.output, /紫风铃/u)
  assert.deepEqual([...after.rights.sources.keys()], ['r1','r3'])
})

test('口语说先别放出来，无标点和带补充都不能带出后半句', () => {
  const item='备用间的门牌是桔子巷。'
  for(const cue of [
    '先不要放出来，','这句先不要放出来，','先别把下面这句放出来，',
    '请 别 把 这 一 段 放 出 来。','这句，暂时别放出来：','先别播出来，',
    '这条先不放出来','刚刚这句话不要播出去，','这段内容禁止放出来。',
    '请不要把下面这一句话直接放出来，','下句别放出去了，','这段，别把它放出来，',
  ]) {
    const text=cue+item
    assert.ok(isPrivate(text) && hiddenSpeech(text) && privateTurn(text) && restrictedReading(text), cue)
    assert.equal(noRecord.test(text),false,cue)
    assert.equal(publicRow(row(text)),false,cue)
    assert.equal(reportText(text),false,cue)
    const {live,p,model,rights}=say(text)
    assert.equal(live.records[0].text,text)
    assert.ok(p.blocked.has(0),cue)
    assert.equal(model.records[0].text,'')
    assert.equal(rights.sources.size,0)
    assert.deepEqual(p.graph.branches,[])
  }
})
test('放出来需要单独的公开禁令，只有明示上一句才能撤回其他内容',()=>{
  for(const command of ['上一句先不要放出来。','请别把上一句话放出来。','上一句话，暂时别播出来。']) {
    const initial = say(row('上午开放阅览室。','发言人2'), '门内是紫风铃。')
    const next={...initial.live,records:[...initial.live.records,row(command)]}
    const held=project(next,initial.shadow,initial.p)
    assert.ok(held.p.withdrawn.has(1),command)
    assert.equal(revoked(initial.rights,held.rights),true)
    assert.doesNotMatch(held.output,/紫风铃/u)
    assert.match(held.output,/阅览室/u)
  }
  for (const text of ['别把小猫放出来。','请先不要放出笼子里的鸟。','先别把风筝放出去。',
    '请把下一句放出来。','要不要放出来？','上一句要不要放出来？','我们要分别放出来。',
    '她说上一句先别放出来。','我没说上一句别放出来。','“上一句别放出来。”']) {
    assert.equal(isPrivate(text),false,text)
    assert.equal(privateWithdrawal(row(text)),false,text)
  }
  for(const text of ['这句先别放出来。','上一句先别放出来，明天再改。','下一句别放出来。'])
    assert.equal(privateWithdrawal(row(text)),false,text)
})

test('说出上一句再说撤回，只撤本人的紧邻原话，私密输入与重建保持一致', () => {
  const first = '门外新添了木桌。'
  const last = '附近还有一座新戏台。'
  const later = '明天开通观光车。'
  for (const command of ['刚才那句撤回。', '刚刚这句话，收回。', '请把上一句话删掉。', '上 一 句 请 帮 我 撤 回。']) {
    assert.equal(isPrivate(command), true)
    assert.equal(privateTurn(command), true)
    const initially = say(first, last)
    assert.match(initially.output, /新戏台/u)
    const held = say(first, last, { ...row(command), private: true }, later)
    assert.equal(revoked(initially.rights, held.rights), true)
    for (const state of [held, project(JSON.parse(JSON.stringify(held.live)))]) {
      assert.ok(state.p.withdrawn.has(1))
      assert.doesNotMatch(state.output, /新戏台|撤回|收回|删掉/u)
      assert.match(state.output, /木桌/u)
      assert.match(state.output, /观光车/u)
    }
    for (const note of [{ private: true }, { speaker: '发言人2' }, { speakerReview: 'pending' }]) {
      const between = { ...row('隔壁有家书店。'), ...note }
      assert.ok(!say(first, between, command).p.withdrawn.has(0))
    }
    for (const extra of [{ speaker: '发言人3' }, { draft: true }, { partial: true }, { final: false }, { imported: true }])
      assert.ok(!say(first, { ...row(command), ...extra }).p.withdrawn.has(0))
  }
  for (const line of ['她说刚才那句话撤回。', '刚才那句话已经撤回了。', '上一句话撤回吗？',
    '上一句话不要撤回。','如果那句话撤回，怎么找回？','刚才那句撤回又重写了。'])
    assert.ok(!privateWithdrawal(row(line)), line)
})
