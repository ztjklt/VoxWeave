import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createShadow, posterClock } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { publicationRights, revoked } from '../src/engine/publication.js'
import { snapshotFor } from '../src/engine/storage.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { clockLabel } from '../src/listen.js'
import { stageView } from '../src/editorial.js'
import { canvasData, deskData } from '../src/sessions.js'
import { versionRestricted } from '../src/archiveSafety.js'
import { correctionPatch, correctionUndo } from '../src/corrections.js'
import { reopenMaterials } from '../src/presentationScope.js'
import { activePresentation } from '../src/presentation.js'

// Independent synthetic evidence. Only serialized JS values move through the
// archive boundary. Never open IndexedDB or execute a real recording or display.
const originals = ['窑炉剖视图', '黏土分布图'].map((title, i) => ({
  id: 'paper-' + i, title, keywords: '', visibility: 'auto',
  src: 'data:image/png;base64,' + Buffer.from('drawing' + i).toString('base64'),
}))
const [a, b] = originals.map(c => c.src)
const show = '请看窑炉剖视图。'
const other = '大家看黏土分布图。'
const stop = '这张图先不要展示。'
const neutral = '接着讨论陶泥成型的过程。'
const topics = s => s.outline.map(t => ({ id: t.topicId, label: t.label }))
const allPoints = graph => graph.branches.flatMap(b => b.groups.flatMap(g => g.items))

function project(live, desk, shadow, prev) {
  const cards = activePresentation(desk)?.cards
  const projection = projectStage(stageView(live), shadow, { presentationCards: cards }, prev?.projection)
  const rights = publicationRights(live, projection, shadow.rows, false)
  const items = allPoints(projection.graph)
  const images = items.filter(p => p.poster).map(p => p.image)
  return { live, desk, shadow, projection, rights, items, images }
}
function begin(cards = originals) {
  const desk = deskData({ presentation: { version: 2, outline: '', terms: [], sections: [], cards } })
  assert.equal(desk.presentation.cards.length, cards.length)
  const live = { id: 'lineage', title: '陶瓷工艺', speech: 'whisper', writer: 'excerpt',
    theme: 'ink', autoArt: false, outline: [], sources: {}, records: [] }
  return { live, desk, shadow: createShadow(live.id) }
}
// Studio stores the formatted clock on the row. Only the live shadow gets
// the original precise start/end during enqueue.
function append(prev, text, patch = {}, begin = prev.live.records.length * 2, end = begin + 1) {
  const { live, desk, shadow } = prev
  const record = { text, recorded: true, speaker: '甲', at: clockLabel(begin), to: clockLabel(end), ...patch }
  const records = [...live.records, record]
  shadow.sync(records, topics(live), { begin, end })
  const next = record.private || record.withdrawn ? {} : recordedExcerpt(live, record, records.length - 1, shadow.rows)
  const state = !next.outline || next.reason || next.revisit ? {} :
    { outline: next.outline, sources: next.sources, ...(next.spokenEdits && { spokenEdits: next.spokenEdits }) }
  return project({ ...live, ...state, records }, desk, shadow, prev)
}
function save({ live, desk, shadow, projection }) {
  const data = { ...live, desk }
  data.engineV2 = snapshotFor(data, shadow, [], [], projection)
  const copy = canvasData(structuredClone(data))
  assert.ok(copy.engineV2 && !copy.needsReview)
  return copy
}
function reopen(stored) {
  const { desk, ...live } = canvasData(structuredClone(stored))
  const opened = reopenMaterials(deskData(desk), live)
  const shadow = createShadow(live.id)
  shadow.sync(live.records, topics(live), { restoring: true, snapshot: live.engineV2 })
  return project(live, opened.desk, shadow)
}

const focus = '请看这张图的左下角。'
for(const start of [5.299,5.300,5.301]){
  test('拆分前一条发言后，末位说话人和撤图间隔不变 '+start,()=>{
    const origin=append(append(begin(),'好的。'+show,{},.3,1.8),stop,{},start,6.2)
    const expected=start<=5.3?[]:[a]
    const current=reopen(save(origin))
    assert.deepEqual([origin.images,current.images],[expected,expected])
    const patch=correctionPatch(current.live,{index:0,speaker:'乙',text:'好的。',second:show,nextSpeaker:'甲'})
    current.shadow.sync(patch.records,[],{split:0})
    const changed=project({...current.live,...patch},current.desk,current.shadow,current)
    assert.deepEqual([changed.images,reopen(save(changed)).images],[expected,expected])
  })
}
test('同一秒倒序的追问不得反过来撤掉下一句原图',()=>{
  const first=append(begin(),show,{},5.8,6.5)
  const second=append(first,focus,{},5.2,6.8)
  const result=append(second,stop,{},7.1,8.2)
  assert.deepEqual([result.images,reopen(save(result)).images],[[a],[a]])
})
test('拆分不会把晚于指令开始的旧录音移到指令以前',()=>{
  const origin=append(append(begin(),'好的。'+show,{},5.8,6.7),stop,{},5.2,6.9)
  const current=reopen(save(origin))
  assert.deepEqual([origin.images,current.images],[[a],[a]])
  const patch=correctionPatch(current.live,{index:0,speaker:'乙',text:'好的。',second:show,nextSpeaker:'甲'})
  current.shadow.sync(patch.records,[],{split:0})
  const changed=project({...current.live,...patch},current.desk,current.shadow,current)
  assert.deepEqual([changed.images,reopen(save(changed)).images],[[a],[a]])
})
test('拆分留下的相邻判据在写入事务内及真正反序列化后保持一致',()=>{
  const original=append(append(begin(),'好的。请看窑炉',{},.1,1.3),'剖视图。',{},4.801,5.9)
  const current=reopen(save(original))
  assert.deepEqual(current.images,[])
  const patch=correctionPatch(current.live,{index:0,speaker:'乙',text:'好的。',second:'请看窑炉',nextSpeaker:'甲'})
  current.shadow.sync(patch.records,[],{split:0})
  const live={...current.live,...patch}
  const changed=project(live,current.desk,current.shadow,current)
  assert.deepEqual(changed.images,[])
  const data={...live,desk:current.desk}
  const copy=canvasData({...data,engineV2:snapshotFor(data,current.shadow,[],[],changed.projection)})
  assert.deepEqual(copy.engineV2.posterLinks,[-2])
  const check=createShadow(live.id)
  check.sync(copy.records,topics(copy),{restoring:true,snapshot:copy.engineV2})
  const inside=project(copy,current.desk,check)
  assert.deepEqual([inside.images,reopen(copy).images],[[],[]])
})
test('事务里用未克隆的拆分对象重建后再校字，不能失去已知的撤图边界',()=>{
  const original=append(append(begin(),'好的。'+show,{},.1,1.8),stop,{},5.3,6.2)
  const patch=correctionPatch(original.live,{index:0,speaker:'乙',text:'好的。',second:show,nextSpeaker:'甲'})
  original.shadow.sync(patch.records,[],{split:0})
  const data={...original.live,...patch,desk:original.desk}
  const after=project(data,original.desk,original.shadow,original)
  const copy=canvasData({...data,engineV2:snapshotFor(data,original.shadow,[],[],after.projection)})
  const check=createShadow(copy.id)
  check.sync(copy.records,topics(copy),{restoring:true,snapshot:copy.engineV2})
  assert.deepEqual(project(copy,copy.desk,check).images,[])
  const edit=correctionPatch(copy,{index:1,speaker:'甲',text:'请看窑炉剖视图！'})
  check.sync(edit.records)
  assert.deepEqual(project({...copy,...edit},copy.desk,check).images,[])
})
for(const [finish,start,link] of [[1.3,4.801,-1],[1.8,5.3,1]]){
  test('跨句图名重开按原间隔判断，校字、撤销后也不扩充时间精度 '+start,()=>{
    const first=append(begin(),'请看窑炉',{},.1,finish)
    const second=append(first,'剖视图。',{},start,6.4)
    const expected=link>0?[a]:[]
    const saved=save(second), restored=reopen(saved)
    assert.deepEqual([second.images,restored.images],[expected,expected])
    assert.equal(saved.engineV2.posterTimes,undefined)
    assert.deepEqual(saved.engineV2.posterLinks,[link])
    const bad=structuredClone(saved)
    bad.engineV2.posterLinks[0]=-link
    assert.ok(canvasData(bad).needsReview)
    const undo=correctionUndo(restored.live)
    const change=patch=>{
      restored.shadow.sync(patch.records)
      return project({...restored.live,...patch},restored.desk,restored.shadow,restored)
    }
    const edited=change(correctionPatch(restored.live,{index:1,speaker:'甲',text:'剖视图！'}))
    assert.deepEqual(reopen(save(edited)).images,expected)
    assert.deepEqual(reopen(save(change(undo))).images,expected)
    assert.doesNotMatch(JSON.stringify([restored.projection.graph,saved.records,restored.shadow.report()]),/posterLinks|posterSplits/)
    // A copied pair has the same slots, clocks and words, but no edge
    // identity. It only knows the original whole seconds.
    const copy=change({records:undo.records.map(row=>({...row}))})
    assert.equal(save(copy).engineV2.posterLinks,undefined)
    assert.deepEqual(copy.images,link>0?[]:[a])
  })
}
test('私密、待核、不同讲者与无图的相邻发言不留连接，不穿过隐藏原话撤图',()=>{
  for(const extra of [{private:true},{withdrawn:true},{speakerReview:true},{speaker:'乙'},{checking:true}]){
    const first=append(begin(),show,{},.1,1.8)
    const held=append(first,focus,extra,5.1,6.2)
    const archived=save(held)
    assert.equal(archived.engineV2.posterLinks,undefined)
    const result=append(reopen(archived),stop,{},6.5,7)
    assert.deepEqual(result.images,[a])
    assert.deepEqual(reopen(save(result)).images,[a])
  }
  const plain=append(append(begin(),neutral,{},.1,1.8),'接下来记录开炉的温度。',{},5.1,6)
  assert.equal(save(plain).engineV2.posterLinks,undefined)
})
test('拆分撤图指令保留首端，旧版没有端点时不得捏造时间',()=>{
  for(const [finish,start,expected] of [[1.8,5.3,[]],[1.3,4.801,[a]],[1,3,[]]]){
    const original=append(append(begin(),show,{},0,finish),stop,{},start,6.2)
    const current=reopen(save(original))
    const patch=correctionPatch(current.live,{index:1,speaker:'甲',text:stop,second:'收到。',nextSpeaker:'乙'})
    current.shadow.sync(patch.records,[],{split:1})
    const changed=project({...current.live,...patch},current.desk,current.shadow,current)
    const saved=save(changed)
    assert.deepEqual([changed.images,reopen(saved).images],[expected,expected])
    if(finish===1)assert.equal(saved.engineV2.posterTimes,undefined)
  }
})
const changeSpeaker = (prev, index) => {
  const live = prev.live
  const before = correctionUndo(live)
  const step = (current, patch) => {
    current.shadow.sync(patch.records)
    return project({ ...current.live, ...patch }, current.desk, current.shadow, current)
  }
  const patch = correctionPatch(live, { index, original: live.records[index], text: live.records[index].text, speaker: '乙' })
  const changed = step(prev, patch)
  return step(changed, before)
}
function scenario(end = 1.8, start = 5.1, cue = stop) {
  const one = append(begin(), show, {}, 0.3, end)
  const two = append(one, focus, {}, start, 6.2)
  const before = save(two)
  const three = append(two, cue, {}, 7.1, 8.2)
  return { before, after: save(three), two, three }
}
test('近边界追问接撤图，重开不回流', () => {
  const { two, three, after } = scenario()
  assert.deepEqual(two.images,[a])
  assert.deepEqual(three.images,[])
  assert.ok(revoked(two.rights, three.rights))
  assert.deepEqual(reopen(after).images,[])
})
test('追问后同一否定阻止旧档和活动窗口继续展示', () => {
  const { before, after } = scenario()
  assert.deepEqual([false,true].map(live=>versionRestricted(before,after,{live})),[true,true])
})
test('长停顿的指代不能因丢掉分秒变成撤图', () => {
  const { before, three, after } = scenario(1.1,4.9)
  assert.deepEqual(three.images,[a])
  assert.deepEqual(reopen(after).images,[a])
  assert.equal(versionRestricted(before,after),false)
})
for(const restored of [false,true])for(const i of [0,1]){
 test((restored?'重开':'现场') + '校对第' + i + '行后撤销，原撤图时序守恒', () => {
  const live = append(append(begin(), show, {}, 0.3, 1.8), stop, {}, 5.1, 6.2)
  const start = restored?reopen(save(live)):live
  assert.deepEqual(start.images,[])
  const result=changeSpeaker(start,i)
  assert.deepEqual(result.images,[])
  assert.deepEqual(save(result).engineV2.posterTimes,[[0,null,800],[1,100,null]])
  assert.deepEqual(reopen(save(result)).images,[])
 })
}
test('同一原件在新的公开发言中重新展示，早先指代仍须截断，其他图不受影响', () => {
  const { before, three } = scenario()
  const fresh = append(append(three, other, {}, 12, 13), show, {}, 15, 16)
  const saved = save(fresh)
  assert.deepEqual(fresh.images.sort(), [a,b].sort())
  assert.deepEqual(reopen(saved).images.sort(), [a,b].sort())
  assert.equal(versionRestricted(before,saved,{live:true}),true)
  assert.equal(versionRestricted(before,saved),true)
  assert.equal(versionRestricted(saved,save(append(fresh,neutral,{},18,19)),{live:true}),false)
})
test('连续指代合并必要的端点，重开后不扩大显示、编辑或报告载荷', () => {
  const first = append(begin(),show,{},0.3,1.8)
  const second = append(first,focus,{},5.1,6.8)
  const third = append(second,'请放大这张图的右上角。',{},10.1,11.8)
  const fourth = append(third,stop,{},15.1,16.2)
  assert.deepEqual(fourth.images,[])
  const times = [[0,null,800],[1,100,800],[2,100,800],[3,100,null]]
  const stored = save(fourth)
  assert.deepEqual(stored.engineV2.posterTimes,times)
  const reopened = reopen(stored)
  assert.deepEqual(reopened.images,[])
  assert.deepEqual(save(reopened).engineV2.posterTimes,times)
  assert.equal(posterClock(reopened.shadow.rows[1]).beginMs,5100)
  assert.equal(reopened.shadow.rows[1].beginMs,undefined)
  assert.doesNotMatch(JSON.stringify([reopened.projection.graph,stored.records,reopened.shadow.report()]),/posterTimes/)
})
test('未给出原图、改为他人、未公开或导入的指代不扩大本地精度', () => {
  for(const [source,extra] of [[neutral,{}],[show,{speaker:'乙'}],[show,{private:true}],
    [show,{withdrawn:true}],[show,{imported:true}],[show,{replayed:true}]]){
    const s = append(append(append(begin(),source,{},0.3,1.8),focus,extra,5.1,6.2),stop,{},7.1,8.2)
    assert.equal(save(s).engineV2.posterTimes,undefined)
  }
})
test('分句点名后追问撤图，不能被重开丢掉', () => {
  const first = append(begin(),'请看窑炉',{},0.3,1.8)
  const second = append(first,'剖视图。',{},2.1,3.8)
  const third = append(second,focus,{},7.1,8.2)
  const fourth = append(third,stop,{},9.1,10.2)
  assert.deepEqual(third.images,[a])
  assert.deepEqual(fourth.images,[])
  assert.deepEqual(reopen(save(fourth)).images,[])
})
test('整场改发言人姓名仍保留相同时间间隔，不能暂时复活已撤图', () => {
  const original=append(append(begin(),show,{},0.3,1.8),stop,{},5.1,6.2)
  const before = correctionUndo(original.live)
  const patch = correctionPatch(original.live,{index:0,text:show,speaker:'乙',all:true})
  original.shadow.sync(patch.records)
  const after = project({...original.live,...patch},original.desk,original.shadow,original)
  assert.deepEqual(after.images,[])
  assert.deepEqual(reopen(save(after)).images,[])
  original.shadow.sync(before.records)
  const undo = project({...after.live,...before},original.desk,original.shadow,after)
  assert.deepEqual(undo.images,[])
})

for (const start of [4.799, 4.800, 4.801]) {
  test('分成两段的图名，重新打开也应保留显示与否的边界 ' + start, () => {
    const first = append(begin(), '请看窑炉', {}, 0.1, 1.3)
    const second = append(first, '剖视图。', {}, start, 5.4)
    const third = append(second, focus, {}, 8.7, 9.1)
    const end = append(third, stop, {}, 9.9, 10.5)
    assert.deepEqual(second.images, start <= 4.8 ? [a] : [])
    assert.deepEqual(end.images, [])
    assert.deepEqual(reopen(save(end)).images, [])
  })
}

for (const [index, text] of [[0,'请看窑炉剖视图！'],[1,'这张图先不要展示！']]) {
  test('口述撤图后校对标点需保持时间依据 ' + index, () => {
    const original = append(append(begin(), show, {}, 0.3, 1.8), stop, {}, 5.1, 6.2)
    assert.deepEqual(original.images, [])
    const current = reopen(save(original))
    const record = current.live.records[index]
    const patch = correctionPatch(current.live, { index, original: record, text, speaker: record.speaker })
    current.shadow.sync(patch.records)
    const changed = project({ ...current.live, ...patch }, current.desk, current.shadow, current)
    assert.deepEqual(changed.images, [])
    assert.deepEqual(reopen(save(changed)).images, [])
    assert.deepEqual(save(changed).engineV2.posterTimes, [[0, null, 800], [1, 100, null]])
  })
}
