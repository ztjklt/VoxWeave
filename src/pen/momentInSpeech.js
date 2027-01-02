import { closeUpWords } from './closeUpVerbs.js'
import { cooperationCue } from './cooperate.js'
import { socialTopic } from './gestureSpeech.js'
import { gestureObject, liveGestureForms } from './liveGesture.js'

// Pair scenes depict two active participants. A handoff or a comb
// requires a human recipient as well as the actor. The other scenes
// depict one action and should not imply participation by a group.
const lock = '(?:[一这那]把)?(?:挂锁|铜锁|铁锁)'
const key = '(?:拿|用|拿着)(?:[这那一]把)?钥匙'
const egg = '(?:[一这那]?[颗枚个])?鸡蛋'
const person = '([\\p{Script=Han}]{1,7}?)'
const groups = [
  ...liveGestureForms,
  ['armMatch','pair',/(?:[掰扳](?:了|起了?)?手腕|比(?:试|了比)?腕力)/u],
  ['boatInStep','pair',/划(?:着|了|起了?)?(?:小?船|船?桨)/u],
  ['quietComb','recipient','[给帮替]'+person+'梳(?:了梳|了|好)?(?:头发?|辫子)'],
  ['busDash','single',/追(?:赶|着|了)?(?:公交车?|公共汽车|巴士)(?:跑)?/u],
  ['kittenSupper','single',/(?:喂了?(?:家里的)?小?猫咪?|给(?:家里的)?小?猫咪?喂了?(?:食|猫粮|吃的))/u],
  ['showerPup','single',/[帮给](?:家里的)?(?:小狗|狗狗?)[洗冲](?:了个?|个)?澡/u],
  ['posterCorners','single',
    /(?:往墙上|在墙上)?(?:张贴|贴)了?(?:[一这那]张)?(?:宣传画|宣传海报|海报)/u,
    /把(?:[一这那]张)?(?:宣传画|宣传海报|海报)贴(?:了?起来|[在到]了?墙上)/u],
  ['eggCrack','single','(?:[磕敲]开了?|磕了?)'+egg,'往碗里[磕打]了?'+egg,
    '把'+egg+'(?:[磕敲]开|[打磕]进了?碗里)'],
  ['keyTurn','single','(?:'+key+')?(?:[打拧]开|开)了?'+lock,
    '(?:'+key+')?把'+lock+'[打拧]开',key+'开了?锁'],
  ['kiteRun','single',/(?:放(?:飞|起)?了?(?:[一这那]只)?风筝|把风筝放(?:了?起来|飞)|牵着风筝跑)/u],
]
const roles = new Map(groups.map(([id,role])=>[id,role]))
export const isSharedMoment = (id,word) => roles.has(id) && !socialTopic(id,word)
const patterns = groups.map(([id,,...forms])=>[id, forms.map(form=>
  new RegExp((form.source || form)+'(?=(?:了|啦|呀|啊)?[。！.!]?$)','u'))])

// A current, route or hydraulic project may contain the same water
// terms. A scene with more information must keep its presentation.
const riverTopic = /水流|流水|水位|流量|流向|流速|涨潮|潮汐|涨水|退水|河道|治理|水利|防洪|水质|排污|汛|水库|工程|行程|旅程|航线|航程|路线|里程|行进|起点|终点|目的地|第.+站|考察|勘测|调研|测量/u
const waterFields = new Set(['id','owner','kind','action','accent','label','items','picture','word','artSide','phrase','source','layout'])
export function simpleWaterScene(shot,text) {
  return typeof text==='string' && shot.id && shot.kind==='spread' && shot.action==='introduce' && shot.owner===shot.id &&
    (!shot.layout || shot.layout==='map') && (!shot.artSide || ['left','right'].includes(shot.artSide)) &&
    typeof shot.word==='string' && !!shot.word && shot.label===shot.word && shot.accent===shot.word && text.includes(shot.word) &&
    shot.source===text && shot.phrase===text && !riverTopic.test(text) &&
    Array.isArray(shot.items) && !shot.items.length && Object.keys(shot).every(k=>waterFields.has(k))
}

// The print director can introduce the bare word 海报 or 卡片 before
// there is a design to inspect. Only the untouched introduction may
// yield to a literal action. A source, edit, attachment or extra field
// keeps the original print, including fields added by future versions.
const printKeys = new Set(['id','owner','kind','action','source','phrase','label','accent','layout',
  'unit','main','items','flip','separated','inspectIndex','changed','relabelled','priorSeparated'])
export function barePrintAction(item,shot) {
  const id = shot?.label==='海报' ? 'posterCorners' : shot?.label==='卡片' ? 'paperStamp' : undefined
  if (id && shot.kind==='print' && shot.id===item.id && shot.owner===item.id &&
    shot.source===item.text && shot.phrase===item.text && shot.action==='introduce' &&
    shot.accent===shot.label && item.text?.includes(shot.label) && (!shot.layout || shot.layout==='map') &&
    item.role==='claim' && (!item.detail || item.detail===item.text || item.detail===item.text+'。') &&
    Object.keys(shot).every(k=>printKeys.has(k)) &&
    shot.unit==='' && shot.main==='' && shot.flip===0 && shot.separated===false &&
    shot.priorSeparated===false && shot.inspectIndex===null &&
    [shot.items,shot.changed,shot.relabelled].every(list=>Array.isArray(list) && !list.length)) return id
}

export const waterGesture = id => id === 'boatInStep' || id === 'stoneSkips'

export function momentBlocked(node,id) {
  if (node.attachment || node.asset || node.artwork || node.ref || node.source || node.sourceId ||
      node.manualCover || node.artSource || node.sourceRecord || node.caption || node.visualLabel ||
      node.replyTo || node.tag) return true
  const shot = node.performance
  if (!shot) return false
  if (shot.owner!==node.id || shot.id!==node.id || shot.locked || shot.paperProof ||
      shot.paperSober || shot.paperQuiet || shot.paperBlank) return true
  if (shot.kind==='print') return !id || barePrintAction(node,shot)!==id
  if (shot.picture==='river') return !waterGesture(id) || !simpleWaterScene(shot,node.text)
  const phrase=node.text ?? node.label
  return shot.kind!=='spread' || shot.action!=='introduce' || shot.source!==phrase ||
    shot.phrase!==phrase || shot.items?.length ||
    shot.manual || shot.live || shot.cover || shot.image || shot.artSlot || shot.generated
}

// No alias is substituted for what the speaker said. The foreground,
// the saved cue and the projected phrase must agree on one literal span.
export function sharedMoment(text) {
  if (typeof text!=='string' || text.length>48 ||
    (!gestureObject.test(text) && !closeUpWords.test(text) && !cooperationCue.test(text) && !/手腕|腕力|划|杯|梳|追|猫|狗|海报|宣传画|鸡蛋|锁|风筝/u.test(text))) return
  for (const [id,forms] of patterns) {
    if (id==='boatInStep' && riverTopic.test(text)) continue
    // A shorter ending can omit a container or a person. Prefer the
    // full matched span of the same action, then check all of it once.
    let span
    for (const form of forms) {
      const found = form.exec(text)
      if (found && (!span || found[0].length>span[0].length)) span = found
    }
    if (span) return {id,word:span[0],to:span[1]}
  }
}

const pair = /俩|两(?:个?人|[个位名])/u
const crowd = /群|们|大家|大伙|[几三四五六七八九十][个位名人]/u
export const countedCast = id => roles.get(id)==='trio' || roles.get(id)==='quartet'
// Add only two completely parsed groups. An unnumbered plural, a
// possessive pronoun or an estimate must not fill the remaining seats.
function attendance(name) {
  if (!name) return 0
  const people=name.replace(/^[我你他她咱]们?的/u,'')
  if (/群|几|好[两三四]|[五六七八九十][个位名人]/u.test(people)) return NaN
  if (pair.test(people)) return 2
  if (/仨|三[个位名人]/u.test(people)) return 3
  if (/四[个位名人]/u.test(people)) return 4
  return /们|大家|大伙/u.test(people) ? NaN : 1
}
export function momentCast(id,actor,partner,joint) {
  if (!actor) return false
  // 一起 on its own is not a second person. Reject an indeterminate
  // crowd too, even when the two-player verb is otherwise clear.
  const cast=roles.get(id)
  if (cast==='pair') return !!partner || pair.test(actor)
  if (countedCast(id)) return attendance(actor)+attendance(partner)===(cast==='trio' ? 3 : 4)
  const person = actor.replace(/^[我你他她]们家/u,'')
  return !joint && !pair.test(person) && !crowd.test(person)
}

export const household = lead => /^[我你他她]们家的?(?:小朋友|孩子|小孩|儿子|女儿)/u.exec(lead)?.[0]
const shore = /^(?:在|沿着?)(?:湖|河|江|水|海)(?:里|边|上|面上|中)/u
const foot = /^(?:一路小跑|一路|赶紧|跑着|跑去|跑起来|飞奔着|边跑边)/u
export function momentFrame(id,lead,actor) {
  if (actor && roles.has(id)) {
    if (id==='tentPitch' || id==='longRopeLeap') {
      const outdoors = /^在(?:公园|草坪|河边|山脚|操场|草地|营地|露营地|空地)(?:里|上|旁边)?/u.exec(lead)
      if (outdoors) return outdoors
    }
    const here = /^在(?:一旁|旁边的空地|旁边|身旁|身边|床边|桌边|门边|场边|边上|身后|跟前)/u.exec(lead)
    if (here) return here
  }
  if (id==='boatInStep') return shore.exec(lead)
  if (id==='busDash' && actor) return foot.exec(lead)
}
