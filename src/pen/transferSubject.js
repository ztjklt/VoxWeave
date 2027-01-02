import { onePerson } from './actionScope.js'

// A receiver is not the transferred item. Recognize a short, affirmative,
// single-clause hand-off, returning only the words on the public card.
// Keep this separate from the live-caption and media search vocabularies.
const participant = /(?:[我你他她咱]们?|大家|(?:同事|同学|朋友|邻居|学生|老师|员工|队友|家人|编辑|教练|队长|队员|领队|助教|志愿者|主持人|记者|摄影师)们?|班主任|助理|(?:小|智能|机器)?助手|智能体|机器人|爸爸|妈妈|爷爷|奶奶|哥哥|姐姐|弟弟|妹妹|叔叔|伯伯)/u
const recipient = new RegExp('(?:发(?:送)?|传(?:送)?|分享|寄|递|交|转交|还|送)?给了?('+participant.source+')(?:看|听|保管|阅读|查看)?$','u')
const lead = new RegExp('^(?:今天|昨天|晚上|早上|刚才|上午|下午)?('+participant.source+')(?:刚刚?|先|已经|又|就|还|也|顺手|然后|直接){0,3}','u')
// Unknown text may describe the photographed object, never the actor,
// mood, a second event or the direction of the transfer.
const veto = /[没不未勿禁想请问你哪谁吗呢能将或让叫教说要拟曾等改别才]|计划|打算|准备|似乎|建议|同意|取消|拒绝|忘记|由于|假设|想象|虚拟|讲解|教程|要求|试图|应该|考虑|例如|希望|可能|听见|看见|办法|提醒|例子|如果|下周|明天|网上|游戏|故事|宣传|模拟|示范|标题|隐私|公开|删除|私密|密码|资料库/u
const capture = /拍了?(?:[一几两]?张)?(?:照片|相片|照)|照了?(?:[一几两]?张)(?:照片|相片|相)/u
const photographed = /^(?:把(?:[\p{Script=Han}]{1,12})|用(?:手机|相机|照相机))?$/u
const audio = /^(?:把|录了|录好(?:了)?|录下(?:了)?)((?:[这那一几两]?段)?(?:录音|旁白|配音|音频))$/u
// Require the whole noun between 把 and the transfer verb. A case, spare
// part, app or instruction manual is not a hand-off of the device itself.
const carried = /^把(?:[一那这]?[台张份把只支个本箱摞套副部件])?(\p{Script=Han}{1,8})$/u
const held = new Map([
  ['录音笔','fieldRecorder'],['麦克风','microphone'],['话筒','microphone'],
  ['书','book'],['书籍','book'],['书本','book'],['图书','book'],
  ['相机','camera'],['照相机','camera'],['耳机','headphones'],['键盘','keyboard'],
  ['吉他','guitar'],['电脑','laptop'],['笔记本电脑','laptop'],['手机','phone'],['地图','map'],
  ['对讲机','walkieTalkie'],['雨衣','raincoat'],['保温杯','thermosCup'],['计算器','pocketCalculator'],
  ['文件袋','documentPouch'],['档案袋','documentPouch'],['资料袋','documentPouch'],
])

// A request lacks a completed hand-off. Picking the object through the
// general noun fallback would bypass the actor check in transferSubject.
export function requestedTransfer(label) {
  if (typeof label !== 'string' || label.length > 36) return false
  const line = label.replace(/[。！.]$/u,'').replace(/^(?:(?:请|麻烦)(?:你们?)?|你们?)(?:先|现在)?/u,'')
  if (!line.startsWith('把')) return false
  const tail = recipient.exec(line)
  if (!tail || !/^(?:递|交|转交|送|还|寄)给/u.test(tail[0])) return false
  const item = carried.exec(line.slice(0,tail.index))
  return !!item && held.has(item[1])
}

// A walking shot still needs a concrete object. Match the complete
// clause so a handbook, a virtual item or the goal of a request cannot
// inherit the depicted person's action. The object name remains verbatim.
const traveller = new RegExp('^(?:(?!你)'+participant.source+'|(?:[一那这][个位])?小?助(?:理|手)|(?:[一那这][个台])?机器人|哥哥|姐姐|弟弟|妹妹)(?:又|正|正在|已经|刚刚?)?(?:手[里中上])?(?:拎|抱|举|拿|握|背|捧)着(?:[这那一][串条支本台部个把只张副])?','u')
const shortMove = /^(?:[走跑](?:了?[过出进上下][来去]|到(?:了)?(?:外面|外边|里面|里边|门[口外前]|台[上下]|楼[上下]|窗边|教室[内外](?:面)?)(?:[来去])?|[出进]门[来去]?|[上下][台楼])|[上下][台楼]|回[来去])了?[。！.]?$/u
const tools = new Map([...held,
  ['书包','backpack'],['双肩包','backpack'],['背包','backpack'],['小提琴','violin'],
  ['钥匙','key'],['篮球','basketball'],['足球','football'],['指南针','compass'],
])
const heldTool = /^(录音笔|麦克风|话筒|手机|耳机|相机|照相机|钥匙|吉他|小提琴|书包|双肩包|背包|地图|篮球|足球|键盘|笔记本电脑|指南针)/u
function inTransit(text) {
  const actor = traveller.exec(text)
  if (!actor) return
  const rest = text.slice(actor[0].length)
  const word = heldTool.exec(rest)?.[0]
  if (word && shortMove.test(rest.slice(word.length))) return {id:tools.get(word),word}
}

export function transferSubject(label) {
  if (!/^\p{Script=Han}{4,31}[。！.]?$/u.test(label)) return
  const text = label.replace(/[。！.]$/u,'')
  const moving = inTransit(text)
  if (moving) return moving
  // Only an observed exposure with its own subject can stand alone.
  // Neither an occupation nor a mention of a photograph suffices.
  const shot = /(?:拍了(?:一?张)?照|正?在摄影)$/u.exec(text)
  if (shot && !text.startsWith('你') && onePerson(text.slice(0,shot.index)))
    return {id:'camera',word:shot[0]}
  const actor = lead.exec(text)
  if (!actor || /^你/u.test(actor[1])) return
  const rest = text.slice(actor[0].length)
  // Check the whole tail including the recipient. A prefix ending
  // in 给 can be a request for help rather than a completed exchange.
  const receiver = recipient.exec(rest)
  if (!receiver || (actor[1].startsWith('我') && receiver[1]===actor[1])) return
  const tail = receiver[0], event = rest.slice(0,receiver.index)
  if (veto.test(event)) return
  const take = capture.exec(event)
  if (take && take.index+take[0].length===event.length && photographed.test(event.slice(0,take.index)) &&
      !/^(?:递|还|交|转交)/u.test(tail) && (!tail.startsWith('给') || tail.endsWith('看'))) {
    return {id:'camera',word:take[0]}
  }
  if (tail.startsWith('给')) return
  const sound = audio.exec(event)
  if (sound && /^(?:发|传|寄|分享|交)/u.test(tail)) return {id:'microphone',word:sound[1]}
  const item = carried.exec(event)
  if (item && held.has(item[1]) && /^(?:递|交|转交|送|还|寄)/u.test(tail)) {
    const word = event.slice(1)
    if (word.length>1) return {id:held.get(item[1]),word}
  }
}
