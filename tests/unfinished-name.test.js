import assert from 'node:assert/strict'
import test from 'node:test'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { currentPoints } from '../src/engine/spokenEdits.js'
import { correctionPatch, correctionUndo } from '../src/corrections.js'
import { missingTerms, reviewText } from '../src/termReview.js'
import { stageView } from '../src/editorial.js'
import { spokenExcerpt } from '../src/spokenExcerpt.js'

const base = () => ({
  id: 'check', title: '', theme: 'ink', speech: 'aliyun', writer: 'excerpt',
  records: [], sources: {}, outline: [], hints: 'Quiet Valley',
})
const append = (s, text) => {
  const row = { recorded: true, text, speaker: '' }
  const proof = createShadow(s.id)
  const records = [...s.records, row]
  proof.sync(records)
  return { ...s, ...recordedExcerpt(s,row,records.length-1,proof.rows), records }
}
const show = s => {
  const proof = createShadow(s.id)
  proof.sync(s.records)
  const stage = projectStage(stageView(s),proof)
  return stage.graph.branches.flatMap(b => b.groups.flatMap(g => g.items.map(p => p.text)))
}

test('漏掉名称的句尾不形成要点，前面说完的陈述保留，无资料也一致', () => {
  for (const text of [
    '下面介绍的项目名为。', '展览主题的名称是：', '今天的设备简称为……',
    '新的大厅命名为', '这套方法叫做。', '他们的组织叫作！', '这种现象又称为。',
    '产品叫', '我们在这里介绍一种新材料，它叫。', '我想强调的关键词是。',
  ]) {
    const s=append({...base(),hints:''},text)
    assert.equal(s.records[0].text,text)
    assert.deepEqual(show(s),[],text)
    const prior=append(base(),'馆内照明已经恢复。')
    const after=append(prior,text)
    assert.deepEqual(show(after),show(prior),text)
  }
  const combined=append(base(),'仓库已经重新开放。这个展览的名称是。')
  assert.deepEqual(show(combined),['仓库已经重新开放'])
  for (const text of ['它的学名为银杏。','客人可以把这台机器命名为星云。','清晨听到鸟叫。','他的研究享有盛名。'])
    assert.ok(spokenExcerpt({text},40)?.point.includes(text.slice(-3,-1)),text)
})

test('原录音经本人确认后才补全名称，撤销和忽略均保留原始记录，重新打开不会凭空恢复', () => {
  const s=base(), clock=5, tracker=missingTerms()
  const final='今天介绍的软件名为。'
  tracker.observe({id:'a',partial:final.slice(0,-1)+' Quiet Valley',replace:true},s,clock)
  const note=tracker.observe({id:'a',final},s,clock)
  assert.equal(note.term,'Quiet Valley')
  const before=append(s,final)
  assert.deepEqual(show(before),[])
  const fixed=reviewText(note,before.records[0],before,clock)
  assert.equal(fixed,'今天介绍的软件名为 Quiet Valley。')
  const after={...before,...correctionPatch(before,{index:0,text:fixed,speaker:''})}
  assert.match(show(after).join(''),/Quiet Valley/)
  const restored={...after,...correctionUndo(before)}
  assert.deepEqual(show(restored),[])
  assert.equal(restored.records[0].text,final)
  assert.deepEqual(show(structuredClone(restored)),[])
  assert.equal(reviewText(note,before.records[0],before,clock+1),undefined)
})

test('云端提纲与旧回包移除未完命名，保留同组的其他语句及准确索引', () => {
  const incoming=[{label:'架构',points:['架构的名字叫','迁移已经完成','发布的工具叫作。'],pointSources:[1,2,3]}]
  for (const speech of ['aliyun','whisper','whisper-speakers']) {
    const s={...base(),writer:'deepseek',speech}
    assert.deepEqual(currentPoints(s,incoming),[{label:'架构',points:['迁移已经完成'],pointSources:[2]}])
    assert.deepEqual(currentPoints(s,[{label:'设备',points:['新仪器的全称是……']}]),[])
  }
  assert.deepEqual(incoming[0].pointSources,[1,2,3])
})
