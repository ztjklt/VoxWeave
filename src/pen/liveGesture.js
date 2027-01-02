import { stampOnPaper } from '../motion/printLayers.js'
import { bothHands, byHand, exchangeForms, manner, socialForms, socialTopic } from './gestureSpeech.js'
import { cooperationForms } from './cooperate.js'
import { closeUpForms } from './closeUpVerbs.js'
import { turningForms } from './turningPhrase.js'

// The shared action parser consumes the actor and checks the full clause.
// Only the movement and its physical object belong to the saved pen word.
const article = units => '(?:(?:[这那]一?|一)?['+units+'])?'
const pen = article('支')+'(?:钢笔|签字笔|铅笔|笔)'
const ends = '(?:一左一右|一人(?:一边|(?:抓着|拉着|拿着)?一头))?'
const banner = article('条幅')+'(?:横幅|条幅)'
const where = '(?:(?:家里|教室里|桌上|桌子上|讲台上)的|手里的?)?'
const globe = where+article('个')+'地球仪'
const bell = where+article('只个')+'小?(?:手铃|铃铛)'
const plane = article('架只个')+'[大小]?纸飞机'
const sheet = article('张')+'纸'
const thread = article('根条')+'(?:棉|红|丝|细)?线'
const bottle = article('只个')+'(?:水瓶|瓶子)'
const cap = '(?:(?:[这那]个)?(?:水瓶盖|瓶盖)|'+bottle+'(?:上)?的盖)子?'
const surface = '在(?:一?张)?白?纸上'
const circle = '(?:用|拿着?|握着)'+article('把')+'圆规'
const trace = '画(?:了|出了?|着)?(?:一?个)?[大小]?(?:圆[圈形]?|圈)'
const shake = '(?:摇了?摇|晃了?晃|摇响了?|[摇晃](?:动了?|着|了?[几两一]下|了)?)'
const cover = '(?:(?:[举抬]起了?|用)?(?:双手|两只?手)|用手)?'
const ears = '(?:自己的?)?(?:两只|双)?耳朵?'
const gaze = '(?:[往朝向]远处[望看]|远眺|眺望)'
// A named direction is the destination of an actual pointing stroke.
// A left hand, a signpost or a direction of travel is insufficient.
function pointing(side) {
  const hand = '(?:一?[伸抬]手|[抬举]起了?[左右]?手|伸出了?(?:[左右]?手|食指)|用(?:食指|[左右]?手指?))'
  const sideWord = side+'(?:手?边|侧)?'
  const point = '指了(?:指|一下|下)'
  const towards = '[往朝向]'+sideWord
  return [hand+'?'+towards+point, hand+towards+'(?:一指|指去)',
    hand+'?(?:'+point+'|指向了?)'+side+'(?:手?边|侧)']
}
export const liveGestureForms = [
  // A classroom tool on its own is just a noun. The actor and complete
  // operation have to survive the same public checks as a hand gesture.
  ['cylinderSight','single',
    /(?:平视|看|读|查看|观察)(?:了|着|了一下)?量筒(?:里|上)?的?(?:液面|水面|刻度|读数)/u],
  ['dropperSwirl','single',
    /用滴管(?:往(?:水|杯子?)里)?滴(?:入|进|下)?了?(?:一滴|几滴)?(?:墨水|颜料|色素)/u],
  ['prismFan','single',
    /用三?棱镜分光/u, /(?:让|使)(?:一束)?(?:光线?|阳光)穿过(?:了)?三棱镜/u,
    /用手电筒照(?:了|着|了下|了一下)?三棱镜/u],
  ['stopwatchPress','single',
    /(?:按下|按动)了?(?:手里(?:的)?|手上(?:的)?)?(?:这只|一只|一块)?(?:机械)?秒表/u,
    /按了(?:一下|下)(?:手里(?:的)?)?秒表/u],
  ['sowByHand','single',
    /(?:往|在)(?:土里|土坑里|地里)(?:播种了?|(?:撒下?|种下?)了?(?:几颗|一颗)?(?:种子|豆子))/u,
    /[把将](?:一颗|几颗)?(?:种子|豆子)(?:放|撒|种)(?:进|到)了?(?:土坑|土|地)里/u],
  ['leafFrottage','single',
    /(?:用蜡笔|拿蜡笔)?拓印(?:了|着|出(?:了)?)?(?:一片)?(?:树叶|叶子|叶脉)/u],
  ['scorePaddles','pair',
    /(?:分别|同时|一齐)?(?:(?:举起|亮出)了?|举着)(?:各自的|手里的)?(?:评分|打分)牌/u,
    /(?:分别|同时|一齐)?举牌打分/u],
  ['turnLeaf','single',
    /(?:翻动|捻起|翻过)(?:了|着)?(?:一页)?书页/u, /翻了(?:翻书页|一页书)/u,
    /[把将](?:这本)?(?:课本|书|书本)翻到(?:了)?下一页/u],
  ['projectionPull','single',
    /拉下了?投影(?:幕布?|屏幕)/u, /[把将]投影(?:幕布?|屏幕)拉了?下来/u],
  ['clipSqueeze','single',
    /(?:捏开|夹上)了?(?:一个|一枚)?(?:长尾|燕尾)夹/u,
    /用(?:长尾|燕尾)夹(?:[把将](?:这叠|一叠)?纸张?夹好|夹住了?(?:这叠|一叠)?纸张?)/u],
  ['paperStamp','single',stampOnPaper],
  ['micCollar','single',
    /(?:调整|调节)了?(?:一下)?(?:话筒|麦克风)支?架(?:的高度)?/u,
    /拧紧了?(?:话筒|麦克风)支?架(?:上)?的旋钮/u],
  ['pointLeft','single',...pointing('左')],
  ['pointRight','single',...pointing('右')],
  ...cooperationForms,
  ...closeUpForms,
  ...turningForms(article,where),
  ...socialForms,
  ['penOffer','recipient',...exchangeForms(pen,'[递交]')],
  ['cupClink','pair',
    /(?:端起|举起|拿起)了?(?:茶杯|水杯|酒杯|杯子)(?:轻轻地?)?碰了(?:碰|一下|下)/u,
    /(?:(?:互相|端起杯子|举杯)?碰(?:了?碰|了?一下|了)?杯(?:子)?|举杯相碰)/u],
  ['knuckleTap','pair',
    /(?:同时|互相)?碰(?:了?碰|了?一下|了?个|了?下|了)?拳头?/u,
    '(?:用|拿|伸出了?)拳头'+manner+'碰(?:了?碰|了?一下|了下)'],
  ['bannerStretch','pair',
    ends+'(?:拉[开起]了?|[展撑]开了?|举起了?|[拉举]着)'+banner,
    ends+'[把将]'+banner+manner+'(?:[拉举]起(?:了?来)?|拉[开平]|[展撑]开)'],
  ['compassSweep','single',
    circle+'(?:'+surface+')?'+trace, surface+circle+trace],
  ['globeSpin','single',
    byHand+'(?:转动|拨动|转|拨)(?:了?一下|了?下|了|着)?'+globe,
    byHand+'(?:转了?转|拨了?拨)'+globe,
    byHand+'[把将]'+globe+manner+'(?:转了?一圈|转动了?|转了?起来|拨得转了?起来|[转拨]了?一下)'],
  ['ringBell','single',
    shake+bell,'(?:[把将]|拿起了?|拿着)'+bell+manner+shake],
  ['planeCrease','single',
    '(?:用'+sheet+')?[折叠](?:了|好了?|着|出了?)?'+plane,
    '(?:用'+sheet+'[折叠]了?|把'+sheet+'[折叠]成了?)'+article('架只个')+'[大小]?(?:纸)?飞机'],
  // 穿针引线 alone often means making introductions.
  ['needleThread','single',
    '把'+thread+'穿(?:进|过|入)了?(?:针[眼孔]|针鼻儿?)里?',
    '(?:给|往)'+article('根')+'(?:缝衣)?针(?:上|眼里)?穿了?'+thread],
  ['twistCap','single',
    '(?:用手|一把)?拧[开下]了?'+cap,
    '(?:用手)?把'+cap+'拧(?:开|了开来|了下来|下(?:了?来)?)'],
  ['palmsOnEars','single',
    cover+'(?:一把|紧紧地?)?捂(?:住了?|着|起了?)'+ears,
    bothHands+'[把将]'+ears+'(?:用手|紧紧地?)?捂(?:住|上|了?起来)'],
  // 搭了个凉棚 may refer to building a shelter. In the counted form
  // the speaker must also describe looking into the distance.
  ['palmVisor','single',
    '(?:用手|拿手|抬手|伸手|手)搭(?:着|起了?|了)?(?:凉棚(?:'+gaze+')?|一?个凉棚'+gaze+')',
    /(?:用手|抬手|举起手|伸手|拿手)(?:挡了?挡|遮了?遮|[挡遮](?:住了?|着|了)?)(?:阳光|太阳|日光|阳)/u],
]

const ids = new Set(liveGestureForms.map(([id])=>id))
export const isLiveGesture = (id,word) => ids.has(id) && !socialTopic(id,word)
export const gestureObject = /[左右]|伞|讨论|合影|合照|个影|拳|横幅|条幅|圆规|地球仪|铃|飞机|针|瓶|耳|凉棚|阳|日光|门|柜|椅|纸条|笔|杯|示意|停|安静|小声|噤声|拇指|肩|掌|聊|谈|当面|面对面|坐下来|站在一起|并排|硬币|沙漏|皮筋|信封|[回扭转]过?了?头|嘘|食指|量筒|滴管|棱镜|秒表|种子|豆子|播种|拓印|分牌|举牌|书页|翻|投影|尾夹|盖|话筒|麦克风/u

// The common place/event rules accept arbitrary material before 场,
// 会 or 房. These close-ups need a known physical setting instead.
// Time, posture, modifiers and participants still use the shared parser.
const place = /^(?:在|坐在|站在|走进|走到|来到|回到|到了?)?(?:家里?|学校|教室|课堂|走廊|楼道|操场|球场|赛场|体育馆|讲台|展台|舞台|车间|工坊|大厅|会场|办公室|客厅|厨房|餐厅|书房|公园|山顶|海边|河边|户外|室外|桌旁|窗边|台[上下])(?:旁边|附近|门口|[前后旁里内外上边])?/u
const event = /^(?:当|在)?(?:上[课班]|下[课班]|放学|比赛|训练|演出|聚餐|午饭|晚饭|开会|散会|收工)(?:结束|开始)?(?:[以之]?[前后]|期间|的时候|时)/u
const elapsed = /^(?:赛|课|会|饭|训练)后/u
// An earlier posture may stay in the same clause. Never borrow
// the subject of a preceding clause or of a shortened caption.
export function gestureTransition(id,lead) {
  const turn = /^(?:却|忽然|猛地|一下子|连忙|赶忙|赶紧|立刻|赶快|随即)/u.exec(lead)
  if (turn) return turn
  if (id==='shoulderGlance') return /^(?:正走着|走着走着|走了[几两三]步)/u.exec(lead)
  if (id==='chairRise') return /^(?:坐着|坐下了?)(?=却|又|突然|忽然|立刻)/u.exec(lead)
}

export const gestureFrame = lead => elapsed.exec(lead) || event.exec(lead) || place.exec(lead)
