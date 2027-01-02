import { elapsedResult } from '../elapsedFrame.js'
import { backgroundUse, resultSetting } from '../illustrationLexicon.js'
import { countedProp, exchangeScene, sceneExchange } from './handPhrase.js'
import { visibleHandAction } from './inHands.js'
import handSignals from './library/handSignals.js'
import labNotes from './library/labNotes.js'
import workingHands from './library/workingHands.js'
import passing from './library/passing.js'
import inMotion from './library/inMotion.js'
import { spokenTool } from './spokenCue.js'
import { requestedTransfer, transferSubject } from './transferSubject.js'
import { predicateLookup } from './spokenPredicate.js'
import { countedAction } from './performedDetail.js'
import { landing, landingCue } from './gestureArrival.js'
import faceToFace from './library/faceToFace.js'
import littleBreak from './library/littleBreak.js'
import littleOops from './library/littleOops.js'
import kinship from './library/kinship.js'
import workflows from './library/workflows.js'
import onTheMove from './library/onTheMove.js'
import crossroads from './library/crossroads.js'
import performing from './library/performing.js'
import digitalTools from './library/digitalTools.js'
import handsAtWork from './library/handsAtWork.js'
import pastimes from './library/pastimes.js'
import cityLife from './library/cityLife.js'
import inPractice from './library/inPractice.js'
import seasons from './library/seasons.js'
import spring from './library/spring.js'
import sideBySide from './library/sideBySide.js'
import handsTogether from './library/handsTogether.js'
import offHours from './library/offHours.js'
import smallChores from './library/smallChores.js'
import gesturePairs from './library/gesturePairs.js'
import openScenes from './library/openScenes.js'
import dailyMotion from './library/dailyMotion.js'
import sharedMoments from './library/sharedMoments.js'
import liveGestures from './library/liveGestures.js'
import cooperation from './library/cooperation.js'
import handCloseUps from './library/handCloseUps.js'
import roomsAndPlaces from './library/roomsAndPlaces.js'
import schoolExperiments from './library/schoolExperiments.js'
import thinkingScenes from './library/thinkingScenes.js'
import turningPoints from './library/turningPoints.js'
import { isLiveGesture } from './liveGesture.js'
import { simpleWaterScene, momentBlocked, waterGesture } from './momentInSpeech.js'
import { confirmedAction, spokenInteraction, unassertedGesture, afterPhysicalSetup, handoffCue, isEverydayAction, isMotionAction, closeUpCue, onePerson } from './actionScope.js'
import soloAction from './library/soloAction.js'
import utensils from './library/utensils.js'
import motionLife from './library/motionLife.js'
import withTeam from './library/withTeam.js'
import spark from './library/spark.js'
import doodles from './library/doodles.js'
import sceneVariants from './library/sceneVariants.js'
import sceneObjects from './library/sceneObjects.js'
import sceneKnowledge from './library/sceneKnowledge.js'
import sceneLiving from './library/sceneLiving.js'
import { optionalReading, sceneReading, unoccupiedScene } from './sceneReading.js'
import { contradictsPage, pageAction } from './sceneAction.js'
import { roomActivity, roomWord } from './placeUse.js'
import { sceneObject } from './sceneObject.js'
import { sceneInk } from './sceneInk.js'
import { retainedPicture } from '../motion/album.js'
import trade from './library/trade.js'
import garden from './library/garden.js'
import workshop from './library/workshop.js'
import atHome from './library/atHome.js'
import { artWithheld, blankDrawing, personalAside, sourceOnly, numericPoint, seriousPoint } from './intent.js'
import { createPenCatalog, literalWordOffset } from './catalog.js'
import quips from './library/quips.js'
import officeWit from './library/officeWit.js'
import dailyWit from './library/dailyWit.js'
import conversationWit from './library/conversationWit.js'
import studio from './library/studio.js'
import street from './library/street.js'
import well from './library/well.js'
import craft from './library/craft.js'
import happen from './library/happen.js'
import ideas from './library/ideas.js'
import layers from './library/layers.js'
import everyday from './library/everyday.js'
import ordinary from './library/ordinary.js'
import carriers from './library/carriers.js'
import personalObjects from './library/personalObjects.js'
import thoughtTools from './library/thoughtTools.js'
import naturalEvents from './library/naturalEvents.js'
import computingScenes from './library/computingScenes.js'
import deskStillLife from './library/deskStillLife.js'
import { reasoningContext, reasoningPhrase } from './reasoning.js'
import social from './library/social.js'
import study from './library/study.js'
import metaphor from './library/metaphor.js'
import feelings from './library/feelings.js'
import riffs from './library/riffs.js'
import { dependentTitle, generalSubject } from '../motion/stockSubject.js'
import { sharedTerm } from '../speechRelations.js'
import { answerLine, conflicts, countedForeground, countedObject, objectSlot, presentedObject, settingOnly, wholeObject } from './naturalSubject.js'
import { staticIllustrationLabel } from '../fieldIllustrations.js'
import { unavailable, outsideTitles } from '../motion/utterance.js'

// An artist's title is for browsing only. It is never sent to recognition
// or the live outline, and never substitutes for the speaker's wording.
const handPoses = [...passing,...inMotion,...handSignals,...labNotes,...workingHands]
const actions = [...sideBySide,...soloAction,...handsTogether,...offHours,...smallChores,...gesturePairs,...openScenes,...dailyMotion,...sharedMoments,...liveGestures,...turningPoints,...cooperation,...handCloseUps]
const vignettes = [...spring,...motionLife,...actions]
const wholeAction = new Set(actions.map(([id])=>id))
const teaching = new Set(faceToFace.map(([id]) => id))
const lightScenes = new Set([...vignettes,...faceToFace].map(([id]) => id))
const [baton, cursor] = spark
const playfulScenes = [cursor, ...doodles, ...littleOops, ...littleBreak, ...officeWit, ...dailyWit, ...conversationWit]
const variants = [...sceneVariants,...sceneObjects,...sceneKnowledge,...sceneLiving]
export const collections = [
  ['器物与日常',[...everyday,...ordinary,...carriers,...personalObjects,...deskStillLife]],
  ['工作与科技',[...social,...computingScenes]], ['学习与自然',[...study,...naturalEvents,...schoolExperiments]],
  ['故事与场景',layers], ['数字创作',studio], ['城市与出行',street], ['文化与手艺',craft],
  ['商业与服务',trade], ['四季与生灵',garden], ['生活与爱好',atHome], ['工业与能源',workshop],
  ['健康与饮食',well], ['抽象概念',metaphor], ['思考与选择',[...ideas,...thoughtTools,...thinkingScenes]],
  ['空间与场所',roomsAndPlaces],
  ['工作与生活场景',variants],
  ['神情与动作',feelings], ['会心一笑',[...riffs,...happen,...quips,...playfulScenes]],
  ['日常一幕',vignettes], ['家中小物',utensils], ['协作现场',[baton, ...withTeam]],
  ['城市生活',cityLife], ['读写与思考',inPractice], ['四季小景',seasons],
  ['数码工具',digitalTools], ['动手做事',handsAtWork], ['运动与户外',pastimes],
  ['人物与动作',onTheMove],
  ['沟通与选择',crossroads],
  ['舞台与表演',performing],
  ['设计与经营',workflows],
  ['家人和邻里',kinship],
  ['讲解与问答',faceToFace],
  ['交接与取放',handPoses],
]
const byId = new Map(collections.flatMap(([,pack]) => pack.map(row => [row[0],row])))
export const inkSubject = id => byId.get(id)
const playful = new Set([...feelings,...riffs,...happen,...quips,...playfulScenes].map(([id])=>id))
export const playfulInk = id => playful.has(id)
const livedAsides = new Set([...officeWit, ...dailyWit, ...conversationWit].map(([id])=>id))
const speechHumor = new Set(conversationWit.map(([id])=>id))
export const livedAside = id => livedAsides.has(id)
const reasoning = new Set([...thoughtTools,...thinkingScenes].map(([id])=>id))
const abstract = new Set([...metaphor,...ideas,...thoughtTools,...thinkingScenes].map(([id])=>id))
// Index library words only. Recheck the current public phrase on every pass.
const prefixes = new Map()
let order = 0
// A shelf description never implies the presence of a second person.
// Detailed actions enter only through a complete literal verb phrase.
export const penCatalog = createPenCatalog(collections, new Set([...variants,...gesturePairs,...openScenes,...handPoses,...sharedMoments,...liveGestures,...turningPoints,...cooperation,...handCloseUps].map(([id])=>id)))
const spokenPredicate = predicateLookup(penCatalog, [
  ...offHours,...smallChores,...handsTogether,
  ...handsAtWork.filter(([id])=>['steamPress','sinkRepair','wrapGift','cobblerBench'].includes(id)),
  ...withTeam.filter(([id])=>id==='liftReceiver'),
])
for (const id of byId.keys()) {
  for (const word of penCatalog.spokenFor(id)) {
    if (word.length < 2) continue
    const head = word.slice(0,2)
    if (!prefixes.has(head)) prefixes.set(head,[])
    prefixes.get(head).push({word,id,order:order++})
  }
}
const named = word => typeof word === 'string' ? prefixes.get(word.slice(0,2)) || [] : []
const inkWord = word => named(word).some(cue => cue.word === word)
export const inkSetting = (word, tail) => resultSetting(word, tail, inkWord)

function candidates(label) {
  const groups = new Set()
  for (let i=1;i<label.length;i++) {
    const group = prefixes.get(label.slice(i-1,i+1))
    if (group) groups.add(group)
  }
  // A score tie belongs to the first library entry, even late in the phrase.
  if (!groups.size) return []
  if (groups.size === 1) return groups.values().next().value
  return [...groups].flat().sort((a,b) => a.order-b.order)
}
const reserved = /\d\s*(?:元|美元|块钱?|%|％|公里|万元|秒|人|小时|个|分钟)|金额|账单|折扣|汇率|单价|报表|收入|费用|[￥¥$]|多少|才不是|如果|因为.+所以|首先.+其次|原[本来].+结果|虽然.+但|一方面.+另一方面|(?:第一步|先).+[，,](?:再|然后|第二步)|不是.+而是|同意还是|撤回|取消|不要|尚未|拒绝|不打算|故障|别放|不应|不想|本来.+没想到|假如|反例|打比方|这个词|指的是|引号|就像|好像/u
const collision = {
  whale:/鲸[鱼类]?(?:的)?(?:标本|化石|骨[架骼]|遗骸|玩偶|模型|雕像)/u,
  home:/回家(?:长|人|属|庭|乡|政|居|电|具|族|产)/u,
  atom:/原子(?:化|操作|性|接口|服务|提交|变量|指令|事务|函数|组件|读写)/u,
  bicycleWheel:/单车道|单车次|自行车库/u,
  progress:/进度条|进度控件/u,
  guitar:/空气吉他|徒手弹吉他|假装弹吉他|无实物弹奏/u,
  ocean:/波浪花|浪花纹|石沉大海|大海捞针/u,
  tiger:/老虎钳|纸老虎|虎口拔牙/u,
  fox:/狐狸尾巴/u, rabbit:/守株待兔|兔子洞/u, panda:/熊猫眼|熊猫血/u,
  bee:/蜂窝网络|小蜜蜂麦克风/u, mushroom:/蘑菇云/u, clock:/生物钟|时钟周期|时间复杂度/u,
  bike:/单车道|单车次|自行车库/u,
  seed:/种子(?:排名|排序|选手|队|轮|用户|基金|下载)|随机种子/u,
  focus:/(?:输入|鼠标|光标|窗口|切换|失去|获取|获得|按钮|控件|界面).{0,10}焦点|焦点事件/u,
  headphones:/耳机(?:线|插孔|盒|套|口|架|仓)/u,
  mouse:/鼠标垫|鼠标手|鼠标指针|鼠标悬停|鼠标事件|鼠标光标|鼠标键/u,
  pileup:/追尾|相撞|现场|警局|伤者/u,
  heartBounce:/心跳加速|心脏|测量|心率|运动|紧张|惊吓/u,
  ghost:/害怕|受到惊吓|昏迷|抢救|虚弱/u,
  crashHot:/冒烟|着火|电脑烧了|火警|断电/u,
  nope:/我拒绝|不同意|不可以|不行|协议|法律|性骚扰|当事人/u,
  typingFire:/真的起火|明火|烧着了|电路|防火|爆燃/u,
  buffering:/进度条|下载|网络|网速|连接|网页|刷新|文件|浏览器/u,
  engine:/调度|推荐|业务|规则|流程|渲染|匹配|数据库|排版|决策|自动化|脚本|分析|开发|软件|代码|搜索|游戏|视觉|物理引擎|推理|浏览器|推荐|翻译|图形|渲染|数据库|脚本|语音|计算引擎|引擎盖/u,
  cloud:/云层|乌云|白云/u, planet:/行星齿轮/u, orbit:/轨道交通|铁轨|地铁|铁路/u,
  cat:/猫眼|猫腻|熊猫|猫头鹰|招财猫|猫科/u,
  phone:/二手机(?:床|械|器)|手机号|手机号码|手机壳|手机卡/u, book:/书法|证书|书签|书记|读书会|说明书/u,
  lightbulb:/当电灯泡/u, chip:/薯片|芯片卡/u, magnet:/磁铁矿/u, battery:/电池厂/u,
  market:/市场营销|资本市场|证券市场|市场份额/u,
  server:/服务器地址|服务器密码/u, key:/关键|关键词|关键词组|加密密钥|密钥/u,
  time:/一时间|时间复杂度/u, growth:/增长率|正增长|负增长/u, cloudSync:/天气/u,
}

// A single cue can pass through the live plate and the compact map.
// Test the complete phrase at both boundaries, including compound nouns.
export function literalSubject(id, text, word, at=text.indexOf(word)) {
  if (!word || collision[id]?.test(text) || !penCatalog.permits(id,text,word,at)) return false
  // A literal animal may be denied in its own clause. Other clauses
  // retain the normal publication, correction and permission checks.
  if (habitat.has(id) && uncertainVisitor.test(text)) {
    const left = text.slice(0, at).split(/[，,。；;！!]/u).at(-1)
    const right = text.slice(at).split(/[，,。；;！!]/u, 1)[0]
    if (uncertainVisitor.test(left + right)) return false
  }
  // In a counted call, 通 measures 电话. Do not revive a rejected
  // action via the shorter verb 通电话 on the same line.
  if (id==='liftReceiver' && word==='通电话' && /[这那一两三四五六七八九几了过]/u.test(text[at-1])) return false
  const end = at + word.length
  return !/^(?:的)?(?:化石|标本|遗骸|骨[架骼]|玩[偶具]|仿制品|周边商品|雕塑|模型图|缩微模型|说明书|厂商|生产商|供应商|博物馆|专卖店|配件|表情包)/u.test(text.slice(end))
}

// Check the exact occurrence picked in the visible label, even if the
// surrounding text has a book title or a longer noun containing it.
// Context may veto that occurrence, never supply a new one.
function inContext(id,label,detail,word,at) {
  if (at < 0 || !label.startsWith(word,at)) return false
  // A presenter can introduce an *activity*, but "let me demonstrate
  // the camera" is about the camera. Don't fill the slot with an
  // unrelated prop merely because the verb or the speaker is familiar.
  if (teaching.has(id) && !isLiveGesture(id,word) && !activitySubject(label, detail, word, at)) return false
  if (!detail || detail === label) return literalSubject(id,label,word,at)
  if (typeof detail !== 'string') return false
  // The detail can veto a reading, but cannot supply a missing actor.
  if (isMotionAction(id,word) && !literalSubject(id,label,word,at)) return false
  const key = label.replace(/[。！!.]+$/u,'')
  const base = detail.indexOf(key)
  if (base < 0 || base !== detail.lastIndexOf(key)) return false
  // A complete catalog phrase can stand alone. Trimming its actor from
  // a longer claim must not turn the remainder into a standalone phrase.
  if (base>0 && exchangeScene(id) && (!at || !literalSubject(id,label,word,at))) return false
  return literalSubject(id,outsideTitles(detail),word,base+at)
}

const stageLead = /^(?:(?:我|你|他|她|咱)们?|同学们|大家|下面|首先|其次|接下来|下一项|下一个环节|今天|现在|刚才|刚刚|最后|然后|这里|本次|这次|现场|开始|结束|我们来|换成|直接|一起|来|看看|请|做|做个|做一?次|进行|安排|进入|轮到|准备|还有|留点时间|是|有|本环节|继续|先|再|可以|了|一个|一场|一段|的|[，, ]){0,10}$/u
function activitySubject(label, detail, word, at) {
  const tail = label.slice(at + word.length)
  if (!/^(?:环节|阶段|时间|正式开始|开始了?|结束了?|一下|了|吧|啦|啊|哦|呢|的时间)?[。！!.]*$/u.test(tail) ||
      !stageLead.test(label.slice(0,at))) return false
  if (!detail || detail === label) return true
  const source = label.replace(/[。！!.]+$/u,'')
  const begin = detail.indexOf(source)
  return begin >= 0 && stageLead.test(detail.slice(0,begin)) &&
    /^[。！!.]*$/u.test(detail.slice(begin + source.length))
}
export function literalTopic(id,text,word,detail) {
  const exposed = outsideTitles(text)
  return !collision[id]?.test(exposed) && inContext(penCatalog.topicReading(id,word),text,detail,word,exposed.indexOf(word))
}

const instrumentLead = /(?:使用|借助|用|拿起|拿|握着|转动|通过|抱着|骑上|打开|坐上|操作|安装|指着|展示|插入|接入|连接到|观察|看见|打|弹奏|弹|在放)(?:一[个把台部只套张辆支架座盏])?$/u
const placeWord = /(?:室|学校|校园|场所|教室|工作室|公司|办公室|家中|店里|户外|房间|车间|车站|场馆|中心|课堂|图书馆|动物园|公园|体育馆|河边|江边|河岸|街上|路上)[里内中旁外]?$/u
// A setting or purpose can be more verbose than the thing being shown.
// Compare only a short predicate between the two public nouns.
const spatial = /[站坐趴卧停摆放挂落蹲悬躺栖藏搁留丢忘]在[^，。！？；,!?]{0,5}$/u
const purpose = /(?:适合|取决于|靠的是|依赖于)[^，。！？；,!?]{0,5}$/u
const placed = /(?:里|内|外|上|下|旁边|附近|前面|后面)(?:还|只|又|就)?(?:有|摆|放|挂|停|立)(?:着|了)?(?:[这那一两][台架件把张副双条部辆套座支只盏本块个])?(?:[新旧大小长短高低]|\p{Script=Han}{1,3}的)?$/u
// An ordering instruction can mention an abstract layer or connection.
// Let the existing diagram carry the direction. Literal objects still qualify.
const axis = /(?:从|由|自)[上下左右前后内外远近里](?:向|到|往|至|及|而)[上下左右前后内外远近里]/u
const setting = /^(?:(?:结束|完成)[以之]?后|(?:旁边|边上|上面|下面|附近|前面|后面)[摆放挂立站停])[^，。！？；,!?]{0,8}$/u

// A direct object may already be in the catalog but lose to a longer
// setting or an earlier participant. Require one complete public clause,
// one bounded lead-in and a registered object at its very end. This is
// only a tie-break between eligible pictures, never an extra source.
const handing = /(?:手[中里上]|怀里)?(?:拿[着出起来]|[捧举抱][着起]|取出|带来|递(?:[来出]|(?=给))|收到|分发|发放|发(?=了|给)|看[见到]?)了?(?:给(?:[我你他她]们?|大家|同学们?|学生们?))?(?:[一这那][本张只台架把支套件个份块双幅副])?$/u
const actor = /(?:[我你他她]们?|大家|(?:同学|学生|主持人|班主任|[教老讲]师)们?)$/u
const venue = /^(?:[我你他她]们?|大家)?(?:在|去了?|到了?|来到|走进)\p{Script=Han}{1,6}[馆园林室厅场校店站厂院](?:里|内|中)?$/u
const timing = /^\p{Script=Han}{1,6}(?:[前后时]|期间)$/u
const ambiguousLead = /[不未没勿请想谁哪几的和与或比却但说问零〇一两二三四五六七八九十百千万亿]|怎么|为何|是否|能否|什么|准备|打算|计划|提议|提到|报告|假设|需要|可能|授权|许可|撤销/u
// An action can name a prop, its owner and a recipient. Only give the
// registered object priority in two complete, literal constructions.
// Some equipment drawings also have abstract aliases. Accept those IDs
// only through the equipment noun, not an activity like 摄影 or 打字.
const portable = new Set(['phone','keyboard','laptop','battery','cable','camera','mouse','guitar','violin',
  'key','compass','microscope','testTube','map','telescopeSearch','notebook','book','lightbulb','magnet',
  'globe','draftingSet','pencilPouch','pencilCurl','flashRing','clock','lute','football','basketball','printer',
  ...[...digitalTools,...utensils,...pastimes].map(([id])=>id)])
const props = new Set(['backpack','microphone','headphones','speaker','paintBox','wateringCan','keychain'])
const person = /(?:[我你他她]们?|大家|(?:同学|同事|朋友|学生|老师|讲师|教师|主持人|志愿者|摄影师)们?|班主任|爸爸|妈妈|爷爷|奶奶)/u
const holder = new RegExp('(?:(?:自己|'+person.source+')(?:手[里中])?|手[里中])的$','u')
const recipient = new RegExp('(?:递|交|还|传)给'+person.source+'[。！.]?$','u')
const fromHand = new RegExp('从'+person.source+'手[里中]接过了?$','u')
const carry = /(?:手[里中上])?(?:拿[出起着]|接[过住]|[背举][起着]|戴上|[抱握捧][住着]|打开)了?$/u
const speaker = new RegExp('^(?!你)'+person.source+'$','u')
// In a completed repair the equipment being held is the subject. A
// battery on its own, or the battery belonging to it, is still a prop.
const powered = new Set(['camera','phone','keyboard','mouse','microphone','headphones','clock','speaker','laptop','fieldRecorder'])
const serviced = /^(?:刚刚?|才|已经|又)?(?:更?换了|换上了|换过)(?:[一那这][块节枚])?(?:新(?:的)?)?(?:电池|电芯)[。！.]?$/u
const inHand = /^(\p{Script=Han}{1,7})手[里中]的(?:[这那一][台个只支部])?$/u
function heldObject(id,label,at,end) {
  if (powered.has(id) && serviced.test(label.slice(end)) &&
      label.slice(at,end).endsWith(byId.get(id)[2].split(' ')[0].slice(-2))) {
    const hand = inHand.exec(label.slice(0,at))
    if (hand && onePerson(hand[1])) return {backdropEnd:at,partAt:end}
  }
  if (!props.has(id)) {
    if (!portable.has(id)) return
    const head = byId.get(id)[2].split(' ')[0]
    if (!label.slice(at,end).endsWith(head.slice(-2))) return
  }
  const to = recipient.exec(label.slice(end))?.index===0
  if (!to && !/^[。！.]?$/u.test(label.slice(end))) return
  const left = label.slice(0,at).replace(/[一这那][台把架只支副部个本]$/u,'')
  const owner = holder.exec(left)
  const before = owner ? left.slice(0,owner.index) : left
  const verb = to ? /把$/u.exec(before) : fromHand.exec(before) ||
    (owner && (carry.exec(before) || recipient.exec(before)))
  if (!verb) return
  const actor = left.slice(0,verb.index).replace(/^(?:今天|昨天|刚才|早上|上午|下午|晚上|周末)/u,'')
  if (!speaker.test(actor)) return
  return {backdropEnd:at,...(to && {recipientAt:end+2})}
}
function subjectBoundary(node, label, at, end, id) {
  const different = node.detail && node.detail!==label
  if (node.penKey || node.replyTo || node.tag || node.visualLabel || node.artwork ||
      node.role !== 'claim' || node.paperQuiet || node.paperProof || node.paperSober ||
      node.manual || node.live || node.sceneLabel || node.label !== label ||
      (node.text && node.text !== label) || (different && node.detail!==label+'。') ||
      !/^\p{Script=Han}{4,31}[。！.]?$/u.test(label)) return
  const shot = node.performance
  if (shot && (artWithheld(shot) || shot.kind !== 'spread' || shot.action !== 'introduce' || shot.id !== node.id ||
      shot.owner !== node.id || shot.source !== label || shot.phrase !== label || shot.manual ||
      shot.live || shot.cover || shot.items?.length || shot.feeling || shot.paperQuiet ||
      shot.image || shot.artSlot || shot.paperBlank || shot.paperProof || shot.paperSober)) return
  // The outline can trim a final full stop from the device clause.
  // No other transfer, punctuation or source mismatch gets this exception.
  if (different) {
    const repair = heldObject(id,label,at,end)
    return repair?.partAt && !seriousPoint(label) ? repair : undefined
  }
  // These complete activities still need to pass inContext. If approved,
  // their earlier venue or participant is the backdrop, even for a short verb.
  if (isEverydayAction(id)) return {backdropEnd:at}
  const held = heldObject(id,label,at,end)
  if (held) return seriousPoint(label) ? undefined : held
  if (end < label.length - 1 || !/^[。！.]?$/u.test(label.slice(end))) return
  const verb = handing.exec(label.slice(0,at))
  if (!verb || ambiguousLead.test(label.slice(0,verb.index)) || seriousPoint(label)) return
  const lead = label.slice(0,verb.index)
    .replace(/^(?:今天|昨天|刚才|早上|上午|下午|晚上|周末)/u,'')
    .replace(/(?:给|向|为)(?:[我你他她]们?|大家|同学们?|学生们?)$/u,'')
  const frame = lead.replace(actor,'')
  if (lead && (!frame || timing.test(frame) || venue.test(frame))) return {backdropEnd:verb.index}
}
function incidental(focus,start,length) {
  return (focus.backdropEnd && start+length<=focus.backdropEnd) ||
    (focus.partAt && start>=focus.partAt) ||
    (focus.recipientAt && start>=focus.recipientAt)
}

const concrete = id => !abstract.has(id) && !playful.has(id) && !teaching.has(id) &&
  !wholeAction.has(id) && !lightScenes.has(id)

// Limit the normal cue pass to a complete object. Two objects or an
// unknown counted item in a known setting can only veto a drawing.
export function presentedWord(point) {
  const line = presentedObject(point)
  if (!line || conflicts(point) || blankDrawing(point) || seriousPoint(point.detail) ||
      numericPoint(point.detail) || !staticIllustrationLabel(point.text, point.detail)) return
  if (line.conflict) return false
  const {site, object} = line
  if (site && !named(site).some(({id,word}) => word === site && concrete(id) &&
      (placeWord.test(site) || venue.test('在' + site) || atHome.some(row => row[0] === id)) &&
      inContext(id,point.text,point.detail,site,point.text.indexOf(site)))) return
  const entries = candidates(object).filter(({word}) => object.includes(word))
  // A generic article or possessive alone cannot turn an activity
  // alias into equipment. Require the existing prop's published head.
  const counted = countedObject(object)
  const hits = entries.filter(({id,word}) => concrete(id) && wholeObject(object,word) &&
    (counted && !/[个件]$/u.test(object.slice(0,-word.length)) ||
      (portable.has(id) || props.has(id)) && byId.get(id)[2].split(' ')[0] === word) &&
    point.text.indexOf(word) === point.text.lastIndexOf(word) &&
    inContext(id,point.text,point.detail,word,point.text.indexOf(word)))
  if (hits.length === 1) return hits[0].word
  if (hits.length || (site && !entries.length && counted)) return false
  // A conjunction can introduce a predicate rather than a second noun.
  const parts = object.split(/以及|还有|[和与或跟、的]/u)
  const known = part => entries.some(({id,word}) => concrete(id) && wholeObject(part,word))
  const unknown = part => !entries.some(hit => part.includes(hit.word))
  if (parts.length > 1 && parts.every(part => known(part) || countedObject(part) && unknown(part))) return false
  // A known modifier alone is not evidence for the unregistered head.
  if (parts.length === 2 && countedObject(parts[0]) && known(parts[0]) &&
      /^\p{Script=Han}{2,6}$/u.test(parts[1]) && unknown(parts[1])) return false
}

// A location may be the only drawable word. Even a partial or
// competing catalogue match is a reason to leave the drawing alone.
export function unpicturedForeground(point, shot) {
  if (shot.layout !== 'map' || shot.variant || !optionalReading(shot, point.text)) return
  const word = countedForeground(point, shot.word)
  if (!word || dependentTitle(word) || generalSubject(word) || ambiguousLead.test(word) ||
      sharedTerm(word, point.text, word.length) !== word ||
      candidates(word).some(hit => word.includes(hit.word))) return
  const text = point.text, at = text.indexOf(word), place = text.indexOf(shot.word)
  const right = text.slice(place + shot.word.length)
  const span = at < place ? text.slice(at + word.length, place) : text.slice(place + shot.word.length, at)
  // Test the place noun against the existing venue grammar. A mere
  // "in" or "on" can also describe a story or an image on a screen.
  const site = placeWord.test(shot.word) || venue.test('在' + shot.word)
  if (site && /[站坐趴卧停落蹲悬躺栖靠](?:在|着|了)/u.test(span)) return word
  if (!/[摆放挂搁](?:在|着|了)/u.test(span)) return
  if (site) return word
  // For a supporting surface require the exact household object
  // already chosen for painting, not just a noun ending or a tag.
  const surface = right.startsWith('上') && spreadDrawing(shot)?.[0]
  if (surface && atHome.some(([id]) => id === surface) &&
      penCatalog.spokenFor(surface).includes(shot.word)) return word
}

export function prefersSubject(cue, shot, text, point) {
  // A bare river introduction may repeat the verb as its own title.
  // Keep its subject whenever there is any additional information.
  if (waterGesture(cue.id) && shot.picture==='river')
    return simpleWaterScene(shot,text) && literalSubject(cue.id,outsideTitles(text),cue.word)
  if (shot.word !== cue.word && !literalTopic(shot.picture,text,shot.word)) return true
  // Specific transfers have already passed the same full-source checks
  // and rendered-word test. Keep an old spread only if the object and
  // the whole spoken span coincide, including a short classifier.
  if (cue.pose || cue.performed) return true
  // The predicate explains both ends of the same relationship. A
  // decorative opening motif must not replace it with the first noun.
  if (point && reasoning.has(cue.id) && shot.kind === 'spread' && shot.action === 'introduce' &&
      !shot.items?.length && !shot.cover && !shot.manual && !shot.live &&
      text.includes(cue.word) && !seriousPoint(text) && literalSubject(cue.id,text,cue.word)) return true
  if (cue.transfer) return shot.word!==cue.word || spreadDrawing(shot)?.[0]!==cue.id
  if (cue.tool && (shot.word === cue.word || cue.operated)) return spreadDrawing(shot)?.[0] !== cue.id
  if (shot.word === cue.word) return false
  const literal = outsideTitles(text)
  const before = literal.indexOf(shot.word), at = literal.indexOf(cue.word)
  if (before < 0 || at < 0) return false
  // An approved whole action includes its actors, objects and setting.
  // A time or place in the same clause is only the backdrop.
  if ((wholeAction.has(cue.id) || isLiveGesture(cue.id,cue.word)) && literalSubject(cue.id,literal,cue.word,at)) return true
  if (playful.has(cue.id)) return true
  if (cue.word.includes(shot.word)) return resolveSpread(shot, false)?.[0] !== cue.id
  if (/^(?:屏幕|操作键|键盘|耳机孔|机身|显示屏|开关|电源键)$/u.test(shot.word) &&
      before === at + cue.word.length && !abstract.has(cue.id)) return true
  if (shot.word.includes(cue.word)) return false
  // A location can trigger a stock scene without having its own pen
  // entry. Resolve the spatial relation before the two-entry tie break.
  if (point && concrete(cue.id) && optionalReading(shot, text) &&
      settingOnly(point, cue.word, shot.word)) return true
  if (cue.backdropEnd <= at && incidental(cue,before,shot.word.length)) return true
  if (/^(?:师|员|者|工人|爱好者|协会|专家|教授|学家)/u.test(text.slice(before + shot.word.length))) return true
  if (!abstract.has(cue.id)) {
    const span = at < before ? literal.slice(at + cue.word.length, before) : literal.slice(before + shot.word.length, at)
    // A drawing of a room does not turn a placement into a tie between
    // two objects. Only the checked settingOnly path above may promote
    // the object, including when a classifier would also suggest a tool.
    if (roomWord(shot.word) && (at < before ? spatial.test(span) || span === '在' : placed.test(span))) return false
    const competing = named(shot.word).some(row => row.word === shot.word &&
      !abstract.has(row.id) && !playful.has(row.id))
    if (at < before && !instrumentLead.test(literal.slice(0,before)) &&
        (purpose.test(span) || competing && spatial.test(span))) return true
    if (before < at && (setting.test(span) || competing && placed.test(span))) return true
  }
  if (instrumentLead.test(text.slice(0,at))) return true
  if (at < before && /(?:拿出|摆[上好]|铺[好开上]?|打开|放好|搬出|架起|带来|拉开|支起|组装|一台|那台|这台)$/u.test(text.slice(0,at))) return true
  return placeWord.test(shot.word) && at > before && !placeWord.test(cue.word)
}

// In a talk, a literal transition at the beginning of a final gets a
// "step" caption. It still belongs to the same public sentence. A genuine
// list, instruction, reply, other role or unbound excerpt keeps its own art.
export function spokenStep(node) {
  const text = node.label ?? node.text
  if (node.sceneLabel !== '步骤' || node.role !== 'claim' || !text || node.replyTo ||
      node.listPart || node.ordinal || node.visualLabel || node.tag || node.paperQuiet ||
      node.annotation || node.variable || node.formula || node.artSlot || node.hasNotes ||
      node.generated || node.mark || node.poster || node.actorId || node.paperSober ||
      (node.text != null && node.text !== text) || text.length > 31 ||
      !/^(?:首先|其次|然后|接下来|最后)(?=.{2})/u.test(text) ||
      /[，,；;：:？?“”「」《》\d０-９]|称为|证据|转述|结论|不|请勿/u.test(text) ||
      numericPoint(text) || seriousPoint(text)) return false
  return !node.detail || node.detail === text || node.detail === text + '。'
}

// Keep dynamic inflections out of the global noun index. Only the
// original public claim can supply the verb, its object and the actor.
function performedCue(node,label,exchange) {
  if (node.role!=='claim' || node.sceneLabel || node.manual || node.live || node.paperQuiet ||
      node.paperProof || node.paperSober || node.speakerReactions===false || node.reactions===false ||
      node.dictatedName || node.locked || node.label!==label || (node.text && node.text!==label) ||
      momentBlocked(node) || (node.performance && artWithheld(node.performance)) || seriousPoint(label)) return
  // A single measured object can fill a missing noun reading. Keep existing
  // catalog words and never infer a pose for a label without an action.
  const prop = (!node.detail || node.detail===label || node.detail===label+'。') && countedProp(label)
  const bare = prop && !inkWord(prop.word)
  const cue = bare ? prop : exchange || spokenInteraction(label) || spokenPredicate(label)
  if (!cue) return
  if (!bare && (!confirmedAction(label,cue) ||
      (node.detail && node.detail!==label && !confirmedAction(node.detail,cue)))) return
  const {id,word}=cue
  const at=literalWordOffset(label,word)
  if (at<0 || (node.penKey && (node.penKey!==id || node.penWord!==word)) ||
      !literalSubject(id,label,word,at) || !inContext(id,label,node.detail,word,at)) return
  const choice = {id,word,score:word.length*1.5}
  if (!bare) choice.performed=true
  return choice
}

export function illustrationCue(node, recent = new Set(), allowAnswer = false) {
  if (!node || !node.id || !node.label || node.kind !== 'note' || !node.panel || node.w < 480 ||
    (!['claim','observation','example'].includes(node.role) &&
      !(node.role === 'question' && node.label === node.detail && node.text !== node.label)) ||
    unavailable({...node,text:node.label}) ||
    blankDrawing(node, node.label) ||
    node.opening || (node.sceneLabel && !spokenStep(node)) || node.actorId || node.hasNotes || node.artSlot || node.image ||
    node.generated || node.poster || node.formula || node.mark || node.listPart || node.variable ||
    node.paired || node.annotation || (node.ordinal && !(node.penKey && node.narratedExcerpt)) || node.feeling || node.label.length > 48) return
  const phrase = reasoningPhrase(node.label,node.detail)
  // 假设 is the object of 检验 in this one fully bounded expression.
  // Leave the ordinary uncertainty guard intact everywhere else.
  const label = phrase === 'testPrediction' ? node.label : staticIllustrationLabel(node.label, node.detail)
  if (!label && /[?？]/u.test(node.detail || node.label)) {
    // Only mapInk sees occupancy and adjacent corrections. Rendering
    // can recheck the exact selected ink, never admit a new answer.
    if (!allowAnswer && (!node.penKey || !node.penWord)) return
    const line = answerLine(node)
    if (!line) return
    // Resolve the visible assertion through the ordinary pen rules.
    // Its noun must cover the complete object, including any qualifiers.
    const cue = illustrationCue({...node, role:'claim', label:line.answer, text:line.answer, detail:''}, recent)
    if (cue && (allowAnswer || (node.penKey === cue.id && node.penWord === cue.word)) &&
        concrete(cue.id) && wholeObject(line.object, cue.word) &&
        node.label.indexOf(cue.word) === node.label.lastIndexOf(cue.word)) return cue
    return
  }
  if (node.role === 'question') return
  const context = node.detail ? node.label + '。' + node.detail : node.label
  if (!label || /[?？…]|\d{5}/u.test(label) ||
    (node.detail && !node.detail.includes(node.label.replace(/[。！!]$/u,'')))) return
  // Test numeric reservations on the result only when the whole source
  // is the same utterance. A longer source can only veto, never add art.
  const frame = (!node.detail || node.detail.replace(/[。！.!]$/u,'') === node.label.replace(/[。！.!]$/u,'')) &&
    elapsedResult(node.label)
  const measured = frame ? node.label.slice(frame.end) : context
  if (numericPoint(measured)) return
  if (node[landing]) return landingCue(node)
  let best, foreground, action, motion
  const handoff = handoffCue(label) || closeUpCue(label) || countedAction(label, candidates, wholeAction)
  if (handoff && isLiveGesture(handoff.id,handoff.word) && !node.manual && !node.penKey &&
      (unassertedGesture(label,handoff.word) || (node.detail && unassertedGesture(node.detail,handoff.word)))) return
  // A separate setup can mention an earlier document. Keep the veto
  // for the full passage unless only this exact second handoff qualifies.
  const isolated = reserved.test(outsideTitles(measured))
  if (isolated && (reserved.test(label) || !afterPhysicalSetup(label, node.detail, handoff))) return
  // A named recipient must not steal the camera, microphone or book.
  // A saved choice or a generated visual is never reconsidered here.
  if (!node.manual && !node.penKey && (requestedTransfer(label) || requestedTransfer(node.detail))) return
  const transfer = !node.replyTo && !node.manual && !node.live && !node.paperProof && !node.paperSober &&
    !node.sceneLabel && !node.paperQuiet && !node.tag && !node.artwork && !node.visualLabel &&
    (!node.detail || node.detail.replace(/[。！.]$/u,'')===node.label.replace(/[。！.]$/u,'')) &&
    !node.performance?.manual && !node.performance?.live && !node.performance?.cover &&
    !node.performance?.items?.length && !seriousPoint(context) && transferSubject(label)
  const fixed = node.penKey ? named(node.penWord) : candidates(label)
  const tool = !isolated && !node.manual && !node.live && !node.paperProof && !node.visualLabel &&
    !node.sceneLabel && !node.artwork && spokenTool(label, node.detail)
  const grip = !handoff && !isolated && visibleHandAction(node)
  // A shorter offer can leave the outstretched hands in the actor or
  // mistake the inner verb of a catch for a new offer. Only the longer
  // span of that same scene gets another check, on this card alone.
  const exchange = sceneExchange(label)
  const longer = handoff && exchange?.id===handoff.id && exchange.word.length>handoff.word.length
  if (!isolated && (!handoff || longer) && !grip && !frame) {
    const performed=performedCue(node,label,exchange)
    if (performed) return recent.has(performed.id) ? undefined : performed
  }
  const extra = handoff || grip || transfer || tool
  const rows = isolated ? [handoff] : extra ? [...fixed, extra] : fixed
  for (const {word,id} of rows) {
    if (phrase && phrase !== id) continue
    if (reasoning.has(id) && (seriousPoint(context) ||
        !reasoningContext(node,label,id,word,phrase))) continue
    if (node[objectSlot] && (word !== node[objectSlot] || !concrete(id))) continue
    if (node.penKey && (node.penKey !== id || node.penWord !== word)) continue
    if (node.sceneLabel && (playful.has(id) || abstract.has(id))) continue
    const at = literalWordOffset(label,word)
    if (at < 0 || abstract.has(id) && axis.test(label)) continue
    // An unresolved stop signal cannot double as a classroom vote.
    if (handoff?.id==='haltPalm' && id==='showOfHands') continue
    // Keep these scenes quiet in serious passages or with reactions off.
    const gesture = isLiveGesture(id,word)
    // A catalog match for a parsed exchange needs the same public
    // claim as the longer performed form, including on replay.
    if ((gesture || exchange?.id===id) && (node.role!=='claim' || node.dictatedName ||
        node.paperBlank || node.label!==label || (node.text && node.text!==label))) continue
    if ((wholeAction.has(id) || gesture) && (node.manual || node.live || node.paperSober || node.paperProof ||
        node.locked || momentBlocked(node,id) || (node.performance && artWithheld(node.performance)))) continue
    if ((lightScenes.has(id) || gesture) && (node.paperQuiet || node.reactions === false ||
        node.speakerReactions === false || seriousPoint(context))) continue
    if (playful.has(id)) {
      if (speechHumor.has(id) && (id==='backwardHorn' || node.role!=='claim' ||
          node.live || node.manual || node.paperProof || node.locked || node.replyTo ||
          label.replace(/[。!！]+$/u,'')!==word ||
          node.detail && node.detail.replace(/^(?:哈{2,6}|嘿{2,5}|嘻{2,5})[，,、 \t]+/u,'').replace(/[。！!]+$/u,'')!==word)) continue
      if (node.paperQuiet || node.reactions === false || node.speakerReactions === false ||
          !personalAside(label, context, node.detail, speechHumor.has(id))) continue
    }
    const lead = label.slice(0,at)
    if (frame && (at >= frame.start && at + word.length <= frame.end ||
        !node.manual && inkSetting(word, label.slice(at + word.length)))) continue
    if (roomActivity(word,label)) continue
    if (!isEverydayAction(id) && backgroundUse(lead, label.slice(at + word.length))) continue
    if (/(?:未|禁止|不用|不再|没有|不要|取消|不看|不想|并非|别|跳过|没用|不喜欢|误写成|还没|不需要)[^，。！？；,!?]{0,9}$/u.test(lead)) continue
    if (grip && grip.id===id && grip.word===word && inContext(id,node.label,node.detail,word,at)) {
      if (recent.has(id)) return
      return {id,word,score:word.length*1.5,pose:grip.pose}
    }
    if (transfer && transfer.id===id && transfer.word===word && inContext(id,node.label,node.detail,word,at)) {
      if (recent.has(id)) return
      return {id,word,score:word.length*1.5,transfer:true}
    }
    // Direct objects normally outweigh the room, time or field of study
    // they are set in. A clear tool introduced by 用 can carry the scene.
    const instrument = (tool?.operated && id === tool.id && word === tool.word) || instrumentLead.test(lead) || /(?:这|一|那)[台把套部辆]$/u.test(lead) ||
      (!abstract.has(id) && placed.test(lead))
    if (id === 'customerQueue' && !/(?:顾客|收银|结账|柜台|客人|结算|付款|付钱|买|商店|店员|餐厅|超市|排队买单)/u.test(label)) continue
    const place = placeWord.test(word) && (/[里内中旁外]$/u.test(word) ||
      /[里内中旁外]/u.test(label[at+word.length]))
    const explicit = byId.get(id)[2].split(' ')[0] === word
    const score = (explicit ? .42 : 0) + word.length*1.5 - Math.min(at,18)*.065 - (abstract.has(id)?2.1:0) +
      (instrument ? 3.4 : 0) + (playful.has(id) && word.length >= 3 ? 3.6 : 0) - (place || !instrument && (spatial.test(lead) || purpose.test(lead)) ? 4 : 0)
    const focus = !playful.has(id) && !abstract.has(id) && !teaching.has(id) &&
      subjectBoundary(node,label,at,at+word.length,id)
    // A time or place mentioned before a comma can have its own
    // illustration. It should not outrank an observed action that follows.
    const followsScene = wholeAction.has(id) && /[，,]/u.test(lead)
    const performed = isMotionAction(id,word)
    if ((performed || followsScene || focus || !best || score > best.score) && inContext(id,node.label,node.detail,word,at)) {
      const cue = {id,word,score}
      // Keep the catalog key. A plain clap doesn't imply a jump and a
      // wooden pencil has a different silhouette from a fountain pen.
      if (id==='jumpingFive' && !word.includes('跳') && !node.manual) cue.pose='highFive'
      if (id==='penOffer' && word.includes('铅笔')) cue.pose='handPencil'
      if (tool && id === tool.id && word === tool.word) Object.assign(cue, { tool:true, operated:tool.operated })
      if (focus) Object.assign(cue,focus)
      if (performed && (!motion || word.length > motion.word.length)) motion = cue
      if (followsScene && (!action || score > action.score)) action = cue
      if (!best || score > best.score) best = cue
      if (focus && (!foreground || score > foreground.score)) foreground = cue
    }
  }
  if (foreground && !playful.has(best.id) &&
      incidental(foreground,label.indexOf(best.word),best.word.length)) best = foreground
  if (action && best && label.indexOf(best.word) + best.word.length <= label.search(/[，,]/u)) best = action
  // Only a complete, in-context action can take precedence. A parcel,
  // venue, role or posture inside it cannot illustrate that action alone.
  if (motion && !wholeAction.has(best.id) && !playful.has(best.id)) best = motion
  // Suppressing one recent drawing must not promote an incidental
  // background word to subject. A deliberate revisit is a new gesture.
  if (best && (recent.has(best.id) || (best.pose && recent.has(best.pose))) && !revisit(best.id,label)) return
  return best
}

// Returning home or to the pitch is a setting, not a request to see
// the last action again. Other drawings retain their original policy.
function revisit(id,label) {
  // Here 回过头 is the physical action itself, not a navigation cue.
  if (id==='shoulderGlance') return false
  return /重看|再看|又见|重新回顾|回过头|再次说到/u.test(label) ||
    (wholeAction.has(id) ? /回到(?:刚才|之前|上次|前面|最初|这张|那张)/u : /回到/u).test(label)
}

// Only the same complete gesture can suppress a different sentence.
// When the segment already skipped that gesture, its location or time
// may still be present as an automatic fallback. Recheck its ownership.
export function repeatsAction(node,id) {
  if (!wholeAction.has(id) || revisit(id,node.label)) return false
  if (node.penKey) return node.penKey===id && !node.performance
  const shot = node.performance
  if (shot?.kind!=='spread' || shot.action!=='introduce' || shot.id!==node.id ||
      shot.owner!==node.id || shot.source!==node.label || shot.phrase!==node.label ||
      shot.items?.length || shot.manual || shot.cover || shot.live || shot.feeling ||
      shot.image || shot.artSlot || artWithheld(shot) || shot.picture==='scroll' || !shot.word) return false
  const cue = illustrationCue(node)
  return cue?.id===id && prefersSubject(cue,shot,node.label)
}

const equivalents = [
  [/^(?:笔记本电脑|笔电|计算机|电脑|笔记本电脑屏幕)$/u,'laptop'],
  [/^(?:电影|影视|影片|银幕|放映)$/u,'cinema'],
  [/^(?:播客|录音|话筒|麦克风)$/u,'microphone'],
  [/^(?:读书|书籍|绘本|教材|课本)$/u,'book'],
  [/^(?:海报|图片|照片|摄影师)$/u,'camera'],
  [/^(?:插画|绘画|画画|油画)$/u,'easel'],
  [/^(?:时间|钟面|闹铃|报时|计时)$/u,'clock'],
  [/^(?:数据中心|云盘|网络存储)$/u,'server'],
  [/^(?:来信|回信|信封|明信片)$/u,'mail'],
  [/^(?:人工智能|人工智能助手|大模型|模型推理|智能助手|AI)$/iu,'ai'],
  [/^(?:灵感|灵光一闪|想法)$/u,'idea'],
  [/^(?:星球|星空|太空|宇宙)$/u,'planet'],
  [/^(?:划船|小舟|小船|帆船)$/u,'boat'],
]
// A fallback is paint only. Do not promote a generic plate over a
// longer, already selected pen phrase while laying out the card.
export function spreadDrawing(shot) {
  return resolveSpread(shot, true)
}

// Some drawings include both the animal and its surroundings. Keep the
// chosen scene and its timing when a single drawing can show both. The
// visible sentence must explicitly place the animal there, in either order.
const uncertainVisitor = /[未没无不非别勿禁疑否]|假(?:如|设|使|的|装|冒|想)|看错|好像|似乎|也许|可能|误认|难道|据说/u
const habitat = new Map([
  ['bee', ['garden', /花/u, /(?:采蜜|授粉|停留|歇脚)$/u]],
  ['swallowtail', ['garden', /花/u, /(?:采蜜|停留|歇脚)$/u]],
  ['craneBird', ['river', /水|河|湖|江/u, /(?:觅食|站立|歇脚)$/u]],
  ['seaTurtle', ['river', /水面/u, /(?:游动|换气|漂浮)$/u]],
])
export function sceneFigure(point, cue) {
  const match = habitat.get(cue.id)
  const shot = point.performance
  if (!match || shot?.picture !== match[0] || !match[1].test(shot.word) ||
      shot.variant || !optionalReading(shot, point.text) ||
      !settingOnly(point, cue.word, shot.word, match[2]) || !literalSubject(cue.id, point.text, cue.word) ||
      !retainedPicture(point.text, point.detail, shot)) return
  const next = { ...shot, word: cue.word, accent: cue.word, label: cue.word }
  if (spreadDrawing({ ...next, layout: 'map' })?.[0] === cue.id) return next
}

// Do not decorate an explicit animal with a different species. An
// automatic full-size plate must be owned by the same spoken subject.
export function landscapeVisitor(shot) {
  if (!['garden', 'river'].includes(shot?.picture) || typeof shot.phrase !== 'string') return
  const focus = named(shot.word).find(row => row.word === shot.word &&
    habitat.get(row.id)?.[0] === shot.picture && literalSubject(row.id, shot.phrase, row.word))
  if (focus && !shot.layout && optionalReading(shot, shot.phrase)) {
    const hand = spreadDrawing({ ...shot, layout: 'map' })
    if (hand?.[0] === focus.id) {
      if (shot.picture === 'river') return { hand }
      return { visitor: focus.id === 'bee' ? 'bee' : 'butterfly' }
    }
  }
  if (shot.picture === 'garden' && /蝶|蜂|瓢虫|萤火虫|蜻蜓|飞蛾|蚂蚁|甲虫|蜘蛛|毛毛虫|昆虫|飞虫/u.test(shot.phrase))
    return { visitor: 'none' }
}
function resolveSpread(shot, paint) {
  if (artWithheld(shot) || shot.layout !== 'map' || !shot.picture || shot.kind !== 'spread' ||
      shot.id !== shot.owner || !shot.id || shot.manual || shot.cover || shot.live || shot.feeling ||
      shot.action !== 'introduce' || !shot.word || !shot.phrase?.includes(shot.word) ||
      shot.source !== shot.phrase || ['scroll','verse'].includes(shot.picture)) return
  const literal = staticIllustrationLabel(shot.phrase)
  if (!literal || !literal.includes(shot.word) || sourceOnly(literal) || numericPoint(literal)) return
  const original = subjectInk(shot,literal,paint)
  if (paint && shot.picture === 'book' && original) {
    if (unoccupiedScene(shot,literal) && contradictsPage(shot.word,literal) && !seriousPoint(literal)) return
    // The published anchor and the full predicate determine eligibility.
    // Registering a more precise drawing for the anchor cannot change it.
    const word = pageAction(shot.word,literal)
    if (word && !shot.locked && !shot.holdPenSubject && optionalReading(shot,literal) &&
        !reserved.test(literal) && !seriousPoint(literal) &&
        literalTopic(shot.picture,literal,shot.word) && retainedPicture(literal,undefined,shot)) {
      // Only the paint is borrowed. Keep the selected word, card owner,
      // position, emphasis, scene history and all publication gates.
      const detail = { ...shot, word }
      const ink = subjectInk(detail,literal,true)
      if (ink && retainedPicture(literal,undefined,detail)) return ink
    }
    // A rejected action does not establish the room as a new subject.
    if (word && roomWord(shot.word)) return
  }
  return original
}
function subjectInk(shot,literal,paint) {
  // A legacy scene id denotes a topic, not necessarily the same physical
  // object. Resolve the public noun, not an internal English homonym.
  const direct = named(shot.word).find(({id,word})=>!playful.has(id) && !abstract.has(id) &&
    word === shot.word && literalSubject(id,literal,shot.word))
  if (direct) return inkSubject(direct.id)
  for (const [pattern,id] of equivalents)
    if (pattern.test(shot.word) && penCatalog.spokenFor(id).includes(shot.word) &&
        literalSubject(id,literal,shot.word)) return inkSubject(id)
  // A newer precise match always wins. Require the current scene's own
  // publication checks as well as the pen catalog's compound-noun guard.
  const subject = sceneInk(shot.picture, shot.word) || sceneObject(shot.picture, shot.word, literal)
  if (subject && literalSubject(subject,literal,shot.word) &&
      retainedPicture(shot.phrase,undefined,shot)) return inkSubject(subject)
  const own = layers.find(([id]) => id === shot.picture)
  if (own && literalSubject(own[0],literal,shot.word) &&
      penCatalog.spokenFor(own[0]).some(w=>shot.word.includes(w) || (w.endsWith(shot.word) && shot.word.length>=2)))
    return own
  if (!paint || subject) return
  const fallback = sceneReading(shot, literal)
  if (fallback && !reserved.test(literal) && !axis.test(literal) && !seriousPoint(literal) &&
      literalSubject(fallback,literal,shot.word) && retainedPicture(shot.phrase,undefined,shot))
    return inkSubject(fallback)
}
