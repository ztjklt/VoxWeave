import test from 'node:test'
import assert from 'node:assert/strict'
import { applyRecommendations, hasQuickGrant, manualCard, manualTerm, editTerm, keepPrivateCopy, revokedChoice } from '../src/presentationGrant.js'
import { presentationHints, preparePresentation } from '../src/presentationMaterials.js'
import { safePresentation } from '../src/presentation.js'
import { rebuildMaterials, appendMaterials } from '../src/presentationImport.js'
import { currentNotices } from '../src/materialIssues.js'
import { reopenMaterials, writingScope, scopeIsCurrent } from '../src/presentationScope.js'
import { canvasData } from '../src/sessions.js'
import { contextPayload } from '../src/asrSession.js'
import { buildAsrContext, parseContextFrame } from '../server/asrContext.js'

const bitmap = n => 'data:image/png;base64,' + Buffer.from(String(n)).toString('base64')
const pg = n => ({ id: 'pg' + n, text: '测量记录，样区编号' + n, title: '边界条件', share: false })
function grant(n) {
  const sections = [pg(n), pg('手选')]
  const [a, b] = sections
  const raw = preparePresentation({
    outline: sections.map(p => p.text).join('\n\n'),
    terms: [a,b].map((s,i) => ({ name: i ? '圆柱刻度' : '平移标线' + n,
      kind: '专名', aliases: '', reading: '', selected: false, sectionId: s.id })),
    sections,
    cards: [a,b].map((s, i) => ({ id:'im' + i, title:'标尺图' + n, keywords:'', sectionId:s.id, visibility:'private', src: bitmap(n + '-' + i) })),
  })
  raw.terms[1] = manualTerm(raw.terms[1], true)
  raw.cards[1] = manualCard(raw.cards[1], 'manual')
  return applyRecommendations(raw, { terms: new Set(raw.terms), cards: new Map([[raw.cards[0],'测量记录']]) })
}
const voice = hints => buildAsrContext(parseContextFrame('context:' + JSON.stringify(contextPayload(null, hints)))).hotwords
const manual = '参考点'
const owner = (doc, id) => ({ id, title: '新讨论', desk: {presentation: doc}, writer:'deepseek',
  outline:[], records:[], manualHints: manual, hints:presentationHints(doc, manual), canvasFill:{photos:true}, artLimit:3,
  artGrant:{provider:'gemini',status:{gemini:true}} })
test('editing permission-bearing fields invalidates old selections until explicit consent', () => {
  const doc = grant(1)
  for (const term of doc.terms)
    for (const patch of [{ name:'新提示' }, { reading:'新拼音' }, { aliases:'本机别名' }, { kind:'产品' }, { sectionId:'pg2' }]) {
      const pending = editTerm(term, patch)
      assert.equal(pending.selected, false)
      assert.equal(pending.quickGranted, undefined)
      assert.equal(pending.excluded, true)
      assert.equal(presentationHints({terms:[pending]}), '')
      assert.equal(editTerm(pending, {selected:true}).selected, true)
    }
})
test('revoke never turns draft permissions on and never switches the paid provider', () => {
  const first = grant(1)
  const offer = {provider:'gemini'}
  for (const enabled of [null,{ draw:null, photos:false }, {draw:'openai',limit:2}]) {
    const { doc, access } = revokedChoice(first, enabled, offer, true)
    assert.equal(hasQuickGrant(doc), false)
    assert.equal(doc.cards[1].visibility, 'manual')
    assert.equal(presentationHints(doc), '圆柱刻度')
    assert.equal(access.photos, false)
    assert.equal(access.grant, null)
  }
  const applied = {draw:'gemini',limit:2,photos:true}
  assert.deepEqual(revokedChoice(first, applied, offer, true).access, {grant:offer,limit:2,photos:true})
  assert.ok(hasQuickGrant(first))
})
test('late replies are rejected on revoke, changing back, review, service switch and parallel canvases', () => {
  const doc = grant(3)
  const live = owner(doc,'one')
  const scope = writingScope(live,doc,1)
  assert.ok(scopeIsCurrent(scope,live,doc,1))
  for (const candidate of [undefined,owner(doc,'two'),{...live,writer:'excerpt'},{...live,needsReview:true},
    {...live,summaryReview:'待核'}, {...live,hints:''}]) assert.ok(!scopeIsCurrent(scope,candidate,doc,1))
  assert.ok(!scopeIsCurrent(scope,live,undefined,1))
  assert.ok(!scopeIsCurrent(scope,live,doc,2))
  assert.ok(!scopeIsCurrent(scope,live,{...doc},1))
})
test('diagnostics survive unrelated edits without relinking to a replaced section', () => {
  const after = grant(4)
  const notice = {text:'未找到局部图', label:'局部', link:{sectionId:after.sections[0].id}, retry:{}}
  const report = {after,notices:[notice]}
  assert.equal(currentNotices(report, {...after,terms:[]})[0],notice)
  for(const sections of [[], [pg(5)], [{...pg(4),text:'替换'}], [{...pg(4),private:true}]] ) {
    const [old] = currentNotices(report, {sections})
    assert.ok(old.text.includes('原章节已修改'))
    assert.equal(old.link,undefined)
    assert.equal(old.retry,undefined)
  }
})
for (let n = 1; n <= 10; n++) test('scope ' + n + ' · replace, crop, same-name append, undo, parallel recovery', async () => {
  const doc = grant(n)
  assert.ok(hasQuickGrant(doc))
  assert.ok(voice(presentationHints(doc, manual))['平移标线'+n])
  const modified = doc.sections.map((s,i)=>i ? s : {...s, text:'重新校正'+n})
  const replaced = rebuildMaterials(doc, modified, doc.cards, modified.map(s=>s.text).join('\n\n'))
  assert.equal(hasQuickGrant(replaced),false)
  assert.equal(replaced.cards[0].visibility,'private')
  assert.equal(replaced.cards[1].visibility,'manual')
  const part = {src:bitmap(n+'crop'),region:[0.1,0.1,0.4,0.4]}
  const cropped = {...doc, cards:keepPrivateCopy(doc.cards,0,part)}
  assert.equal(safePresentation(cropped).cards[1].src,part.src)
  assert.equal(cropped.cards.length,3)
  assert.ok(cropped.cards.slice(0,2).every(c=>c.excluded && !c.quickGranted && c.visibility==='private' && !c.cueHints))
  const {doc:more} = await appendMaterials(cropped, [{...pg(n+100),images:[]}])
  assert.equal(more.sections.length,3)
  assert.equal(more.sections.at(-1).share,false)
  assert.equal(presentationHints(more), presentationHints(doc))
  assert.equal(doc.cards.length,2)
  assert.equal(doc.cards[0].visibility,'auto')
  for (const [i,saved] of [owner(more,'a'),owner(grant(n+1),'b')].entries()) {
    let savedData = saved
    for (let j=0;j<3;++j) {
      const session = canvasData(structuredClone(savedData))
      assert.ok(session.desk.presentation)
      assert.equal(session.artGrant,undefined)
      assert.equal(session.canvasFill,undefined)
      assert.ok(!session.artLimit)
      const {desk,hints,manualHints} = reopenMaterials(session.desk,session)
      assert.equal(hasQuickGrant(desk.presentation),false)
      assert.equal(desk.presentation.cards.at(-1).visibility,'manual')
      assert.equal(desk.presentation.cards[0].visibility,'private')
      assert.deepEqual(voice(hints),{参考点:5,圆柱刻度:5})
      assert.equal(desk.presentation.sections[0].id,pg(n+i).id)
      savedData = {...session,desk,hints,manualHints}
    }
  }
  assert.equal(reopenMaterials({presentation:doc,presentationOff:true},owner(doc,'off')).hints,manual)
  assert.equal(reopenMaterials({presentation:doc},{}).desk.presentation,doc)
})
