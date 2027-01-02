import assert from 'node:assert/strict'
import test from 'node:test'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { motionFocus, soloName } from '../src/motionScore.js'
import { stageView } from '../src/editorial.js'
import { identifyTopics } from '../src/topicFlow.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { typedNameChange, dictatedLabel } from '../src/namingOrigin.js'
import { correctionPatch, correctionUndo } from '../src/corrections.js'

const introduction = '我们给这个工序起了个名字，叫白云折页。'
const spelling = '我们给这个工序起了个名字，叫白芸折页。'

function demo(text = introduction, preceding = []) {
  let talk = {id:'paper', title:'现场', theme:'ink', writer:'excerpt', speech:'whisper',
    outline:[], records:[], photos:{}, sources:{}}
  const shadow = createShadow(talk.id, () => 0)
  for (const [i, phrase] of [...preceding, text].entries()) {
    const row = { text:phrase, recorded:true, at:'00:0' + i, to:'00:0' + (i + 1) }
    const records = [...talk.records, row]
    shadow.sync(records)
    const next = recordedExcerpt(talk, row, i, shadow.rows)
    talk = { ...talk, ...next, outline: identifyTopics(next.outline), records }
  }
  const read = (current) => {
    shadow.sync(current.records)
    const graph = projectStage(stageView(current), shadow).graph
    const world = layoutField(stabilizeField(graph), {simpleMotion:true})
    return {graph, world, focus:motionFocus(world)}
  }
  return {talk, read}
}

test('自动听写的名称只加来源，正文、标题、镜头和连线原样保留', () => {
  const previous = ['山谷里昨天刚下过雨。','前面的路正在施工。','我们绕道去了工厂。']
  for (const a of [introduction, spelling, '我们给这个地方起了个名字，叫青山书院。']) {
    for (const lead of [[], previous]) {
      const {talk,read} = demo(a,lead)
      const raw=read(talk)
      const checked=read({...talk,records:talk.records.map((r,i)=>i===lead.length?{...r,nameEdited:true}:r)})
      assert.equal(raw.focus?.naming?.heard,true,a)
      assert.equal(checked.focus?.naming?.heard,undefined)
      assert.equal(raw.focus.naming.label,checked.focus.naming.label)
      assert.equal(raw.focus.node.detail,a)
      assert.equal(soloName(raw.world),true)
      assert.deepEqual(raw.world.wires,checked.world.wires)
      assert.deepEqual(raw.world.nodes.map(({x,y,w,h})=>[x,y,w,h]),checked.world.nodes.map(({x,y,w,h})=>[x,y,w,h]))
      assert.equal(JSON.stringify(raw.graph).split('"dictatedName"').length,2)
      assert.equal(JSON.stringify(checked.graph).includes('nameEdited'),false)
    }
  }
})

test('私有提示不能充当公开证据，隐私、导入、撤回和未定稿不附来源', () => {
  const {talk,read} = demo()
  const record=talk.records[0]
  const applies=row=>dictatedLabel(row,introduction,'叫白云折页','白云折页')
  assert.equal(applies(record),true)
  for (const delta of [{recorded:false},{recorded:undefined},{nameEdited:true},{imported:true},{draft:true},
        {provisional:true},{private:true},{review:true},{withdrawn:true},{text:spelling}])
    assert.equal(applies({...record,...delta}),false)
  for (const delta of [{private:true},{withdrawn:true}]) {
    const out=JSON.stringify(read({...talk,records:[{...record,...delta}]}).graph)
    assert.equal(out.includes('白云折页'),false)
    assert.equal(out.includes('dictatedName'),false)
  }
  const proof=read({...talk,hints:'白云折页、绿洲',privateTerms:['白云折页','云里']})
  assert.equal(proof.focus?.naming?.heard,true)
  assert(!/绿洲|云里/u.test(JSON.stringify(proof.graph)))
})

test('换署名或换开场不冒充改名，校字和撤销只更改原行', () => {
  const {talk,read}=demo()
  const before = correctionUndo(talk)
  const change=(text,speaker='')=>correctionPatch(talk,{index:0,text,speaker})
  assert.equal(typedNameChange(talk.records[0],spelling),true)
  assert.equal(typedNameChange(talk.records[0],'大家给工序起了个名字，叫白云折页。'),false)
  assert.equal(change(introduction,'校对员').records[0].nameEdited,undefined)
  assert.equal(change(introduction.replace('我们','大家')).records[0].nameEdited,undefined)
  const edited=change(spelling)
  assert.equal(edited.records[0].nameEdited,true)
  assert.equal(talk.records[0].nameEdited,undefined)
  const after=read({...talk,...edited})
  assert.equal(after.focus?.naming?.heard,undefined)
  assert.equal(JSON.stringify(after.graph).includes('白云折页'),false)
  assert.equal(read({...talk,...edited,...before}).focus?.naming?.heard,true)
})

test('改名同步本行标题、要点和来源，自动旧图不复用，手动锚点仍归原话', () => {
  const {talk,read} = demo()
  const before = '白云折页', after = '白芸折页'
  const draft = {index:0,speaker:'',text:spelling}
  const automatic = {src:'a',automatic:true,anchor:'叫'+before}
  const hand = {src:'b',anchor:'叫'+before}
  for(const image of [automatic,hand,null]){
    const old={...talk,photos:{[before]:image}}
    const patch=correctionPatch(old,draft)
    assert.equal(patch.outline[0].label,after)
    assert.deepEqual(patch.outline[0].points,['叫'+after])
    assert.deepEqual(patch.sources,{[after]:[0]})
    assert.deepEqual(patch.photos,image===automatic?{}:{[after]:image?{...hand,anchor:'叫'+after}:null})
    assert.equal(correctionUndo(old).photos[before],image)
    if (image===automatic) assert.equal(read({...old,...patch}).focus?.naming?.label,after)
    const again=correctionPatch({...old,...patch},{...draft,text:introduction})
    assert.equal(again.outline[0].label,before)
  }
})

test('新名遇到已有图片或分支、多个独立来源时不静默覆盖，手工标题不跟改', () => {
  const {talk}=demo()
  const after='白芸折页',before='白云折页'
  const draft={index:0,text:spelling,speaker:''}
  for (const session of [
    {...talk,photos:{[after]:null}},
    {...talk,outline:[...talk.outline,{label:after,points:['复制'],pointSources:[1]}]},
    {...talk,sources:{[before]:[0,1]}, records:[...talk.records,{text:before+'还有第二种做法。'}]},
  ]) {
    assert.throws(()=>correctionPatch(session,draft),/核对名称/)
    assert.throws(()=>correctionPatch(session,{...draft,checked:true}),/不重复/)
    assert.equal(session.outline[0].label,before)
  }
  for(const session of [{...talk,corrected:true},{...talk,outline:talk.outline.map(t=>({...t,spokenTopic:false}))}])
    assert.equal(correctionPatch(session,draft).outline[0].label,before)
})

import { nameReviews, currentNameReview } from '../src/nameReview.js'

test('待核对的字形跟着命名动词出现，手动输入不冒充听写', () => {
  const {talk,read} = demo()
  const {focus,graph} = read(talk)
  assert.equal(focus.naming.phrase,'叫白云折页')
  assert.equal(focus.naming.dictated,true)
  const keyed = {...talk,records:talk.records.map(r=>({...r,typed:true}))}
  assert.equal(read(keyed).focus.naming.dictated,undefined)
  assert.equal(nameReviews(keyed, graph).size,0)
  assert(focus.naming.font < read(keyed).focus.naming.font)
  const original = talk.records[0]
  const cases = [{review:true},{speakerReview:'short'},{captionCheck:true},{gapReview:true},
    {provisional:true},{withdrawn:true},{needsReview:true},{private:true},{noRecord:true},
    {hidden:true},{public:false},{revoked:true},{imported:true},{final:false},{partial:true}]
  for(const delta of cases){
    const row = {...original,...delta}
    assert.equal(dictatedLabel(row,introduction,'叫白云折页','白云折页'),false)
    assert.equal(nameReviews({...talk,records:[row]},graph).size,0)
  }
})

test('核对入口只引用同一可见发言，编辑、撤回、同名、隐藏和未发表时失效', () => {
  const {talk,read} = demo(introduction,['这是一本新画册。'])
  const {graph} = read(talk)
  const row = talk.records.at(-1)
  const hit = nameReviews(talk,graph).get(row)
  assert.equal(hit.index,1)
  assert.equal(row.text.slice(...hit.range),'白云折页')
  assert.deepEqual(currentNameReview(talk,graph,null,hit),hit)
  assert(!currentNameReview(talk,graph,new Map([[row,{}]]),hit))
  assert(!currentNameReview(talk,{...graph,branches:[]},null,hit))
  assert(!currentNameReview(talk,{...graph,narrated:false},null,hit))
  for (const delta of [{accountPause:true},{showcase:true},{summaryReview:true},{needsReview:true},
        {records:[]},{records:[...talk.records,{...row}]},
        {records:talk.records.map(r=>({...r}))},{outline:talk.outline.map(b=>({...b,pointSources:[0]}))}]) {
    assert(!currentNameReview({...talk,...delta},graph,null,hit))
  }
  const edited=correctionPatch(talk,{...hit,text:spelling,speaker:''})
  assert(!currentNameReview({...talk,...edited},graph,null,hit))
  assert(!currentNameReview(talk,graph,null,{...hit,range:[1,7]}))
})
