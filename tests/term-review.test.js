import test from 'node:test'
import assert from 'node:assert/strict'
import { missingTerms, reviewText } from '../src/termReview.js'
import { correctionPatch, correctionUndo } from '../src/corrections.js'
import { canvasData } from '../src/sessions.js'
import { liveMarkdown } from '../src/live.js'

const base = { id:'room-a', speech:'aliyun', writer:'excerpt', title:'交流', hints:'Mantle,光谱标记,Red Leaf', outline:[], records:[] }
const draft = { partial:'测量分析工具叫做 Mangle', replace:true, id:'turn-1' }
const final = { final:'测量分析工具叫做。', id:'turn-1' }
test('truncated name is a speaker-only suggestion, never an automatic edit or export',()=>{
  const track = missingTerms()
  const row = {text:final.final,recorded:true,at:'01:20',speaker:''}
  const session={...base, records:[row]}
  const before = structuredClone(session)
  track.observe(draft,session,7)
  const note = track.observe(final,session,7)
  assert.deepEqual(note,{term:'Mantle',epoch:7})
  const text = reviewText(note,row,session,7)
  assert.equal(text,'测量分析工具叫做 Mantle。')
  assert.deepEqual(session,before)
  assert.equal(reviewText(note,row,session,8),undefined)
  assert.equal(reviewText(note,row,{...session,hints:''},7),undefined)
  assert.equal(reviewText(note,{...row},session,7),undefined)
  const saved = canvasData({...session,termNotes:[note]})
  assert.ok(!saved.termNotes)
  assert.deepEqual(saved.records,session.records)
  assert.equal(JSON.stringify(saved).includes('Mangle'),false)
  assert.equal(liveMarkdown(session).includes('Mangle'),false)
  const fixed = correctionPatch(session,{index:0,original:row,speaker:'',text})
  assert.equal(fixed.records[0].text,text)
  assert.deepEqual(correctionUndo(session).records,[row])
  assert.equal(track.observe(final,session,7),undefined)
})
test('exact full words or a unique long Latin spelling are allowed for review, not a completion guess',()=>{
  for(const [s,t,hints] of [['光谱标记','光谱标记'],['red leaf','Red Leaf'],['manttle','Mantle'],
    ['manle','Mantle'],['meny',undefined],['光普标记',undefined],['mantel',undefined],['mant',undefined],
    ['mantle',undefined,'Mantle,MantleS'],['random',undefined],['Mantle',undefined,'']]){
    const scope = {...base,hints:hints ?? base.hints}
    const t0=missingTerms()
    t0.observe({...draft,partial:'这个项目全称是'+s},scope,1)
    assert.equal(t0.observe({...final,final:'这个项目全称是。'},scope,1)?.term,t,s)
  }
})
for (const flag of ['private','withdrawn','replayed','checking','captionCheck','gapReview','draft','review','speakerReview','imported','repair','clipped'])
  test('blocked candidate during ' + flag,()=>{
    const t0=missingTerms()
    t0.observe({...draft,[flag]:true},base,2)
    assert.equal(t0.observe(final,base,2),undefined)
  })
test('switch, restart, revocation, changing hypothesis, different turn and quoted material all invalidate suggestions',()=>{
  for(const item of [{reconnecting:true},{stopping:true},{error:true},{vocabularyBoundary:true},{restart:true},
    {...draft,id:'turn-2'},{...draft,partial:'目前有四种方案'},{...draft,replace:false},{...draft,partial:''}]){
    const t0=missingTerms()
    t0.observe(draft,base,2)
    t0.observe(item,base,2)
    assert.equal(t0.observe(final,base,2),undefined)
  }
  for(const [change,scope,epoch] of [[{id:'turn-2'}],[{private:true}],[{final:'之前的计算工具叫做。'}],
    [{final:'测量分析工具叫做 A？'}],[{}, {...base,id:'room-b'}],[{}, {...base,hints:''}],[{},base,5]]){
    const t0=missingTerms()
    t0.observe(draft,base,2)
    assert.equal(t0.observe({...final,...change},scope||base,epoch||2),undefined)
  }
  for(const prefix of ['这位同学叫做','别人说产品叫','假如这个工具叫','撤回这段。例如','私密内容，比如','我叫','这不是新系统叫','显示报价为','这个项目提到']){
    const t0=missingTerms()
    t0.observe({...draft,partial:prefix+' Mantle'},base,2)
    assert.equal(t0.observe({...final,final:prefix+'。'},base,2),undefined)
  }
})
