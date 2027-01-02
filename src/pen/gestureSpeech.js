// The action ends the clause. The other participant is captured as a
// whole and must pass the actor checks independently of the object.
const other = '(\\p{Script=Han}{1,7}?)'
const address = '[向朝对冲]着?'+other
// Try the purpose first so 先停、暂停 and 保持安静 do not invent a recipient.
const maybeOther = '(?:'+other+')??'
export const manner = '(?:(?:轻轻|慢慢|缓缓|用力|小心)地?)?'
export const byHand = '(?:用手指?|伸手)?'
export const bothHands = '(?:用?(?:双手|两只?手))?'

// Keep the verb tied to the actual object. A directional complement
// changes the order of the people, not the thing that changed hands.
export function exchangeForms(item,verb,person=other,give=verb) {
  const hand = '(?:手[里上中]|[手掌]心里?|掌中)'
  const object = '(?:'+hand+'的)?'+item
  const delivery = '(?:悄悄地?|'+manner+')'
  const pass = verb+'(?:了?[过回][来去]|过|回|来)?'
  const directed = give===verb ? pass : '(?:'+pass+'|'+give+')'
  const reach = '(?:伸出?手|用?双手)?'
  const take = reach+manner
  const receive = '[接拿](?:了?过来|过)了?'
  return [
    // The embedded 递给我的… is not a second transfer or a recipient named 我的.
    take+'从'+person+'的?'+hand+manner+receive+item,
    take+receive+person+'的?'+hand+'的'+item,
    take+receive+person+verb+'(?:来|过来|给[我你他她])的'+item,
    reach+'[把将]'+object+delivery+directed+'给了?'+person,
    reach+directed+'给了?'+person+object,
    '给'+person+delivery+pass+'了?'+object,
    reach+pass+'了?'+object+'给了?'+person,
    reach+'[把将]'+object+delivery+verb+'(?:回到?|到)了?'+person+'的?'+hand,
  ]
}

const palm = '(?:一只)?手掌?'
const raised = '(?:(?:[抬举](?:起了?)?|伸出?了?|竖起了?)'+palm+
  '|[把将]'+palm+'(?:[抬举竖]了?起来|伸了?出来)|[向往]前伸出了?'+palm+'|伸掌)'
const pause = '[，,]?'
const signal = pause+'(?:示意让?|让)'
const stop = '先?(?:停(?:下来?|一下|一停|住(?:脚步)?|一会儿?)?|暂停(?:一下)?)'
const quiet = '(?:别(?:说话|出声)|保持安静|安静(?:下来|一下|一?点儿?)?|小声(?:一?点儿?)?)'
const haltPurpose = new RegExp(stop+'$', 'u')
const quietPurpose = new RegExp(quiet+'$', 'u')
// Only called after the complete action and its participants are verified.
// Keep the speaker's wording. A gesture without a request has no result.
export function signalPurpose(id, word) {
  if (id === 'haltPalm') return word.match(haltPurpose)?.[0]
  if (id === 'quietFinger') return word.match(quietPurpose)?.[0]
}
const lip = '(?:嘴[边前]|嘴唇[边前上]|唇[边前])'
const stopSign = '(?:伸手)?(?:做|比划?)出?了?(?:一?个)?(?:暂停|停下|停止)的手势'
const shush = '(?:做|比划?)出?了?(?:一?个)?(?:嘘|噤声)的手势'
const touch = '(?:竖|放|抵|贴)(?:在|到了?)(?:自己的?)?'+lip
const index = '(?:一根)?食指'
const indexUp = '(?:竖起|伸出)了?'+index
// When the addressee occurs twice it must be the same literal person.
const repeat = '(?:\\1)?'
export const signalForms = [
  ['haltPalm','single',
    '(?:'+address+')?'+stopSign,
    raised+signal+maybeOther+stop,
    raised+pause+address+'示意'+stop,
    address+raised+pause+'示意'+repeat+stop],
  ['quietFinger','single',
    '(?:'+address+')?'+shush,
    shush+signal+maybeOther+quiet,
    address+shush+signal+repeat+quiet,
    '(?:[把将]'+index+'|'+indexUp+')'+touch+'(?:'+signal+maybeOther+quiet+')?',
    '(?:[把将]手指'+touch+'|'+indexUp+')'+signal+maybeOther+quiet,
    address+indexUp+pause+'示意'+repeat+quiet],
]

// A group may receive a stop or hush signal, never a single pen or slip.
export const addressesGroup = (id,to) => (id==='haltPalm' || id==='quietFinger') &&
  /^(?:[我你他她咱]们|大家|大伙儿?|众人|(?:周围|身边|在场)的人|(?:观众|孩子|同学|同事|学生|队员|朋友|队友|伙伴|小朋友)们)$/u.test(to)

// These drawings also have topic tags. Only their physical readings
// need a complete action and the right number of participants.
const tap = '(?:伸手|用手)?'+manner+'(?:拍了?拍|拍了?[一两几]?下|拍)'
const meeting = '(?:当面|面对面(?:地|坐着|站着)?|(?:坐下来|[坐站]在一起)(?:面对面地?)?)'
const thumb = '(?:(?:竖起|伸出|竖)了?(?:一?个)?|比了?一?个)大?拇指'
const clap = '(?:互相)?击了?(?:一?个|一?下|一)?掌'
const lifted = '(?:[抬举]起了?(?:双手|手)|抬手|举手)'
const desk = '(?:围着|围坐在)(?:一张)?(?:桌子?|圆桌)(?:旁边?|边|前)?'
const stance = '(?:(?:[站坐靠凑]在|挤在)一起)?'
export const socialForms = [
  ['thumbsUp','single',address+thumb,thumb],
  ['shoulderPat','recipient',tap+other+'的?肩[膀头]?',
    '在'+other+'的?肩[膀头]?上'+tap],
  // A jump is visible only when the speaker actually describes one.
  ['jumpingFive','pair','跳起(?:身来?|来)?(?:'+lifted+')?'+clap+'(?:庆祝|相庆|打气|鼓励)?'],
  ['highFive','pair',lifted+clap,
    /(?:互相)?(?:击了(?:一?个|一?下|一)?掌|击(?:一?个|一?下|一)掌|碰了?(?:碰|一下)手掌)/u,
    /(?:互相击掌|(?:互相)?击掌(?:庆祝|相庆|打气|鼓励))/u],
  // The short catalog key follows explicit jumps and ordinary inflections.
  ['jumpingFive','pair',/(?:高举双手)?击掌/u],
  ['colleagueTalk','pair',
    meeting+'(?:聊了聊|谈了谈|(?:聊|交?谈|交流|沟通)(?:了|过)(?:一下|一会儿?|一阵子?|[一两几]句|几分钟)|说了[一两几]句话?)',
    /(?:当面|面对面地?)(?:交流|沟通)/u],
  ['walkingPartners','pair',/(?:肩并肩|并排|并肩)(?:地|一起)?(?:往前|向前)?行?走(?:着|在一起|了(?:几步|一段(?:路)?|一会儿?))?/u],
  ['sharedCanopy','pair',/(?:在?雨中撑伞|一起打伞)/u,/(?:合|共|同|一起)?[撑打]着?(?:同一|一)把雨?伞/u],
  ['discussionCircle','trio',desk+'(?:一起)?讨论(?:了?(?:一下|一会儿?|几句|一阵子?|一番|很久|工作|方案|问题)|了)?'],
  ['groupPortrait','quartet',stance+'(?:拍(?:了(?:一?张)?|一?张)合[照影]|合了?个影)'],
]
const socialIds = new Set(socialForms.map(([id])=>id))
// Only the older generic topic readings keep the ordinary catalog policy.
// A newly inflected action must always go through the participant checks.
const topic = /^(?!当面|面对面|拍|击掌)\p{Script=Han}{2}(?:交流|沟通|同行|前行|点赞|鼓励)$/u
export function socialTopic(id,word) {
  if (!word || !socialIds.has(id)) return false
  if (id==='discussionCircle') return !word.includes('桌')
  if (id==='groupPortrait') return !/拍|个影/u.test(word)
  return topic.test(word)
}
