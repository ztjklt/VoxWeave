import { pictureOffset } from '../illustrationLexicon.js'
import { reserveDrawing } from '../sourceMedia.js'
import { reasoningPhrase } from './reasoning.js'
import { disavowedHandling, localObjectAssertion } from '../objectAssertion.js'
import { isLiveGesture } from './liveGesture.js'
import { propExchange, sceneExchange } from './handPhrase.js'
import { momentBlocked, sharedMoment } from './momentInSpeech.js'

// Local illustration permissions. Derived only for this rendering pass.
// A long explanation may veto a short caption but may never supply a
// positive keyword, upload text, or replace the speaker's own media.
const solemn = /伤亡|遇难|去世|离世|逝世|事故|丧失|逝者|地震|灾情|洪灾|求助|抑郁|自杀|创伤|住院|急救|发病|诊断|治疗|患者|癌症|病例|手术|病人|病情|死亡|病危|重大|追悼|战争|逮捕|被告|犯罪|爆炸|追尾|受伤|碰撞事故|相撞|烧伤|烫伤|火灾|起火|爆燃|失火|遇险|疏散|困在|自残|心悸|胸闷|心绞痛|病症|救护|检查结果|失联|求救|报警|意外伤害|受害|虐待|霸凌|家暴|车祸|安全隐患|警报|赔偿|维权|失业|裁员|合同|审计|风险|预算|亏损|保密|取证|举报|维持生命|丧生|失踪|抢救|哀悼|葬礼|救援|传染病|医疗|医药|医院|就医|用药|急诊|病房|灾难|判决|冲突|军事|财政|财务|借款|债务|暴力|牺牲|分钟默哀/u
const evidence = /(?:照[片相]|图片|截图|视频|凭据|原件|铭牌).{0,18}(?:核实|核验|查证|佐证|依据|核对|确认型号|原始数据)|(?:现场|原始|真[实正])[^。！?？]{0,6}照片|实拍的(?:图片|照片|视频)|[一几多]张[^。！？?]{0,13}(?:图片|照片|截图|原片)|凭证|证物|取证|证据|物证|案卷|监控|定责|存证|[实原抓航]拍(?:图|照|画面|照片|视频|影像)|原(?:照|片|图|始(?:照|图|视|影|凭|档))|截图|截屏|拍摄记录|现场(?:照|图|影像|视频)|文档(?:中|里)的图|[插附下上]图(?:为|是|所示)|扫描件|复印件|对照图|照片(?:上|里|中|记录|能|证明)|(?:这|那|下|上一|附|一)[幅张份组段个][^。！？]{0,16}(?:照片|相片|图片|实景|图像|图示|视频|录影|影像)|(?:出示|展示|看|核[对实验])[^。！？]{0,14}(?:照片|相片|图像|影像|录像)/u
const correction = /(?:说|写|听|记|认|念|读|看|拿|算|报|弄|搞|拼)错|误(?:说|写|看|报|认|记|传|读|听|称|以为)|(?:刚才|先前|之前|方才|一度).{0,9}(?:讲|写|说|记|认|听|念)成|(?:清单|名单|计划|列表|订单|目录|这项|这一项|条目).{0,10}(?:划掉|删掉|删除|去掉|移除|去除|剔除|拿掉|划去)|说错|写错|记错|听错|讲错|口误|更正|收回|作废|改口|改成|纠正|打住|先别|别画|不画|别放|别用|别提|等(?:待)?(?:核对|确认|核实)|需(?:要)?再核实|(?:刚才|前面).{0,12}(?:错|误|不对)|[没不]想(?:看|放|画|展示)|(?:勿|停止|禁止)(?:放|画|展示|使用)/u
// A withdrawal or an excluded topic vetoes this utterance only. Do not
// treat an ambiguous double negative as new permission to draw. A fresh
// public mention can still supply its own subject.
const compact = text => /[\s\p{Cf}]/u.test(text) ? text.replace(/[\s\p{Cf}]/gu,'') : text
const retract = /撤[掉下除去走]|划[掉去]|移出(?:屏幕|画面|画布|舞台)|(?:[删拿去]掉|移除|剔除|删除|隐藏|屏蔽|清除)(?:一下|吧)?(?:[。！!；;]|$)/u
const suppressArt = /(?:隐藏|屏蔽|删除|移除|停止|取消|暂停|关[闭掉])[^。！？；,，]{0,12}(?:配图|图[片像示]|插图|画[面布]|展[示出]|显[示现]|演示|上屏|投屏)/u
const removal = /(?:请|帮我|麻烦|先|暂时|(?:把|将)[^。！？；,，]{1,16})(?:再|先|暂时)?(?:[拿去]掉|删[除去掉]|移除|剔除|隐藏(?!式|着|的|在)|屏蔽(?!线|层|罩|电缆)|清除|略过|跳过)|(?:^|[。！？；,，])(?:[拿去]掉|删[除去掉]|移除|剔除|隐藏(?!式|着|的|在)|屏蔽(?!线|层|罩|电缆)|清除|略过|跳过)[^。！？；,，]{1,18}(?:[。！？；]|$)/u
const exclude = /(?:不|未|没(?:有)?|无须|无需|勿|(?<![特区分个])别)(?:会|用|必|要|可|想|需要|打算|准备|继续)?再?(?:涉及|讨论|考虑|介绍|提[及到]|包含|包括|涵盖|谈[论及到]?|说到|讲(?:到|解)?|配图|演示|展示)|(?:与|跟|和|同)[^。！？；,，]{2,16}(?:无关|没(?:有)?(?:任何)?关系|不相[关干])/u

const simpleDenial = /没(?:有|曾)?(?:开过|用过|装过|见过|试过|摸过|碰过|尝过|坐过|接触过|买过|去过|骑过|拿过|玩过)|压根没|从没|根本没|没(?:坐|骑|乘|买|带|做|用|有|去|打算|看到)|并没|并非|不是(?:要|指|说|讲|用|去)/u
// For "not X, but Y", leave the positive half to the established
// correction parser. A bare denial must remain a literal text point.
const resolved = /(?:没|不是|并非)[^。！？!?]{1,22}[，,](?:我们?|大家|而是|是|只|在|其实|应该|改用|后来|但|结果|实际|换成|最后|转而|现在)/u
const measure = /(?:百分之|千分之|万分之)[零〇一二两三四五六七八九十百千万亿０-９0-9]|[０-９0-9][０-９0-9.,， ]*(?:元|块|公[斤里]|[千毫厘]?米|天|周|小时|分钟|秒|[％%]|人民币|美金|美元)|(?:[十百千万亿]|[一二两三四五六七八九])[百千万亿]*(?:元|美元|块钱|美金)/u
const charged = /诈骗|欺诈|被骗|骗(?:走|取|光)|虚开|出庭|应诉|诉讼|立案|伤者|重伤|受伤|(?<!敲|写|打|忙|快到|累到)冒(?:烟|火)|火苗|失火|灼伤|烫伤|着火|绊倒|跌倒|摔倒|砸伤|坠落|高空坠物|触电|溺水|车祸|被撞|险情|撤离|逃离|堤坝决口|决口|水位警戒|灾区|死伤|(?:病|猝|不幸|意外|身|离|遇害|过劳)(?:逝|亡|故|世|死)|临终|去世|殡仪|遗体|遗书|告别(?:亲|家|朋|爱人|生命)|哭了|泪流|悲伤|丧亲|祭奠|默哀|失去(?:了)?(?:亲|家人|朋友|孩子|父|母|工作)|求救|救命|救灾|火场|火警|警情|警方|民警|嫌疑|传唤|笔录|法庭|法院|作证|诈骗|被骗|威胁|凶手|性侵|侵害|欺凌|虐待|殴打|挟持|寻人|被困|涉案|失火|起火|脱险|逃生|下药|下了药|投毒|中毒|煤气|燃气|漏电|触电|溺水|落水|抽筋|呼救|昏迷|休克|昏倒|晕倒|晕厥|倒地|心梗|心脏|脑梗|晕眩|眩晕|晕车|喘不过气|窒息|压在.{0,7}下|缺氧|摔倒|重伤|骨折|出血|受伤|头撞|撞到|急刹|刹不住|打滑|湿滑|滑倒|滑坡|坠落|坍塌|塌方|爆炸|[车船]祸|危险|事故|医[院生疗护]|确诊|过敏|急救|自杀|自伤|罹患|哀痛|忧郁|痛苦|失恋|濒危|遇难|发烧|暴雨预警|(?:车|大巴|客运|司机|货运|高速|路口|前面|车辆|驾驶|骑行).{0,10}翻车/u
const report = /投诉|检举|举报|核查|调查|立案|纪律|追究|谈论|书名|来源|出处|证人|罚款|绩效考核|条例|引述|引号|转述|引用|告诉我|跟我说|他说|她说|据说|原话|原文|比如|举个例子|逐字|这个梗|开玩笑说|不要学|不代表|意思是|词义|名叫|读作|台词|扮演|解读|讲解|探讨|概念|定义|区别|调查|问卷|统计|流程|纪录片|新闻|汇报|通报|研究|报告|案例|科普|条例|规则|决议|给大家看|测(?:量|过|定)|「|」|[“”"《》]/u
const otherPerson = /我(?:的)?(?:朋友|同学|室友|父母|兄弟|姐妹|家人|孩子|学生|同事|队友|伙伴|校|司|方|厂|国|院|们(?:公司|学校|队|班|全体|门店))|自我|忘我|(?:身边|旁边|面前|旁边的)?(?:(?<![吉其])他(?:们)?|[她它]们?|演员|同事|同学|同桌|邻居|弟弟|妹妹|哥哥|姐姐|家人|父亲|母亲|爷爷|奶奶|外婆|姥姥|客人|访客|嘉宾|小孩|孩子|宝宝|猫咪|狗狗|师傅|师生|队员|网友|顾客|观众|同伴|同学们|主持人|老师|领导|老板|用户)(?:今天|昨天|明天|平时|最近|刚才|总是|老是|曾经|偷偷|都|正|自己|一直|当场|又|也|已经|突然|真|被|一|有|还|居然|好|在|吓|急|打|弹|躲|睡|脸|频|累|[，,。！! ]|$)|(?:(?<!一)看到|发现|看见|目睹|站在|盯着|观察|记录|拍到|提醒我|给我做|我们看到|看着|拍下)/u
const joke = /哈哈|嘿嘿|笑死|笑出|笑疯|好家伙|真的服|离谱|破防|人麻了|绷不住|前排吃瓜|开个玩笑|忍不住笑|搞笑|自嘲|加个鸡腿|为自己干杯|奖励自己|犒劳自己|敬自己一杯|辛苦自己了|给自己鼓掌|脚趾(?:头)?.{0,5}(?:跑步|抠)|暂时下线|真是绝了|[啦咯哇呀][！!。，,～~]|认输啦|[笑泪]点|居然又/u
const playfulMetaphor = /被(?:窝|床)封印|被(?:床|被窝)绑架|(?:宅|瘫|懒|躺)成土豆|灵魂.{0,6}(?:下班|出窍)|脑(?:子|袋|瓜).{0,3}(?:打结|掉线|卡壳|罢工)|(?:大脑|脑子).{0,3}(?:缓冲|加载)|(?:键盘|打字).{0,6}(?:冒烟|冒火|火星)|忙成|拖延症又犯|眼皮.{0,5}罢工|靠咖啡(?:续命|续航)|踩点大师|通知.{0,4}炸了|开到爆|一心[八十]用|画大饼|摸(?:个|一会儿?|会儿?)?鱼|消息.{0,4}炸了|(?:手机|电话|通知).{0,4}(?:响炸|响疯|吵翻)|石沉大海|憋笑失败|修好一个又坏一个|前排吃瓜|蹲[个一]后续|极限踩点/u
const literalAction = /(?:把|将|让)[^，。！？]{1,12}(?:躺平|拉平|放平|摆平)|躺平.{0,3}(?:放|摆|搁|塞|推进|拼装)|加油(?:站|机|枪|口|卡|费)|(?:排队|进站|汽油|燃油|柴油|加满|油箱).{0,5}加油|加油.{0,4}(?:车辆|油箱|汽车)|炸鸡|鸡腿|(?:网站|应用|页面|文件|资源|网络|图片|网页|视频|软件|系统|程序|数据|进度条).{0,8}(?:加载|缓冲)|摸鱼(?:塘|网|虾)|心率|测量|缠在一起|小板凳.{0,4}(?:坐|搬|摆放)|提速|考核|面试结果|启动仪式/u

// Risk context carries only a veto. A factual object in a serious sentence
// remains eligible. Match medical initials as whole tokens across scripts.
const distress = /病[重倒痛逝故]|[患生得重]病|生了病|重症|监护室|猝死|噩耗|丧[事礼葬]|葬[仪礼]|服丧|出殡|死讯|亡故|[受被遇]害|骚扰|被盗|失窃|盗窃|抢[劫夺]|被抢|刑事|案发|报案|官司|庭审|开庭|灾民|灾后|避[险难]|逃难|安置[区点]|紧急[求救疏撤避]|出(?:了|大)?事(?:了|故|[。！；,，]|$)|(?:人身|生命|心理|精神|健康|安全)(?:危机|问题|损害|伤害)/u
const criticalCare = /(?<![a-z0-9])(?:[nepc]?icu|ccu|cpr)(?![a-z0-9])/iu
const soberTone = /严肃(?:点|一[点些]|场合|对待|起来|讨论|处理|话题)|(?:不(?:宜|准|许|要|用|适合|应该|[能可]|允许|是)?|没(?:有)?|别|勿|禁止|严禁)(?:再|继续|急着|画|加|搞|拿这[个事]?|跟我|在)?(?:开玩笑|说笑|玩梗|搞笑|逗乐|调侃|[讲说]笑话|闹了|表情包)/u
// Quoted first-person language, third-person pronouns with intervening
// adverbs, and demonstrations are not the speaker's own comic asides.
const indirect = /(?<![吉其])他|她|(?<![给替跟向帮])你|您|别人|有人|人家|有[个位](?:人|同学|网友|同事|朋友|观众)|(?:说|称|问|写|讲|表示|形容|评价|评论|转告)[的是]?(?:自己|我)|留言|模仿|转达|复述|照着念|造句|假设|假如|设想|万一/u

// A bereavement or dismissal is serious even without an accident or
// diagnosis. Require a person for dismissal and an event for 白事 so
// photo cropping and ordinary phrases such as 明白事情 stay neutral.
const loss = /(?:追思|悼念)(?:会|仪式)|守灵|灵堂|吊唁|扫墓|墓[园地前]|祭扫|告别式|忌[日辰]|(?:操?办(?:理)?|料理|置办|参加|家[里中]有)(?:了|完|过)?(?:一[件场桩次]|亲人的)?白事|(?:[我他她]们?|同事|员工|工人|朋友|亲人|家人)(?:刚刚?|已经?|今天|昨天|最近)?被(?:公司|单位|老板)?(?:裁(?:掉|了)?|辞退|解雇|开除)(?=[了，,。！!；;]|$)/u
// Bind an investigation to a real case, or a filing to an actual
// notice. Neither a profession nor a legal subject suffices alone.
const proceeding = /(?:公安(?:机关|局)?|警察|侦查员|办案人员)[^，。！？；,!?]{0,8}(?:侦[查办破]|调查|追查|查办|接手)[^，。！？；,!?]{0,5}(?:案件|案情|案子|[此本]案)|(?:案件|案子|[此本]案)[^，。！？；,!?]{0,5}(?:正在|已经?)(?:侦[查办]|调查|审理)|[这那]一?份(?:劳动)?仲裁(?:申请|通知|裁决|调解)?书|(?:收到|签收|送达|寄来|递交|提交)[^，。！？；,!?]{0,6}(?:传票|仲裁(?:书|申请|裁决|通知|调解))|(?:已经?|正在|[我他她]们?)申请了?(?:劳动)?仲裁/u
const legalExample = /课堂|教学|教材|讲义|普法|法[学律治]课|介绍|讲解|模[拟仿]|扮演|剧本|台词|样本|范本|范文|示例|模板|格式|示范|练习|举例|案例分析|如何|怎么/u

// Without a speaker pronoun, a person named in the claim can own the
// aside regardless of how many adverbs separate the role from the verb.
const namedPerson = /朋友|亲[友属戚]|长辈|家人|父母|([爸妈爷奶哥姐弟妹叔姨])\1|孩子|同[事学桌伴胞]|队友|室友|舍友|邻居|伙伴|同僚|学生|老师|师傅|网友|队员|员工|嘉宾|演员|观众|顾客|客户|访客|用户|领导|老板|主持人/u

export function artWithheld(item) {
  return !item || !!(item.hidden || item.removed || item.revoked || item.redacted || item.masked ||
    item.suppressed || item.private || item.withdrawn || item.partial || item.provisional ||
    item.draft || item.final === false || item.speakerReview || item.captionCheck || item.gapReview ||
    item.verifiedShort || item.public === false || item.visible === false ||
    item.allowed === false || item.allowArt === false)
}

export function sourceOnly(text) {
  return requiresText(text, false)
}
function requiresText(text, local) {
  if (!text) return false
  const compactText = compact(text)
  if (keepOriginal(compactText) || reserveDrawing(compactText)) return true
  if (retract.test(compactText) || suppressArt.test(compactText) ||
      removal.test(compactText) || exclude.test(compactText)) return true
  if (correction.test(text) || disavowedHandling(compactText) ||
      (!local && !resolved.test(text) && simpleDenial.test(text))) return true
  if (!evidence.test(text)) return false
  // Only the existing exact noun-contrast parser can reject a photograph
  // and identify an affirmative object. Never bypass an evidence request
  // in that positive clause, or use negative wording as a new art cue.
  const start = pictureOffset(text)
  return start <= 0 || evidence.test(text.slice(start))
}
export const numericPoint = text => measure.test(text)
export function seriousPoint(text) {
  if (typeof text !== 'string' || !text) return false
  const span = compact(text)
  return solemn.test(span) || charged.test(span) || distress.test(span) || soberTone.test(span) ||
    loss.test(span) || (proceeding.test(span) && !legalExample.test(span)) ||
    criticalCare.test(/[Ａ-Ｚａ-ｚ]/u.test(text) ? text.normalize('NFKC') : text)
}
export function blankDrawing(item, label = item.text || item.label) {
  if (artWithheld(item) || !label || item.paperBlank) return true
  // The compact map can shed a performance or an assigned actor before
  // selecting a pen. Carry its veto on this point while ownership is
  // still available. Do not pass a private source to the next point.
  // Only the matching physical action can use an empty print introduction.
  // The title alone can never release another drawing or an assigned actor.
  const printGesture = item.performance?.kind==='print' && sharedMoment(label)
  if (item.actorId || (item.performance && (artWithheld(item.performance) || momentBlocked(item,printGesture?.id)))) {
    const gesture = printGesture || sharedMoment(label)
    if ((gesture && isLiveGesture(gesture.id)) || propExchange(label) || sceneExchange(label)) return true
  }
  const detail = item.detail
  if (detail && (typeof detail !== 'string' || !detail.includes(label.replace(/[。！!.]+$/u,'')))) return true
  // Only an existing, self-owned spread can survive a local simple denial.
  // Do not lift any veto for a fallback, a different caption or an edit.
  const shot = item.performance
  const local = shot && item.role === 'claim' && item.id && item.text === label &&
    !item.actorId && !item.manual && !item.live && !item.paperProof && !item.image && !item.artSlot &&
    shot.kind === 'spread' && shot.action === 'introduce' && shot.id === item.id && shot.owner === item.id &&
    shot.source === label && shot.phrase === label && shot.label === shot.word && shot.accent === shot.word &&
    !shot.manual && !shot.live && !shot.cover && !shot.feeling && !shot.items?.length && !artWithheld(shot) &&
    localObjectAssertion(label, detail, shot)
  if (item.role === 'claim' && !item.paperProof && !item.paperSober && !item.actorId &&
      !item.manual && !item.live && !item.image && !item.artSlot && !item.poster &&
      (!item.penKey || item.penKey === 'missingEvidence') &&
      reasoningPhrase(label, detail) === 'missingEvidence') return false
  return !!((detail && requiresText(detail, local)) || requiresText(label, local))
}

// Veto only. The scene director must first prove a separate, balanced
// lead-in. Keep every whole-source prohibition and inspect the complete
// remainder again, including any words after the visible caption.
export function denialConfinedToLead(text, detail) {
  const start = detail?.indexOf(text)
  return start > 0 && simpleDenial.test(detail.slice(0, start)) &&
    !requiresText(detail, true) && !requiresText(detail.slice(start), false)
}

// Excerpts may trim a laugh from the start of a line. The complete
// published line can qualify its own first-person sentence. Do not inherit
// an aside from a neighbour, another clause, a question or a quotation.
function laughedIntroduction(label, detail) {
  if (!detail || typeof detail !== 'string' || !/^我(?!司|校|院|方|们(?!俩)|厂|国)/u.test(label)) return false
  const body = label.replace(/[。！!]+$/u, '')
  if (/[，,；;:：。！？?!"‘’…\n]/u.test(body)) return false
  const start = /^(?:哈{2,6}|嘿{2,5}|嘻{2,5})[，,、 \t]+/u.exec(detail)
  return !!start && detail.slice(start[0].length).replace(/[。！!]+$/u, '') === body
}

export function personalAside(label, context, detail, matchedSpeechJoke = false) {
  if (seriousPoint(context) || report.test(context) || otherPerson.test(context) || indirect.test(compact(context))) return false
  if (!label.includes('我') && namedPerson.test(context)) return false
  if (literalAction.test(context) && !/(?:给自己加个鸡腿|前排吃瓜)/u.test(context)) return false
  // A self-contained joke about one's own delivery. Real corrections,
  // an endorsement and a mention of someone else are not a punchline.
  const self = label.replace(/[。！!]+$/u,'')
  if (matchedSpeechJoke && (!detail || typeof detail === 'string' && detail.replace(/[。！!]+$/u,'') === self) &&
      /^我[^，,。！!？?；;、“”「」]{0,17}(?:跑题了?|扯远了|复读机了?|话匣子[^，,。]{0,6}不上了|卖了?个关子|牛(?:皮)?吹大了|自己(?:都|给)?绕(?:晕|糊涂了|进去了?)|自己挖(?:了个大?)?坑了?)$/u.test(self)) return true
  // A first-person pronoun alone is not permission to clown about an
  // observer, a bystander, or an ordinary object. Require an actual aside.
  if (playfulMetaphor.test(label) || joke.test(label) || laughedIntroduction(label, detail) ||
      /^我(?:一下|又)?没忍住就?笑(?:出了声|了出来|了)$/u.test(label)) return true
  if (!/(?:^|[，,、。！!\s])(?:这次|今天|今晚|今早|明天|昨天|一早|现在|结果|刚才|后来|其实|当时|突然|连)?我(?!方|司|校|厂|国|院|们全体)|(?:把我|为我|轮到我|害我|让我|换我|看我|就我|给自己|我自己)/u.test(label)) return false
  return /(?:(?:光标|鼠标指针)(?:长了?腿|跟我捉迷藏)|被(?:窝|床)|工位|灵魂|膝盖|突然忘词|犯迷糊|走神|尴尬|害羞|傻眼|头大|心里慌|慌了|吃瓜|躺平|翻车|搞砸|弄反|打结|石化|得意|顿悟|吓一跳|灵光一闪|想通|假装|装作|表面(?:平静|淡定)|小丑|困得|困成|累趴|打瞌睡|又卡|犯困|被问住|问住了|累坏|忙得|手忙脚乱|忙不过来|松了口气|松弛|放松一下|拖延|眼花缭乱|脑袋|脑子|空气吉他|原地|下班|忍俊不禁|干笑|尬笑|纠结|一头雾水|心花怒放|骄傲|乐开花|我笑|发呆|兴奋|狂喜|笑起来|好开心|太好|喜出望外|笑得|摊手|开心到|心动|小鹿乱撞|鼓掌|鼓起勇气|跳起来)/u.test(label)
}

// The next public sentences can still be talking about a danger or a
// photo even when the director has moved them to another excerpt. Only
// booleans survive projection. An explicit change of topic starts afresh.
// A quoted, questioned or negated change of topic is not a reset. Require
// an affirmative transition at a clause boundary, not a substring match.
const nextTopic = /(?:^|[，,。！!；;])(?:好[的了]?|那[么就]?|接下来|接着|下面|然后|现在|我们|我|咱们|大家|让|就|来|再|先|进入|开始|还有|这是|这[件个](?:事|话题|问题)|是){0,5}(?:换(?:一?个|一下|下)?(?:话题|主题)|说回(?!头)|另(?:一|外一)个话题|跳到下(?:一)?节|下一章|话题转到|[说聊]点轻松的|[讲说]个笑话|不谈这个了)/u
const uncertainShift = /[?？“”「」『』"《》]|假[如设]|要不要|是否|是不是|能否|提议|建议|转述|引用|复述|原话|台词|书名|标题|题目|[说讲问](?:道|了)?[，,:：]|吗(?:[。！!]|$)/u
const switchesTopic = text => typeof text === 'string' &&
  nextTopic.test(compact(text)) && !uncertainShift.test(text)
const photoLead = /(?:接下来|下面|再看|这|给大家看|看一下|展示).{0,12}(?:几张|一组|一系列|以下).{0,12}(?:照片|实拍|视频|原图|现场|证物|截图)|(?:请看|下面|这里|现在|这张).{0,14}(?:现场照片|实拍图|监控录像|原始照片|原件)/u
// Only a complete instruction to retain specific source media can put
// following points into proof mode. Keep filenames, settings, quoted
// commands and requests to preserve a picture's attributes local.
const original = /^(?:(?:刚才|之前|刚刚)的?|我们?的)?(?:(?:这|那|该)?[一几]?[张幅组段些份])?(?:(?:拍摄|现场|实拍)?原(?:[图件片]|照片|相片)|原始图|(?:原始|现场|(?:现场)?实拍)的?(?:照片|相片|图片|图像|视频|影像|录像|素材))$/u
const specificPhoto = /^[这那][一几]?[张幅组些](?:照片|相片|图片)$/u
function keepOriginal(span) {
  if (!/[留用替换]|重画|改成|[要别]动/u.test(span) || uncertainShift.test(span) ||
      /如果|如何|怎么|转告|询问|讨论|写着|写道|教程|菜单|按钮|不要保留|不用保留/u.test(span)) return false
  return span.split(/[，,。！!；;]/u).some((clause,index)=>{
    if (index && !/^(?:请|麻烦|帮我)/u.test(clause)) return false
    const phrase = clause.replace(/^(?:本场|这次|接下来|下面)?(?:麻烦你?|请|帮我)?(?:先|直接|原样|给我|让我){0,2}/u,'')
      .replace(/(?:就行|就好|即可|吧)$/u,'')
    const front = /^(保留|留着|留下|沿用|使用|用|(?:不要|别)(?:替换|重画|动))(.{1,16})$/u.exec(phrase)
    if (front && (original.test(front[2]) || !front[1].endsWith('用') && specificPhoto.test(front[2]))) return true
    const back = /^(?:把|将)?(.{1,16}?)(?:请|先|直接|原样|就){0,3}(?:保留(?:下来|好|着)?|留着|留下|(?:不要|别)(?:替换|换掉|重画|动|[改换]成插画)|用原件)$/u.exec(phrase)
    return !!back && (original.test(back[1]) || specificPhoto.test(back[1]))
  })
}
const proofLead = text => typeof text==='string' && (photoLead.test(text) || keepOriginal(compact(text)))
export function contextGuards(entries) {
  const guards = new Map()
  let serious = 0, proof = 0
  for (const item of entries) {
    if (!item.text || artWithheld(item)) continue
    const text = item.text
    if ((serious || proof) && switchesTopic(text) &&
        (!item.detail || item.detail === text || switchesTopic(item.detail))) serious = proof = 0
    if (seriousPoint(text) || seriousPoint(item.detail)) serious = 4
    if (proofLead(text) || proofLead(item.detail)) proof = 4
    if (serious || proof)
      guards.set(item.id,{ ...(serious > 0 && { paperSober:true }), ...(proof > 0 && { paperProof:true }) })
    serious = Math.max(serious-1,0)
    proof = Math.max(proof-1,0)
  }
  return guards
}
