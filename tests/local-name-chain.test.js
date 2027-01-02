import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { PassThrough } from 'node:stream'
import { setImmediate as tick } from 'node:timers/promises'
import children from 'node:child_process'
import { syncBuiltinESMExports } from 'node:module'
import { preparePresentation, presentationHintList } from '../src/presentationMaterials.js'
import { recommendedTerms } from '../src/recommendedTerms.js'
import { applyRecommendations, manualTerm, recheckGrants, releaseRecommendations } from '../src/presentationGrant.js'
import { indexMaterials, appendMaterials } from '../src/presentationImport.js'
import { safePresentation } from '../src/presentation.js'
import { termPreview } from '../src/launchReview.js'
import { contextPayload } from '../src/asrSession.js'
import { buildAsrContext, parseContextFrame } from '../server/asrContext.js'
import { speechHints, vocabularyBook, lostVocabulary, narrowAliases } from '../server/speechPrivacy.js'
import { glossary, spokenTerms } from '../src/terms.js'
import { connectSpeech } from '../server/speech.js'
import { draftHints, localReading } from '../server/local.js'
import { missingTerms, reviewText } from '../src/termReview.js'
import { nameReviews } from '../src/nameReview.js'
import { correctionPatch, correctionUndo } from '../src/corrections.js'
import { canvasData } from '../src/sessions.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'

const local = (hints, recent = []) => buildAsrContext({hints: speechHints(hints), recent}, {local:true})
const proposals = doc => [...recommendedTerms(doc)].map(t => t.name)
const grant = doc => applyRecommendations(doc, {terms:recommendedTerms(doc),cards:new Map()})
const fixture = async text => {
  const files = [new File([text], '会务材料.txt', {type:'text/plain'})]
  const indexed = await indexMaterials(files)
  return (await appendMaterials(preparePresentation({}), indexed.sections)).doc
}

test('完整版本和专名从独立文字附件到授权提示，撤销后只留手选和手填', async () => {
  for (const [line, name] of [
    ['观测工具名为 Mint Ledge 3.2。','Mint Ledge 3.2'],
    ['新软件名为 MireLake v2.3。','MireLake v2.3'],
    ['这个设备叫 Field Note 3D。','Field Note 3D'],
    ['这款设备叫 Mesa Lark Studio 3。','Mesa Lark Studio 3'],
    ['新工具的全称是桂树湾。','桂树湾'],
    ['软件代号为映雾。','映雾'],
    ['The tool is called Keen Bark 3.2.','Keen Bark 3.2'],
  ]) {
    const doc = await fixture(line)
    assert.deepEqual(proposals(doc),[name],line)
    const hand = { name:'手选花桥',reading:'花乔',aliases:'仅在本机的简称',sectionId:'',kind:'手填',selected:true }
    doc.terms.push(hand)
    const hints = d => presentationHintList(d,'手填词').hints
    assert.equal(hints(doc),'手填词,手选花桥,花乔')
    const selected=safePresentation(grant(doc))
    const preview=termPreview(hints(selected))
    assert.deepEqual(preview.terms,['手填词','手选花桥','花乔',name])
    assert.deepEqual(local(hints(selected)).terms,preview.terms)
    assert.equal(hints(releaseRecommendations(selected)),hints(doc))
    assert.equal(selected.sections.some(s=>s.share),false)
    assert.deepEqual(local('',[{text:line}]).terms,[name])
  }
})

test('不能从含糊或已更正的命名中截出一个似是而非的名称', () => {
  for (const text of ['项目名为 Mist Cloud，还没确定。','如果工具叫 Arbor Sea。','系统不叫 Wind Fork。',
    '撤回上文，项目叫 CedarVane。','工具名为尚未定稿。','The tool is not named Ash Pond.',
    '系统名为《雨林》2。','软件不 叫 Coast Fog。','这款产品名为 Bright Brook 或者 Bright Branch。']) {
    assert.deepEqual(proposals(preparePresentation({outline:text})),[],text)
    assert.deepEqual(local('',[{text}]).terms,[],text)
  }
  for (const text of ['产品名为 Rise Glen beta。','软件名为 Far Gate 2024。','网页 https://portal.invalid/Presto。',
    '软件名为 Foyer View ２.０。','工具名为 Billow Cabinet Amplifier 3.21。'])
    assert.deepEqual(proposals(preparePresentation({outline:text})),[],text)
})

test('恢复旧快照需重新核对原名、字母大小写、当前授权来源和版本', () => {
  const doc=grant(preparePresentation({outline:'这款软件名为 Mint Feather。'}))
  const updated=text=>({...doc,sections:doc.sections.map(s=>({...s,title:'会务',text}))})
  const read=changed=>presentationHintList(recheckGrants(changed)).hints
  assert.equal(read(updated('新版本的软件名为 Mint Feather。')),'Mint Feather')
  for (const text of ['软件名为 Mist Garden。','软件不叫 Mint Feather。','软件名为 Mint Feather 3。',
    '软件名为 MINT FEATHER。','如果项目名为 Mint Feather。']) assert.equal(read(updated(text)),'',text)
  for(const delta of [{sectionId:''},{sectionId:'removed'},{reading:'新增读音'},{private:true}])
    assert.equal(read({...doc,terms:doc.terms.map(t=>t.quickGranted?{...t,...delta}:t)}),'')
  const manual=updated('手选名称另有来源。')
  manual.terms=manual.terms.map(t=>t.quickGranted?manualTerm(t,true):t)
  assert.equal(read(manual),'Mint Feather')
})

test('一次替换不能改写人物、控制语、数量、版本和冲突词，原始听写单独保留', () => {
  const spell=(input,text)=>localReading({text},local(presentationHintList(null,input).hints).correct)
  for(const line of ['同事云腾上台发言。','新项目不叫云腾。','别把云腾改成云藤。','撤回上句，项目叫云腾。',
    '如果这个产品叫云腾。','云腾老师今天在场。','云腾教授讲过。','今天我叫云腾。',
    '题外话，云腾。','这个人叫云腾。','请撤 回 云腾。','项目不 叫云腾。','它叫云腾二号。']) {
    assert.deepEqual(spell('云藤=云腾',line),{text:line},line)
  }
  for(const [hints,word] of [['云藤=云腾,韵腾','云腾'],['BayOak=BOC,Bayoak=BOC','BOC'],
    ['BayOak=BOC,SilverFrost=boc','BOC'],['Rook 7=Rook 6','Rook 6'],['Rook=Rook 6','Rook 6'],
    ['九台=五台','五台'],['五号=六号','六号'],['Mist Gate=MGX','MGX v2'],['Mist Gate=MGX','MGX 3.2'],
    ['型号三=型号四','型号四'],['北区=南区','南区'],['收支增加=收支减少','收支减少'],
    ['Mist Gate=MGX','MGX Pro'],['Mist Gate=MGX','M G X-3'],['Mist Gate=MGX','mgx'],
    ['Mist Gate=MGX','MGX 二代'],['Mist Gate=MGX','MGX Relay'],['Mist Gate=MGX','M GX']]){
    const line='这个工具叫 '+word+'。'
    assert.deepEqual(spell(hints,line),{text:line},hints)
  }
  const raw='这个工具叫 M G X。'
  assert.deepEqual(spell('Mist Gate=MGX',raw),{text:'这个工具叫 Mist Gate。',heard:raw})
  assert.deepEqual(spokenTerms('MGX','MGX 3.2 和 MGX Pro'),[])
  assert.deepEqual(spokenTerms('MGX','MGX 3.2 和 MGX。'),['MGX'])
  assert.deepEqual(spell('云藤','项目叫云腾。'),{text:'项目叫云腾。'})
  assert.deepEqual(spell('云藤=云腾','新工具叫云腾。'),{text:'新工具叫云藤。',heard:'新工具叫云腾。'})
})

test('提示预算不产生截断别名，后来增加的同音冲突持续约束排队旧句', () => {
  const prefix='山岬='+'岬'.repeat(589)+','
  const parse=hints=>buildAsrContext(parseContextFrame('context:'+JSON.stringify({hints})),{local:true})
  assert.equal(parse(prefix+'松原=松原街口').correct('松原街口'),'松原')
  assert.equal(parse(prefix+'松原=松原街口东侧').correct('松原街口'),'松原街口')
  assert.deepEqual(parse(prefix+'森林观察工作站入口').terms,['山岬'])
  const full=Array.from({length:24},(_,i)=>'风口'+i).join(',')+',云藤=云腾'
  assert.equal(parse(full).correct('云腾'),'云腾')
  const vocabulary={hints:'天帆=天翻,松羽=松雨'}, turn={vocabulary}
  const prior=vocabularyBook(vocabulary),next=vocabularyBook({hints:vocabulary.hints+',甜帆'})
  assert.equal(lostVocabulary(prior,next),true)
  narrowAliases(turn,next)
  narrowAliases(turn,prior)
  assert.equal(turn.allowedAliases.correct('天翻和松雨'),'天翻和松羽')
  assert.equal(prior.correct('天翻和松雨'),'天帆和松羽')
})

test('无资料只从公开定稿取名，草稿不把子串、相近字母、另一版本和否定句作为依据', () => {
  const text='本场采用的新系统叫 Pico Kite Pro。'
  for(const blocked of ['private','withdrawn','review','partial','checking','speakerReview','draft','unverified','gapReview'])
    assert.deepEqual(local('',[{text,[blocked]:true}]).terms,[])
  const approved=local('手填词',[{text}])
  assert.deepEqual(approved.terms,['手填词','Pico Kite Pro'])
  assert.equal(approved.correct('平台叫 Pico Kite。'),'平台叫 Pico Kite。')
  assert.equal(draftHints('Pico Kite Pro',text),'Pico Kite Pro')
  assert.equal(draftHints('NRX','新软件简称为 N R X。'),'NRX')
  for (const wrong of ['NRX-4','MNRX','产品不叫NRX。','NRZ','NRX v2','同学NRX上台。'])
    assert.equal(draftHints('NRX',wrong),'',wrong)
  assert.equal(draftHints('谷维云、谷微匀','套件叫谷微云。'),'')
})

test('换行或下一句更正时，旧标题和旧提词不能回流，独立许可仍生效',()=>{
  for(const [first,next,name] of [['产品名为 Glint Sky。','不叫 Glint Sky。','Glint Sky'],
    ['工具名为蓝衡。','刚才这个名字说错了。','蓝衡'],['系统名为岭舟。','不是岭舟，是岭洲。','岭舟']]){
    const recent=[{text:first},{text:next}],outline=[{label:name,points:[first]}]
    assert.deepEqual(proposals(preparePresentation({outline:first+'\n'+next})),[])
    assert.deepEqual(buildAsrContext({recent,outline,hints:'独立词'},{local:true}).terms,['独立词'])
    assert.deepEqual(local('',[...recent,{text:'新工具名为香泉。'}]).terms,['香泉'])
  }
  assert.deepEqual(local('',[{text:'这个项目叫霁川。'},{text:'我们不用单独安装。'}]).terms,['霁川'])
  const text='说明'.repeat(54)+'工具名为 Red Ford 3.2。'
  const s={speech:'whisper',records:[{text}],outline:[{label:'Meadow Sketch Studio',points:[text]}]}
  assert.deepEqual(contextPayload(s).recent,[])
  assert.deepEqual(contextPayload(s).outline,[])
  assert.deepEqual(buildAsrContext({recent:s.records,outline:s.outline},{local:true}).terms,[])
})

function propose({hints='松晨馆',speech='whisper-speakers',prefix='新工具的全称是',
    heard='松晨馆',tail='',partial={},final={},before,change,manualHints,doc}={}) {
  const session={id:'local',title:'校验',speech,hints,manualHints,writer:'excerpt',records:[],outline:[],sources:{}}
  const tracker=missingTerms(), id='local-1'
  if(before) tracker.observe({id,partial:before,replace:true},session,2,doc)
  tracker.observe({id,partial:prefix+heard,replace:true,...partial},session,2,doc)
  const item={id,final:prefix+tail+'。',...final}
  const note=tracker.observe(item,{...session,...change},2,doc)
  const row={recorded:true,text:item.final,speaker:'',at:'00:03'}
  const source=createShadow(session.id)
  source.sync([row])
  Object.assign(session,recordedExcerpt(session,row,0,source.rows),{records:[row]})
  return {note,row,session,draft:reviewText(note,row,session,2,doc)}
}

function projected(session) {
  const source=createShadow(session.id)
  source.sync(session.records)
  return projectStage(stageView(session),source).graph
}
function points(session) {
  return projected(session).branches
    .flatMap(b=>b.groups.flatMap(g=>g.items.map(item=>item.text)))
}

for(const speech of ['whisper','whisper-speakers']) {
  test(speech+' 的句末漏字与单字分歧只供核对，手动保存后才可见，撤销恢复原句',()=>{
    for(const tail of ['', '松辰馆']){
      const prefix='这次演示的新工具名为'
      const {session,note,row,draft}=propose({speech,tail,prefix})
      const old=prefix+tail+'。'
      assert.equal(row.text,old)
      assert.equal(draft,prefix+'松晨馆。')
      assert.equal(note.conflict,!!tail)
      assert.ok(!JSON.stringify(points(session)).includes('松晨馆'))
      assert.equal(canvasData({...session,termNotes:[note]}).termNotes,undefined)
      const patched={...session,...correctionPatch(session,{index:0,original:row,text:draft,speaker:''})}
      assert.equal(patched.records[0].text,draft)
      assert.equal(patched.records[0].nameEdited,true)
      assert.equal(JSON.stringify(projected(patched)).includes('"dictatedName"'),false)
      assert.match(points(patched).join(''),/松晨馆/u)
      const restored={...patched,...correctionUndo(session)}
      assert.equal(restored.records[0].text,old)
      assert.ok(!JSON.stringify(points(restored)).includes('松晨馆'))
      assert.equal(reviewText(note,row,session,3),undefined)
      assert.equal(reviewText(note,row,{...session,hints:''},2),undefined)
      assert.equal(reviewText(note,row,{...session,id:'other'},2),undefined)
      assert.equal(reviewText(note,{...row},session,2),undefined)
      assert.equal(reviewText({...note},row,session,2),undefined)
    }
    assert.equal(propose({speech,hints:'Ice Arrow Studio',heard:' Ice Arrow Studio'}).draft,'新工具的全称是 Ice Arrow Studio。')
    assert.equal(propose({speech,hints:'PDR',heard:' P D R'}).draft,'新工具的全称是 PDR。')
  })
}

test('定稿、临时字、权限或发言身份任一有疑点，讲者也不收到拼字建议',()=>{
  for(const data of [
    {hints:''},{hints:'松晨馆,松辰馆'},{hints:'松晨馆=松辰馆'},{heard:'松辰馆'},
    {tail:'松晨馆'},{tail:'松晨'},{tail:'松晨馆新版'},{tail:'松晨关'},{tail:'松晨亭'},
    {hints:'NLB',heard:' nlb'},{hints:'NLB,Nlb',heard:' NLB'},
    {hints:'Nova 2',heard:' Nova 2'},{hints:'Nova',heard:' Nova 2'},
    {prefix:'如果这个项目叫'},{prefix:'同学叫'},{prefix:'请撤回，产品叫'},
    {prefix:'今天系统不叫'},{prefix:'不要上屏，新项目叫'},{before:'这段不要记录'},
    {final:{id:'local-2'}},{final:{heard:'这是原始听写'}},{final:{gapRestored:true}},
    {partial:{private:true}},{partial:{checking:true}},{partial:{replace:false}},
    {final:{withdrawn:true}},{final:{private:true}},{final:{speakerReview:true}},
    {change:{hints:''}},{change:{id:'new'}},{change:{speech:'whisper'}},{change:{accountPause:true}},
    {partial:{visibility:'private'}},{final:{checking:true}},{final:{unverified:true}},
  ])assert.equal(propose(data).draft,undefined,JSON.stringify(data))
})

test('选中的标准写法可供本人核对，读法、未选项和后续撤回不可以',()=>{
  const doc={terms:[{name:'Stone Bay',reading:'柚石堂',selected:true},{name:'萤花屿',selected:false}]}
  const hints=presentationHintList(doc).hints
  assert.equal(hints,'Stone Bay,柚石堂')
  const data={doc,hints,manualHints:'',prefix:'这个平台名为'}
  const {session,note,row,draft}=propose({...data,heard:' Stone Bay'})
  assert.equal(draft,'这个平台名为 Stone Bay。')
  assert.equal(propose({...data,heard:'柚石堂'}).draft,undefined)
  assert.equal(propose({...data,heard:'萤花屿'}).draft,undefined)
  assert.equal(reviewText(note,row,session,2,{terms:[]}),undefined)
  for(const text of ['撤回上一句。','刚才说错了。','上句不要记录。']){
    const after={...session,records:[row,{recorded:true,text}]}
    assert.equal(reviewText(note,row,after,2,doc),undefined,text)
  }
})

test('公开定稿的简称、代号和小版本可以按原字校对，不截标题、不猜缩写',()=>{
  for(const [prefix,term] of [['这款软件的简称是','KTC'],['这个项目代号为','云盏'],
    ['这台设备代号是','RK-4'],['工具名为','Fir v2.1'],['系统叫','Foil 8.4.1']]){
    const tail=(/^[A-Z]/u.test(term)?' ':'')+term
    const {session,row}=propose({prefix,hints:'',tail})
    const graph=projected(session), hit=nameReviews(session,graph).get(row)
    assert.equal(graph.branches[0]?.label,term)
    assert.equal(row.text.slice(...hit.range),term)
    assert.equal(hit.name,term)
  }
  for(const line of ['我的朋友简称是青杏','如果平台代号为岩镜','设备不叫 Lon 3.2','新系统代号为 A.B.C',
    '这款软件简称是 K V T','这个产品简称是 Fog or Fir','产品名为 Dawn Star Office','平台代号是短桥或长桥']){
    const {session}=propose({prefix:line,hints:''})
    assert.ok(!session.outline.some(b=>b.spokenTopic),line)
  }
  for (const [hint,heard] of [['薄荷村','薄荷市'],['月林屋','月林灯'],['云石楼、芸时楼','云石楼'],['岩石馆','项目叫岩石馆 v2']])
    assert.equal(draftHints(hint,heard),'',heard)
  assert.equal(draftHints('竹篱馆','竹离馆'),'竹篱馆')
})

test('本地语音帧经工作进程边界只送选定的完整名称，定稿保留原听写', {timeout:4000}, async t => {
  const doc=grant(await fixture('新系统叫 Mint Ledge 3.2。'))
  const {hints}=presentationHintList(doc,'Mist Gate=MGX')
  const inputs=[], sent=[]
  const worker=Object.assign(new EventEmitter(),{
    stdin:new PassThrough(), stdout:new PassThrough(), kill:()=>worker.stdout.end(),
  })
  const stub=t.mock.method(children,'spawn',()=>worker)
  syncBuiltinESMExports()
  t.after(()=>{stub.mock.restore();syncBuiltinESMExports()})
  const partial='这个工具名为 Mint Ledge 3.2。', raw='这个工具叫 M G X。'
  worker.stdin.on('data',bytes=>{
    const {mode,hints}=JSON.parse(bytes)
    inputs.push({mode,hints})
    worker.stdout.write(JSON.stringify({text:mode==='draft'?partial:raw})+'\n')
  })
  const client=Object.assign(new EventEmitter(),{
    readyState:1, send(s){sent.push(JSON.parse(s))},
    close(){if(this.readyState===1){this.readyState=3;this.emit('close')}},
  })
  const closed=once(client,'close')
  connectSpeech(client,{},'whisper-speakers',hints,undefined,
    {preview:true,rehearsal:true,review:false,animation:false})
  worker.stdout.write('{"ready":true}\n')
  const message=(s,binary=false)=>client.emit('message',Buffer.from(s),binary)
  message('context:'+JSON.stringify(contextPayload(null,hints)))
  const frame=Buffer.alloc(4800)
  for(let i=0;i<2400;i++)
    frame.writeInt16LE(Math.round(2400*(.6+.3*Math.sin(i/145))*Math.sin(i*.05)+900*Math.sin(i*.132)),2*i)
  for(let n=0;n<3;n++){
    for(let i=0;i<5;i++)message(frame,true)
    await tick()
  }
  message('stop')
  await closed
  const drafts=inputs.filter(job=>job.mode==='draft')
  assert.equal(drafts[0]?.hints,'',JSON.stringify(inputs))
  assert.equal(drafts[1]?.hints,'Mint Ledge 3.2',JSON.stringify(inputs))
  const last=inputs.find(job=>job.mode==='final')
  assert.match(last.hints,/Mist Gate、Mint Ledge 3\.2/u)
  assert.doesNotMatch(JSON.stringify(inputs),/新系统|MGX|会务材料/u)
  const result=sent.find(item=>item.final)
  assert.equal(result?.final,'这个工具叫 Mist Gate。',JSON.stringify(sent))
  assert.equal(result.heard,raw)
})
