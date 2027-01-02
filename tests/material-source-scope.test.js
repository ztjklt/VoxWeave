import assert from 'node:assert/strict'
import test from 'node:test'
import { zipSync, strToU8 } from 'fflate'
import { organizeMaterials, undoImport } from '../src/materialIntake.js'
import { preparePresentation, presentationHints } from '../src/presentationMaterials.js'
import { recommendedCards } from '../src/recommendedCards.js'
import { recommendedTerms } from '../src/recommendedTerms.js'
import { applyRecommendations, manualCard } from '../src/presentationGrant.js'
import { safePresentation } from '../src/presentation.js'

const pack = (name, files) => new File([zipSync(Object.fromEntries(Object.entries(files)
  .map(([k,text]) => [k,strToU8(text)])))],name)
const readImage = async file => 'data:image/png;base64,'+btoa(await file.text())
const digest = (files, base=preparePresentation({}), extra={}) => organizeMaterials(base,files,
  {readImage,recognize:async()=>({empty:true}),...extra})
const yes = doc => safePresentation(applyRecommendations(doc,{cards:recommendedCards(doc),terms:recommendedTerms(doc)}))
const image = (name,body='a') => new File([body],name+'.png',{type:'image/png'})
const a='林泉水车图', b='松岗凉亭图'
const positive='# 线路二\n建筑名为「罗盏」。\n!['+b+'](x.png)'
const left='# 线路一\n建筑名为「桐浔」。\n!['+a+'](x.png)'
const states = doc => yes(doc).cards.map(c=>c.visibility)
const right = pack('游览.zip',{'公开/讲义.md':positive,'公开/x.png':'b'})

test('the calling archive, the inner folder and the source document can each withhold an image and its names',async()=>{
  for (const [name,folder,file] of [
    ['禁止展示.zip','公开','讲义'], ['游览.zip','留存/请勿转发','讲义'], ['游览.zip','公开','讲义_仅限内部'],
  ]) {
    const source=pack(name,{[folder+'/'+file+'.md']:left,[folder+'/x.png']:'a'})
    const {doc}=await digest([source,right])
    const live=yes(doc)
    assert.deepEqual(states(doc),['private','auto'],name+' '+folder+' '+file)
    assert.ok(!presentationHints(live).includes('桐浔') && presentationHints(live).includes('罗盏'))
    assert.doesNotMatch(JSON.stringify(live),/留存\/|公开\/|\.zip|讲义_|请勿转发/u)
    const stale = applyRecommendations(doc,{cards:new Map(doc.cards.map(c=>[c,''])),terms:new Set(doc.terms)})
    assert.equal(stale.cards[0].visibility,'private')
  }
})

test('an explicit limitation on an image folder belongs to the referenced item, not its neighbour or a fresh source',async()=>{
  const files=pack('图解.zip',{'读我.md':'# 书页\n!['+a+'](不对外展示/x.png)\n!['+b+'](可用/x.png)',
    '不对外展示/x.png':'a','可用/x.png':'b'})
  const result=await digest([files])
  assert.deepEqual(states(result.doc),['private','auto'])
  assert.ok(result.warnings.some(w=>/核对/u.test(w)))
  const independent=await digest([image(a)])
  assert.deepEqual(states(independent.doc),['auto'])
  const prior=yes(independent.doc)
  const corrected=await digest([files],prior)
  assert.equal(corrected.doc.cards[0].reviewReason,'conflict')
  assert.equal(states(undoImport(prior,corrected.doc))[0],'private')
  for (const state of ['manual','private','auto']) {
    const chosen={...prior,cards:[manualCard(prior.cards[0],state)]}
    const next=await digest([files],chosen)
    assert.equal(next.doc.cards[0].visibility,state)
    assert.equal(next.doc.cards[0].reviewReason,'conflict')
    assert.ok(!next.doc.cards[0].quickGranted)
  }
})

const rels=(dir='')=>'<Relationships><Relationship Id="x" Target="'+dir+'media/a.png"/><Relationship Id="y" Target="'+dir+'media/b.png"/></Relationships>'
const pic=(name='Picture 1',id='x')=>'<pic><nvPicPr><cNvPr descr="'+(id==='x'?a:b)+'" name="'+name+'"/></nvPicPr><blip r:embed="'+id+'"/></pic>'
function slides(flag='',fields=pic(),hidden=false){
  return pack('露天图解.pptx',{
    'ppt/slides/slide1.xml':'<sld'+(hidden?' show="0"':'')+'><p><t>'+flag+'</t></p></sld>',
    'ppt/slides/slide2.xml':'<sld xmlns:r="rel"><p><t>青砖瓦</t></p>'+fields+'</sld>',
    'ppt/slides/_rels/slide2.xml.rels':rels('../'),'ppt/media/a.png':'a','ppt/media/b.png':'b',
  })
}

test('an explicit document notice covers later pages before selection, a quotation and a hidden note cannot redirect a public page',async()=>{
  for (const [line,hidden,expected] of [
    ['本报告禁止展示。',false,'private'], ['上一页不得展示。',false,'auto'],
    ['他说“本报告禁止展示”。',false,'auto'],['整份文档不得对外展示。',true,'auto'],
    ['请勿在投影上显示本文档。',false,'private'],
  ]) {
    const {preview}=await digest([slides(line,pic(),hidden),right],undefined,{preview:true})
    const {doc}=await digest([],undefined,{batch:preview,selection:preview.sections.slice(1)})
    assert.deepEqual(states(doc),[expected,'auto'],line)
    assert.ok(!JSON.stringify(doc).includes(line))
  }
})

test('Word restrictions follow actual subsection levels and reset only at an equal or higher level',async()=>{
  const heading=(n,s)=>'<p><pPr><pStyle w:val="Heading'+n+'"/></pPr><t>'+s+'</t></p>'
  const source=pack('里程.docx',{
    'word/document.xml':'<document xmlns:w="word" xmlns:r="rel">'+heading(1,'内部资料')+heading(2,'钢索')+
      '<p><t>'+'桥'.repeat(905)+'</t></p><p>'+pic()+'</p>'+heading(1,'步道')+'<p>'+pic('标识','y')+'</p></document>',
    'word/_rels/document.xml.rels':rels(),'word/media/a.png':'a','word/media/b.png':'b',
  })
  const {doc}=await digest([source])
  assert.deepEqual(states(doc),['private','auto'])
})

test('Office object and group warnings survive a failing decoder, without renaming the picture or limiting adjacent artwork',async()=>{
  for(const shape of [pic('请勿上屏'),'<grpSp><nvGrpSpPr><cNvPr descr="仅供内部"/></nvGrpSpPr>'+pic()+'</grpSp>']) {
    const source=slides('',shape+pic('公开','y'))
    const first=await digest([source])
    assert.deepEqual(states(first.doc),['private','auto'])
    assert.deepEqual(first.doc.cards.map(c=>c.title),[a,b])
    const issues=[]
    const partial=await digest([source],undefined,{onIssue:issue=>issues.push(issue),readImage:async f=>{
      if((await f.text())==='a')throw Error('未能读图')
      return readImage(f)
    }})
    const link=issues[0].link
    assert.equal(link.sectionId,partial.doc.sections.at(-1).id)
    const retry=await digest([image('另选图')],partial.doc,{link})
    assert.deepEqual(states(retry.doc),['auto','private'])
  }
})

test('retries of a failed archive picture keep its own origin only for that object',async()=>{
  const issues=[]
  const z=pack('楼层.zip',{['禁止展示/'+a+'.png']:'a'})
  await digest([z],undefined,{onIssue:v=>issues.push(v),readImage:async()=>{throw Error('需重新读取')}})
  const failed=issues.find(v=>v.retry)
  assert.equal(failed.retry.name,a+'.png')
  assert.deepEqual(states((await digest([failed.retry])).doc),['private'])
  assert.deepEqual(states((await digest([image(a,'different')])).doc),['auto'])
})

test('ordinary file dates, subject matters and common display phrases do not create a denial',async()=>{
  for(const folder of ['样张_20250218','内部结构','特别展示区','分别展示','海报制作','投影仪不能开机','Confident artists']){
    const z=pack('楼层.zip',{[folder+'/'+a+'.png']:'p'})
    assert.deepEqual(states((await digest([z])).doc),['auto'],folder)
  }
})
