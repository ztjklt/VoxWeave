import assert from 'node:assert/strict'
import test from 'node:test'
import {withdrawLastPoster} from '../src/posterVeto.js'
import {withheldIntent} from '../src/presentationIntent.js'
import {matchPresentation} from '../src/presentationMatch.js'
import {createShadow} from '../src/engine/adapters.js'
import {stageView} from '../src/editorial.js'
import {projectStage} from '../src/engine/project.js'
import {publicationRights,revoked} from '../src/engine/publication.js'
import {transcriptRows} from '../src/corrections.js'

const card={id:'leaf',title:'落叶纹样图',keywords:'',visibility:'auto',src:'data:image/png;base64,YQ=='}
const other={id:'rock',title:'卵石构造图',keywords:'',visibility:'auto',src:'data:image/png;base64,Yg=='}
const show='落叶纹样图里有细小的锯齿。'
const action='这张图不许再公开。'
function view(lines,prior){
  const records=transcriptRows(lines.map((row,i)=>({recorded:true,speaker:'甲',begin:i*2,end:i*2+1,
    ...(typeof row==='string'?{text:row}:row)})))
  const live={id:'shape',theme:'ink',writer:'excerpt',speech:'whisper',autoArt:false,motionSession:true,
    outline:[],sources:{},records}
  const shadow=createShadow(live.id)
  shadow.sync(records,[],{restoring:true})
  const projection=projectStage(stageView(live),shadow,{presentationCards:[card,other]},prior?.projection)
  const rights=publicationRights(live,projection,shadow.rows,false)
  return {projection,rights,images:[...rights.posters.values()]}
}

test('an explicit prohibition on the current image removes an actual poster and survives reconstruction',()=>{
  const first=view([show])
  assert.deepEqual(first.images,[card.src])
  for(const text of ['请勿把这张照片放出来。','别把那张图投到大屏幕上。','这幅图禁止公开。','这张图别投了。',
    '不许把这张图放出来。','这张图片不允许继续显示。','请不要放映这幅图。',action]){
    assert.ok(withdrawLastPoster(text),text)
    const after=view([show,text],first)
    assert.deepEqual(after.images,[],text)
    assert.ok(revoked(first.rights,after.rights))
    assert.deepEqual(view([show,text]).images,[])
    assert.deepEqual(view([show,text,'请看卵石构造图。'],after).images,[other.src])
    assert.deepEqual(view([show,text,show],after).images,[card.src])
  }
})

test('a quotation, uncertainty, unseen subject, ballot and unrelated actions cannot remove a verified image',()=>{
  for(const text of ['听说这张图禁止公开。','她说“这张图别投了”。','如果这张图不能显示，请检查电源。',
    '这张图不准投吗？','这张图不要放映吗？','这张图不能显示。','这张图不允许继续显示是什么意思？',
    '这张图不许再公开的理由是什么？','下张图禁止公开。','这张图别投票。','这张图别投稿。','这张图别投入使用。',
    '首先别投标。','刚才说要不要放映这张图。','禁止公开我的名字。','下次这张图不要投了。']){
    assert.equal(withdrawLastPoster(text),false,text)
    assert.deepEqual(view([show,text]).images,[card.src],text)
  }
  for(const fields of [{speaker:'乙'},{begin:4.51,end:5.21},{partial:true},{provisional:true},{private:true},
    {final:false},{speakerReview:true},{imported:true},{gapReview:true},{replayed:true},{recorded:false}]){
    assert.deepEqual(view([show,{text:'树皮是浅褐色。',...fields}]).images,[card.src],JSON.stringify(fields))
    assert.deepEqual(view([show,{text:action,...fields}]).images,[card.src],JSON.stringify(fields))
  }
})

test('whole-year deferrals do not trigger on the title, independent descriptive dates still can',()=>{
  for(const text of ['明年才会展示落叶纹样图。','落叶纹样图留到下一年再放。','后年再看落叶纹样图。']){
    assert.ok(withheldIntent(text),text)
    assert.deepEqual(view([text]).images,[])
  }
  assert.deepEqual(view(['明年的展厅采用落叶纹样图里的纹样。']).images,[card.src])
})

test('ordinary display adverbs affect only the presentation denial check and cannot cross a pause',()=>{
  const match=text=>matchPresentation(text,[card],{localNames:true})
  for(const text of ['落叶纹样图里分别展示了两条细线。','落叶纹样图中特别展示了叶脉。']){
    assert.equal(withheldIntent(text),false,text)
    assert.equal(match(text),card,text)
    assert.equal(matchPresentation(text,[card]),null,'retain original scope for other consumers')
  }
  for(const text of ['这部分别展示落叶纹样图。','请区分，别展示落叶纹样图。','先区分 别展示落叶纹样图。',
    '特别展示时，落叶纹样图别展示。','落叶纹样图先别展示。','落叶纹样图请勿展示。']){
    assert.equal(match(text),null,text)
    assert.equal(withheldIntent(text),true,text)
  }
})
