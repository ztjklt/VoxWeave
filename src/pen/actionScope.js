import { exchangeScene, isPassedProp, sceneExchange } from './handPhrase.js'
import { interactionPhrase } from './recipientPhrase.js'
import kinship from './library/kinship.js'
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
import turningPoints from './library/turningPoints.js'
import { addressesGroup, socialTopic } from './gestureSpeech.js'
import { gestureFrame, gestureTransition, isLiveGesture } from './liveGesture.js'
import { sharedMoment, isSharedMoment, countedCast, momentCast, momentFrame, household } from './momentInSpeech.js'
import { motionFrame, motionPhrase, motionRole } from './motionPhrase.js'
import { observedChore } from './observedChore.js'
import { observedModifier, unsuitableSetting } from './performedDetail.js'

// An action with two people asserts more than a prop. Only upgrade a
// complete, literal action clause. A title, tutorial, software feature or
// hypothetical use must not lend its actors to a different public phrase.
const canopyLabels = new Set(kinship.find(([id])=>id==='sharedCanopy')[2].split(' '))
const sharedScenes = new Set(sideBySide.map(([id])=>id))
const practicalScenes = new Set(handsTogether.map(([id])=>id))
// The everyday pack lists complete actions, without inferred verb forms.
const pairedScenes = new Set(gesturePairs.map(([id])=>id))
const motionScenes = new Map(dailyMotion.map(([id,,words])=>[id,new Set(words.split(' '))]))
export const isMotionAction = (id,word) => motionScenes.has(id) || isSharedMoment(id,word)
const everydayScenes = new Set([...offHours,...smallChores,...gesturePairs,...openScenes,...dailyMotion,...sharedMoments,...liveGestures,...turningPoints,...cooperation,...handCloseUps].map(([id])=>id))
export const isEverydayAction = id => everydayScenes.has(id)
const mustWorkTogether = new Set(['atThePlans','measureEnds','seesawSwitch','tableLift'])
const hasRecipient = new Set(['handoutRipple','wrenchHandover','petalOffer'])
// A room, hall or area may be an online setting. A public address can
// be a direction rather than a report. Keep both off the live canvas.
const virtualRoom = /聊天|[语群私网]聊|直播|连麦|电竞|网游|手游|弹幕|频道|社交|论坛|(?:评论|留言|礼物|互动)区/u
const simulatedPlace = /[在到去进]\p{Script=Han}{0,4}(?:仿[生真]|机[械器]|全息|元宇宙|(?:增强|混合)现实|玩具|建模|数码|电子|手机|掌上|云[养游])/u
const audience = /大家|大伙|乘客/u
const observed = /了|正在|[昨前]天|刚[刚才]?|已经|上个?(?:月|周|星期)|曾经/u
const onBoard = /[上乘坐驾]车|在(?:小?[汽轿客]车|出租车|公交车|面包车|车[里内上]|[大中小]巴|副驾)/u
// The lap and shoulder belt in this drawing belongs to a road vehicle,
// not climbing equipment or a work harness. A virtual gift need not be
// a physical bouquet. Require the bundle or a named human recipient.
function everydayAction(id,lead,word) {
  if (simulatedPlace.test(lead) || /[无缺]\p{Script=Han}{1,3}的/u.test(lead)) return false
  // 大家 as a recipient is not the audience being given an instruction.
  const beforeRecipient = bookAction(id) ? lead.replace(/[帮给替]大家$/u,'') : lead
  if (audience.test(beforeRecipient) && !observed.test(lead+word)) return false
  // Going to do something or addressing a group may be an invitation,
  // not an observation. A definite action or time resolves that ambiguity.
  if (motionScenes.has(id)) {
    if (!observed.test(lead+word) && (/[去来]$/u.test(lead) ||
        /(?:同学|学生|朋友|老师|伙伴|师傅)们/u.test(lead) && !/围坐在/u.test(lead))) return false
    if (id==='catchBall' && /(?:篮|足|排|橄榄|羽毛|乒乓|棒|台|网|高尔夫)球/u.test(lead)) return false
    if (!motionScenes.get(id).has(word)) {
      const phrase = motionPhrase(word)
      if (phrase?.id!==id || phrase.word!==word) return false
    }
  }
  if (id==='windowGust' && /软件|程序|浏览器|界面|系统|线上|操作|桌面|屏幕|电脑|网页|网站|游戏|手机|终端|插件|菜单|应用|后台/u.test(lead)) return false
  if (id==='thirstyBloom' && /线上|网游|游戏|小程序|手机|花园软件|平台|线上农场|手游|云端/u.test(lead)) return false
  if (id==='tapeTrail' && /戏曲|京剧|演出|舞台|闭幕|戏班|唱戏|戏院|封箱戏|剧团|相声/u.test(lead)) return false
  if (id==='seatClick') return onBoard.test(lead) ||
    /乘客/u.test(lead) && !/在|[机船艇]/u.test(lead.replace('正在',''))
  if (id==='petalOffer') {
    if (/纪念(?:会|馆|仪式|活动|园|碑)/u.test(lead)) return false
    // Rooms can name a virtual gifting channel. Without the bundle
    // itself require a recipient and no ambiguous destination.
    if (!word.includes('束')) return !!recipient(lead) && !/[在去到进].+[房室间厅区站]/u.test(lead)
  }
  return true
}
// Parse roles by responsibility, trade or relationship only in literal
// workshop actions. A suffix like 员 or 长 alone does not identify a person.
// Colloquial possessives such as 他哥 are a single person. Parse the
// longest whole role first so “他哥哥” does not strand its final syllable.
const relative = /^[我你他她]们?[爸妈哥姐弟妹叔伯爷奶姥姑舅姨](?![爸妈哥姐弟妹叔伯爷奶姥姑舅姨])/u
const roleOwner = /^(?:[我你他她咱]们?[班组队]?的|(?:隔壁|旁边|身旁|现场|台[上下]|校?门[内外口]|[前后]排|同[组班队])的)/u
const roleCount = /^[这那有]?(?:[一两几三四五六七八九十]?[个位名]|一群)/u
const title = /^(?:[副大小]?[班队校院厂店馆站组团社工]长|(?:[班系]|车间|年级|教导)?主任|(?:任课|带队|指导|辅导|实习)?(?:老师|教师|助教|教练)|领队|主持人|选手|来宾|观众)/u
const trade = /^(?:(?:[学队组团营职成教店]|技术|维修|装配|辅导|教研|宣讲|监理|值班|(?:工作|维修|技术)人|(?:小组|团队)成)员|(?:[讲技导]|工程|设计|培训|摄影|机械|建筑)师|(?:维修|修理|检修|安装|装配|机修|木|电|钳|焊)工|[木铁石]匠|工人|助手|助理)/u
const peer = /^(?:同[桌伴学事]|[工队校室]友|[师学][兄弟姐妹长]|师傅|学徒|徒弟|(?:[新男女]|[中小大]学|高中|初中|毕业|实习|研究)生|(?:[父母][子女]|[兄姐][弟妹]|师徒)(?=俩))/u
function personAt(lead,practical) {
  const basic = (practical && relative.exec(lead)?.[0]) || participant.exec(lead)?.[0]
  if (!practical) {
    const pair = peer.exec(lead)?.[0]
    return pair && lead.startsWith('俩',pair.length) ? pair + '俩' : basic
  }
  const owner = roleOwner.exec(lead)?.[0] || ''
  const rest = lead.slice(owner.length)
  const count = roleCount.exec(rest)?.[0] || ''
  const noun = rest.slice(count.length)
  const role = (title.exec(noun) || trade.exec(noun) || peer.exec(noun))?.[0]
  const plural = role && /^(?:们俩?|俩)/u.exec(noun.slice(role.length))?.[0]
  const known = owner && participant.exec(rest)?.[0]
  const extended = role ? owner+count+role+(plural || '') : known && owner+known
  return extended && extended.length>(basic?.length || 0) ? extended : basic
}

// A close-up accepts a short role or a group qualified by its location.
// A surname or title suffix alone never establishes who did the action.
const dailyGestures = new Set(openScenes.map(([id])=>id))
const closeUps = new Set([...smallChores,...openScenes,...dailyMotion,...sharedMoments,...liveGestures,...turningPoints,...cooperation,...handCloseUps].map(([id])=>id))
// Some drawings show only an object in motion. A mechanical subject
// can support one of those, never an invented pair of hands or face.
const objectOnly = new Set(['windowGust','tapeTrail','thirstyBloom','stackCartons','paperCrunch','lensDetail','mapTable',
  'bookBundle','ragRipple','shelfSlide','labelPeel'])
const mechanical = /^(?:[一这那]台|[这那]个)?(?:机器人|机械臂)/u
const helper = /^(?:(?:我们|他们|她们)?第[一二三四五六七八九十]组的|(?:在场|在座|(?:过?来)?帮忙|路过|同组|前排|后排|(?:站|坐|蹲)?在(?:门[口前外]|窗[前边]|第一排|树下|台[上下]|走廊|教室里|楼[上下]))的)/u
const family = /^(?:[她他我你]们?的?)?(?:[那这有]?(?:[一两几]?[个位名]|一群))?(?:[大小]?(?:儿子|女儿|孙女|孙子|助手|助理)|清洁工|保洁员|保洁阿姨|志愿者|邻居)(?:们俩?|俩)?/u
const nearby = /^在(?:[窗阳]台|台阶|院子|门前|院内|屋[里外]|走廊|客厅|房间|厨房|树[下旁]|教室|操场边?|天台|楼梯|屋檐下)[里旁上边]?/u
const bookAction = id => id==='shelfSlide' || id==='bookBundle'
const helpWithBooks = /^(?:帮|给|替)(?:[我你他她]们?|大家|老师|同事|朋友|同学们?|邻居|队友|孩子们?)$/u
const wipeTool = /^(?:用|拿着?|抓着|握着)(?:[一这那]条|[一这那]块)?[干湿]?(?:抹布|毛巾|布)$/u
// A familiar form of address can be the actor in a literal, everyday
// gesture. A bare surname can also be a date, a verb or a place. Require
// a role or nickname marker and consume the whole remaining clause below.
const familyName = /^[王马李张刘陈杨黄赵吴周徐孙胡朱高林郭何罗郑梁谢宋唐许韩冯邓曹彭曾肖田董袁潘于蒋蔡余杜叶程魏苏吕丁任卢姚沈钟姜崔谭陆汪范金石廖贾夏韦傅方白邹孟熊秦邱江尹薛闫段雷侯龙史陶黎贺顾毛郝龚邵万钱戴严洪邢齐欧常乔武孔卫褚尤葛奚郎鲁昌俞廉岑倪汤滕殷卞安艾郁苗鲍代穆翟樊霍庄冉易闵舒景伍柴达施]/u
const addressRole = /^(?:老师|同学|师傅|助教|教授|主任|教练|队长|组长|医生|护士|师兄|师姐|工友|阿姨|叔叔)/u
// Standalone animal, colour and object readings are ambiguous with
// surname nicknames. A following role still disambiguates a surname.
const ambiguousNickname = /^[马牛虎熊龙白金石雷夏钟毛江钱曾于任方田高叶罗]/u
const shortAddress = /^[阿小][明华芳强杰伟刚丽玲霞敏燕涛鹏斌琳辉娜静婷慧平俊彬宇琪萍欣勇峰博亮娟颖凯豪瑞晨佳倩翔]/u
function addressedActor(lead) {
  if (familyName.test(lead)) {
    const role = addressRole.exec(lead.slice(1))
    if (role) return lead[0]+role[0]
  }
  if (shortAddress.test(lead)) return lead.slice(0,2)
  const surname = lead[1]
  if (/^[小老]/u.test(lead) && surname && familyName.test(surname) && !ambiguousNickname.test(surname))
    return lead.slice(0,2)
}

const homeChild = /^[我你他她]家(?:的)?(?:小朋友|孩子|小孩|儿子|女儿)/u
const motionActor = lead => homeChild.exec(lead)?.[0] || addressedActor(lead) || motionRole(lead)
function localPerson(lead,known) {
  const prefix = helper.exec(lead)?.[0] || ''
  const rest = lead.slice(prefix.length)
  let noun = family.exec(rest)?.[0] || ''
  if (prefix) {
    const group = personAt(rest,true)
    if (group && group.length>noun.length && !/^[你我他她咱]们?$/u.test(group)) noun = group
  }
  return noun && prefix.length+noun.length>(known?.length || 0) ? prefix+noun : known
}

// Expand the exact span, so the same wording is checked after layout.
const flower = /给(?:窗台|花架|阳台|客厅|屋[里外]|桌子?|院子?|花园|门[口外前]|走廊|庭院|花盆|天台)[上里旁边中前外下]?的?(?:[这那一两几]盆)?(?:花草|花儿?|盆栽|鲜花)浇(?:了浇|了|过)?水[。！.!]?$/u
const shelf = /把(?:[那这一]些|[那这一两几]本|一摞)?书(?:放到|放回|放在|摆在|搬到|摆到)(?:了)?(?:靠窗|靠墙|木制|旁边|门口|窗边|角落里|那边)的(?:书架|架子|书柜)上[。！.!]?$/u
const hello = /(?:挥手|招手|抬手)?(?:向|跟|冲|朝|对)(?:[你我他她咱]们?|大家|同事们?|邻居|小朋友们?)(?:挥(?:了挥|挥)?手|挥手打招呼|招(?:了招|招)?手|打了?个?招呼)[。！.!]?$/u
export function closeUpCue(label) {
  const practical = observedChore(label)
  if (practical) return practical
  const motion = motionPhrase(label) || sharedMoment(label)
  if (motion) return motion
  const plant = flower.exec(label)
  if (plant) return {id:'thirstyBloom',word:plant[0].replace(/[。！.!]$/u,'')}
  const books = shelf.exec(label)
  if (books) return {id:'shelfSlide',word:books[0].replace(/[。！.!]$/u,'')}
  const wave = hello.exec(label)
  if (wave && /招(?:了招|招)?手|挥|抬手/u.test(wave[0])) return {id:'helloSleeve',word:wave[0].replace(/[。！.!]$/u,'')}
}

// A separately expressed recipient never counts as a second worker.
// Consume the entire noun phrase, not a human-sounding suffix of a bot.
function recipient(lead) {
  const index = Math.max(lead.lastIndexOf('给'),lead.lastIndexOf('向'))
  if (index<0) return
  const name = lead.slice(index+1)
  if (name && personAt(name,true)===name) return { index }
}

// Require a concrete mounting point. A material can qualify a family of
// furniture or parts, but an arbitrary noun ending in 箱 or 架 is unsafe.
const mount = /(给|为|在)(?:[这那一][个张把块辆]|新|旧)?(?:(?:[木铁钢铝竹]|实木|木制|铁制|金属|铝合金|塑料|折叠|双层)[桌椅凳柜架箱盒板门框]子?|[桌椅柜凳架箱]子|门板|家具|[书餐课]桌|[书衣鞋橱]柜|[书货展支车]架|[桌椅柜]腿|[门窗]框|推车)(上)?$/u
function mountingPoint(lead) {
  const point = mount.exec(lead)
  if (point && (point[1]==='在')===!!point[2]) return point
}
// 桌面 alone can denote the operating system's desktop.
const surface = /[在往](?:[白黑]板|墙|纸|门)上$/u
const platform = /在(?:[舞讲擂]?台上|台前)$/u
// Planting, decorating, cleaning and repairs can be done alone. Offering
// someone a seat or a drink already names an interaction by its action.
const soloVariant = new Map([
  ['saplingPartners','onePlanter'], ['snowBuilders','oneSnow'], ['spokePump','onePump'],
  ['shoreCleanup','oneCleanup'], ['coupletSpotter','oneCouplet'],
])
const singleScenes = new Set(soloVariant.values())
const notAnAction = /[不没未勿请谁哪吗呢]|是否|怎么|为何|什么|一旦|要是|假如|假设|如果|计划|打算|准备|也许|可能|希望|想要|将要|取消|拒绝|禁止|撤回|撤销|放弃|假装|模仿|模拟|扮演|说|听到|听见|看到|看见|提到|讲解|讲述|讨论|口述|引述|命令|询问|报道|转述|节目|教程|教学|示范|广告|剧本|剧中|梦中|做梦|书名|题目|标题|台词|小说|课文|照片|视频|图片|海报|动画|屏幕|录音|网页|网上|游戏里|程序|软件|虚拟|各自|分别|分头|轮流/u
// A place or event can contain other words before its physical suffix.
// Reject reported, digital and pending settings before consuming that span.
const nonliteral = /假想|想象|设想|比喻|好比|好像|仿佛|比如|例如|举例|示例|演示|练习题|如何|引用|原话|原文|原句|故事|书[里中上]|漫画|卡通|电影|剧情|稿[子件]|文案|作文|课件|讲义|封面|字幕|台本|界面|窗口里|应用里|网站|网络|在线|线上|手机[上里]|游戏|直播间|页面|菜单|选项|按钮|[图文]档|图[画像案表]|投影|画[布面]|插画|模型|屏上|录像|剪辑/u
const pending = /[明后][早晨晚天年]|下一?个?(?:月|周|星期|礼拜|季度|学期|次)|待[办定]|提醒|记得|任务|安排|报名|预约|约[好了定]|决定|推迟|[延推]后|指[示派]|叮嘱|拜托|布置|通知|商量|提议|日程|清单|目标|预计|预定|估计|建议|原本|以为|据称|要求|负责|打卡|考虑|暂缓|将[在来于]|以后再|改天|等会|一会儿后|稍后|待会|想[去来]|等到|万一|或许/u
const separate = /各[个地去做处边]|分开|分散|依次|先后|[在到去](?:[这那]?[两几多三四五六七八九十])[个间条处家片座所段边]/u
const link = /^(?:然后|后来|接着|随后|于是|最后|起初|再后来|过了一会儿|现在|[这当那有]时(?:候)?|之前|之后|以前|从前|早先)/u
const date = /^(?:[0-9０-９〇零一二三四五六七八九]{4}年|[0-9０-９一二三四五六七八九十]{1,2}月)(?:[0-9０-９一二三四五六七八九十]{1,3}[日号])?|^(?:大年|正月)初[一二三四五六七八九十]/u
const time = /^(?:[今昨前那当]天|[今昨]晚|[今昨]早|[早清]晨|早上|[上中下]午|傍晚|晚上|[早晚]高峰|上次|刚才|[上这]个?月|[去今前]年|前几[天年]|[春夏秋冬][天季]|最近|(?:[上这]个?)?(?:周|星期|礼拜)(?:[一二三四五六日天末])?)/u
const weather = /^(?:的?(?:一场)?[大小阵]?[雨雪风](?:刚刚?|一)?停了?)/u
const event = /^(?:当|在)?(?:旅途中|(?:\p{Script=Han}{1,5}?(?:开始|结束|完成|开幕|闭幕|散场)|\p{Script=Han}{0,4}?(?:活动|比赛|工作|上工|收工|开工|完工|出发|出远?门|休息|训练|排练|演出|仪式|开场|旅行|运动|聚餐|[春秋]游|[课会操餐饭学班节假休年])|(?:刚?[上下等乘坐]车|(?:到|回到?)家|下[雪雨]|轮到[你我他她]们?|[返去回]程|去[赶买取接送逛]\p{Script=Han}{1,2}|从[店家屋校]里?出来)|[跑走散]完?步)(?:归来|回来)?(?:[以之]?[前后]|过后|期间|之际|那天|当天|的时候|那会儿?|时|途中)|\p{Script=Han}{1,4}会上)/u
const place = /^(?:(?:在|到了?|去了?|来到|走到|走进|回到|停在|站在|坐在|蹲在|路过)\p{Script=Han}{0,6}(?:路上|街头|门口|终点|起点|山顶|门前|门外|楼下|楼上|地铁|公交车?|车厢|站台|户外|室外|[车衣手水房隔物具]间|[校场园院厅站室馆店区村桥铺库地滩边岸街坡河山车堤棚道堂廊房巷屋角亭坪门路])|(?:在|回到)家)(?:附近|旁边|里面|外面|门口|中央|中间|尽头|子?[里内外上下边旁中头口])?/u
const participant = /^(?:(?:[我你他她]的?|隔壁的?|邻居家的?)?(?:(?:有|[这那])?(?:好?[一两几三四五六七八九十][个位名]|一群|[个位名]))?(?:[好小老]?朋友|小?伙伴|同伴|搭档|家长|老?同学|同事|孩子|学生|老师|队友|邻居|志愿者|家人|小孩|男孩|女孩|小伙子|老人|乘客|[伯叔舅姨姑][父母妈丈]|[大小][伯叔姨姑]|外[公婆]|姥爷|[父母]亲|阿姨|([爸妈哥姐弟妹叔伯爷奶姥姑舅姨])\1)(?:们俩?|俩)?|[我你他她咱](?:们(?:俩|[两几三四五六七八九十]个?人|[两几]个)?|俩)?|大家|大伙儿?|[两几三四五六七八九十]个?人)/u
const possessive = /^(?:所在|的|班级?|学校|单位|社团|公司|宿舍|部门|小组|家里?|身[前后旁])/u
const connector = /^(?:和|跟|与|同|带[着上]|陪着?)/u
const several = /俩|们|大家|大伙|一群|[两几三四五六七八九十][个位名人]/u
const solo = /^(?:独自(?:一人)?|一个人|一人|自己|单独|独个儿)/u
const together = /^(?:一起|一块儿?|一同|共同|合力|结伴|携手|两人)/u
const aspect = /^(?:刚[刚好]?|正(?=在)|正好|正?忙着|已经|早[已就]|曾经|常常|经常|往常|平时|有时|亲手|突然|当场|(?:默默|悄悄|认真|耐心|小心|慢慢|高兴)地?|又|也|都|就|只|主动|开始|(?:参加|玩)[了过]?|去|来|在|还|顺手|顺便|终于)/u

// A completed activity can stand alone before a comma. The event
// supplies time only. Its subject is never a participant in the action.
const indoorScene = /^(?:图书馆|档案室|办公室|工作室|教室|会议室|展厅|客厅|宿舍|食堂|家|房间|卧室|浴室|洗手间)[里内中]$/u
const shorePath = /^(?:沿着?|顺着|走到|站在)(?:河岸|江边|河滩|河边|岸边|湖边|海边|溪边)/u
const completed = /^(?:[跑走散]完步|[吃用]完[早午晚]?饭|[打踢投]完球|开完会|上完课|(?:比赛|训练|活动|演出|工作)结束)$/u

// A short pause often separates a time or a completed task from the
// people acting together. A setting cannot supply either participant.
const completedChore = /^(?:刚刚?|已经)?(?:(?:收拾|收|整理|洗|刷|擦|晾|叠|搬)完了?(?:碗筷|餐具|桌椅|行李|衣服|衣物|工具|书包|玩具|桌子|箱子|衣裳|碗|盘子)|[做吃]完了?[早中午晚]?饭|洗完了?[澡脸手]|(?:上|下)完课|开完会)(?:之?后)?$/u
function sharedSetting(segment, predicate) {
  if (completedChore.test(segment)) return true
  if (segment.startsWith('到了')) {
    const day = segment.slice(2)
    if (day && time.exec(day)?.[0] === day) return true
  }
  // 一到 can also set up an instruction. Require evidence of an actual
  // action in the second clause, independently of the journey.
  if (!/^(?:一|刚刚?)到/u.test(segment) || !observed.test(predicate)) return false
  const location = segment.slice(segment.indexOf('到'))
  return place.exec(location)?.[0] === location
}

// A spoken setting may omit 在 before a physical place and a locative.
const setting = /^(?:门[内外口]|楼[上下]|(?:[教宿]室|车间|[工营]地|会场|工坊|[展站]台)[里内外旁前后])/u
// Completed settings only. A preceding location can qualify the
// action, but cannot provide its subject or turn a plan into a report.
const trip = /^(?:(?:[上下]班|[上下]学|回[去家程]|返[程校家]|放学)(?:的)?路上|(?:一|刚刚?|才)(?:坐上|上|乘上)车)/u
function visitedPlace(text) {
  const match = /^(?:第[一二三四五六七八九十两0-9]{1,2}|[上这]一?)站(?:是|到了)([\p{Script=Han}]{1,7})$/u.exec(text)
  if (!match || /数字|虚拟|电子|网游|仿真|模拟|机器|人造|玩具|人工|想象|回忆|假想/u.test(text)) return false
  const located = '在' + match[1]
  return place.exec(located)?.[0] === located
}

// Keep the exact verb, tangible object and receiver together. The rest
// of the clause must still provide an independent human actor below.
const pairRole = /^(?:[房车店]主|房东|[租房旅顾来访]客|客人|主人|[领收]养人|球员|评委|[前后门警]卫|[前中]锋|[对帮]手|[校社护义园技员]工|经理|(?:管理|接待|服务)员|摄影(?:家|记者|爱好者))/u
export const handRole = lead =>
  /^(?:导游|游客|收银员|快递员|队员|队长|表[兄妹弟姐]|演员|领队|记者|编辑|观众|听众|摄影师|选手|搭档|同伴|主持人|志愿者|讲者)/u.exec(lead)?.[0]
// Retain the classifier: 两名球员 are two people, 一个小女孩 is
// one. A role suffix or the adjective 小 alone cannot establish a cast.
function gestureActor(lead) {
  const count = roleCount.exec(lead)?.[0] || ''
  const noun = lead.slice(count.length)
  const role = /^(?:小[男女]孩|(?:邮递|投递|配送)员)/u.exec(noun)?.[0] || (count && pairRole.exec(noun)?.[0])
  if (role) return count+role
}
const pairPerson = text => localPerson(text,personAt(text,true)) || pairRole.exec(text)?.[0]
export const onePerson = text => !!text && !several.test(text) && pairPerson(text)===text
export const gesturePerson = text => !!text && (onePerson(text) || addressedActor(text)===text)
// A work or craft can be the first half of a professional title. Only
// bind names already recognized as people, never an arbitrary suffix.
export function occupationSuffix(word,after) {
  const suffix = /^(?:[师员工家]|记者|爱好者)/u.exec(after)?.[0]
  if (suffix && /^\p{Script=Han}{2,4}$/u.test(word) && onePerson(word+suffix)) return suffix
}
const club = /^在\p{Script=Han}{1,3}社[里内]?/u
const standing = /^(?:站?起身来?|站了?起来)/u
// The directional complement in a completed rise belongs to the posture.
// The lead parser must still consume the whole posture after a real actor.
function pendingDirection(lead,scene,to) {
  return /[去来]$/u.test(lead) && !(to && exchangeScene(scene) && /起身?来$/u.test(lead))
}
const manner = /(?:亲手|亲自|(?:慢慢|小心(?:翼翼)?|轻轻|稳稳)地?)?/u
const keyItem = /(?:门|房门|车)?钥匙/u
const catItem = /(?:小猫咪?|猫咪)/u
const pour = /(?:倒|斟|续)(?:了(?:一?杯)?|一杯)?热?茶$/u
const keys = new RegExp('(?:(?:[这那]一?|一)[把串])?'+keyItem.source,'u')
const kitten = new RegExp('(?:(?:[这那]一?|一)只)?'+catItem.source,'u')
// A destination requires both a person and a compatible landing place.
// Keep the whole spoken span, including the manner and possessive.
function passTo(object,verb,where) {
  return new RegExp('把'+object.source+manner.source+verb.source+'了?(\\p{Script=Han}{1,7}?)'+
    (where ? '的?'+where.source : '')+'$','u')
}
const exchanges = [
  ['keyLoopPass', passTo(keys,/[递交还]给/u)],
  ['keyLoopPass', passTo(keys,/(?:[递交还]到|放[进到])/u,/(?:手[里中上心]|掌[心中])/u)],
  ['keyLoopPass', new RegExp('递给了?(\\p{Script=Han}{1,7}?)'+keys.source+'$','u')],
  ['teaRefill', new RegExp('[给为](\\p{Script=Han}{1,7}?)'+pour.source,'u')],
  ['kittenTransfer', passTo(kitten,/[递抱交]给/u)],
  ['kittenTransfer', passTo(kitten,/(?:[递交抱]到|[放抱]进)/u,/怀[里中]/u)],
  ['bouncePartner', /[给向朝](\p{Script=Han}{1,7}?)(?:(?:做|来|传)了)?(?:一?[个次记])?击地传球$/u],
  ['bouncePartner', /(?:击地把篮?球|把篮球击地)传给了?(\p{Script=Han}{1,7})$/u],
  ['bouncePartner', /(?:一[个次记])?击地传球[，,](\p{Script=Han}{1,7}?)接[住到]了$/u],
]
function pairedCue(label) {
  if (!/钥匙|猫|茶|击地/u.test(label)) return
  const clause = label.replace(/[。！.!]$/u,'')
  for (const [id,pattern] of exchanges) {
    const match = pattern.exec(clause)
    if (!match) continue
    const [word,to] = match
    if (gesturePerson(to)) return {id,word,to}
  }
  if (clause.includes('钥匙')) {
    const pair=spokenInteraction(clause)
    if (pair?.id==='keyLoopPass') return pair
  }
}

// Reserve room for a possible reply or outcome *before* a paragraph
// fills up. This predicate is about the spoken action only. It confers
// neither permission to illustrate nor evidence of a successful catch.
export function startsExchange(text) {
  if (typeof text !== 'string' || text.length > 31) return false
  const pair = pairedCue(text)
  return !!pair && !/^(?:你|他|她)$/u.test(pair.to) &&
    !/(?:手[心中里上]|掌[心中]|接[住到]了)$/u.test(pair.word) &&
    literalAction(pair.id, text, pair.word, text.indexOf(pair.word))
}

// A long transfer will not fit the short accent slot. Retain the whole
// spoken event for eligibility and return a literal span for typesetting
// only. A repeated event may be shown as text alone.
const focalPart = new Map([
  ['keyLoopPass',keyItem], ['kittenTransfer',catItem], ['teaRefill',pour],
  ['bouncePartner',/击地传球|篮球|击地(?=把球)/u],
])
export function longHandoff(text,key,word) {
  if (typeof text!=='string' || text.length<10 || text.length>40) return
  const pair = pairedCue(text)
  if (!pair || !/^\p{Script=Han}{9,31}$/u.test(pair.word) ||
      ((key || word) && (key!==pair.id || word!==pair.word))) return
  const at = text.indexOf(pair.word)
  if (!literalAction(pair.id,text,pair.word,at)) return
  const part = focalPart.get(pair.id)?.exec(pair.word)
  if (part) return {...pair,at,accent:part[0],start:at+part.index}
}

// A recipient between verb and object is part of the exact public span.
// Do not add a free-standing object keyword to the spoken catalog.
export function handoffCue(label) {
  if (typeof label !== 'string' || label.length > 40) return
  const paired = pairedCue(label)
  if (paired || !label.includes('给')) return paired
  const match = /([递送]给)(\p{Script=Han}{1,6}?)(一束鲜?花|(?:一把)?扳手)[了啦呀啊]?[。！.!]?$/u.exec(label)
  if (!match) return
  const [, verb, to, item] = match
  if (personAt(to, true) !== to || (item.endsWith('扳手') && verb !== '递给')) return
  return { id: item.endsWith('扳手') ? 'wrenchHandover' : 'petalOffer', word: verb + to + item, to, item }
}
function frameAt(lead,practical,gesture) {
  const timeFrame = link.exec(lead) || date.exec(lead) || time.exec(lead) || weather.exec(lead)
  if (timeFrame) return timeFrame
  if (gesture) return gestureFrame(lead) || trip.exec(lead) || setting.exec(lead)
  return event.exec(lead) || (practical && trip.exec(lead)) || place.exec(lead) || (practical && setting.exec(lead))
}

// A short fronted location can omit 在, but never the person who acted.
// Use the same physical-place grammar and leave the full actor to the loop.
const localBuilding = /^(?:\p{Script=Han}?[房厅堂园店铺馆校院]|[仓车货冷]库)[里内]$/u
function frontedPlace(lead, practical) {
  const span = /^\p{Script=Han}{1,3}[里内]/u.exec(lead)
  if (!span || virtualRoom.test(lead) || simulatedPlace.test('在'+lead)) return
  const where = '在' + span[0]
  if (!indoorScene.test(span[0]) && setting.exec(span[0])?.[0] !== span[0] &&
      nearby.exec(where)?.[0] !== where && !localBuilding.test(span[0])) return
  if (place.exec(where)?.[0] !== where || !personAt(lead.slice(span[0].length),practical)) return
  return span
}

// Consume a bounded, ordered lead-in. Unknown material anywhere before
// the verb vetoes the whole interpretation. Place names, dates and an
// earlier comma-delimited event never supply an actor for the next clause.
function actionScope(text,word,at,requireActor=false,scene,to) {
  if (typeof text!=='string' || typeof word!=='string' || !word || !Number.isInteger(at) ||
      at<0 || at>26 || !text.startsWith(word,at) ||
      at!==text.indexOf(word) || at!==text.lastIndexOf(word) ||
      !/^(?:了|啦|呀|啊)?[。！.!]?$/u.test(text.slice(at+word.length))) return
  let lead = text.slice(0,at)
  const soloInSource = /独自|自己|单独|一个人|一人/u.test(lead)
  if (notAnAction.test(lead) || nonliteral.test(lead) || pending.test(lead) || separate.test(lead) || unsuitableSetting(lead) ||
      /[^\p{Script=Han}0-9０-９，,]/u.test(lead)) return
  // An unqualified second-person direction is usually an instruction.
  if (/(?:^|[，,])你们?去/u.test(lead) && !/[了过]|曾经|刚才|已经/u.test(text)) return
  const motion = isMotionAction(scene)
  const shared = isSharedMoment(scene)
  const counted = countedCast(scene)
  const carried = isPassedProp(scene) || (to && exchangeScene(scene))
  const gesture = isLiveGesture(scene) || carried
  if (gesture && (/预告|严肃|助手|智能体|预演|排练|演练|隔空|自动|连线/u.test(lead) || pendingDirection(lead,scene,to))) return
  const parts = lead.split(/[，,]/u)
  if (parts.length>3) return
  lead = parts.pop()
  for (const segment of parts) {
    if (!segment) return
    // A pause can split an aspect marker from an observed action.
    // It cannot turn an isolated intention or an unparsed phrase into one.
    if (motion && observed.test(segment) && aspect.exec(segment)?.[0]===segment) continue
    if (shared && sharedSetting(segment,lead+text.slice(at))) continue
    if (dailyGestures.has(scene) && indoorScene.test(segment)) continue
    if (scene === 'dryTresses' && /^(?:刚刚?|已经)?洗完(?:澡|头发?|脸)(?:之?后)?$/u.test(segment)) continue
    if (completed.test(segment) || (closeUps.has(scene) && /^(?:散场|开幕|闭幕|谢幕|放学|收工|完工)后$/u.test(segment)) || (requireActor && !gesture && visitedPlace(segment))) continue
    let rest = segment
    for (let i=0;i<3 && rest;i++) {
      const frame = (shared && momentFrame(scene,rest)) || (motion && motionFrame(rest)) ||
        frameAt(rest,requireActor,gesture) || (to && club.exec(rest))
      if (!frame) return
      rest = rest.slice(frame[0].length)
    }
    if (rest) return
  }
  const close = closeUps.has(scene)
  let actor, joined, alone=false, joint=together.test(word)
  for (let i=0;i<8 && lead;i++) {
    const known = (to || shared) ? pairPerson(lead) : personAt(lead,requireActor)
    const machine = objectOnly.has(scene) && mechanical.exec(lead)?.[0]
    const numbered = counted && /^[我你他她咱]们?(?:仨|[三四]个(?!人))/u.exec(lead)?.[0]
    const person = machine || numbered || (carried && handRole(lead)) || (gesture && gestureActor(lead)) ||
      (shared && household(lead)) || (motion && motionActor(lead)) ||
      (close ? localPerson(lead,known) : known) ||
      (requireActor && addressedActor(lead))
    const linkTo = connector.exec(lead)?.[0]
    // An explicit conjunction may name an existing occupational role.
    // A possessor or a role suffix alone still cannot create a partner.
    let partner = linkTo && actor && (personAt(lead.slice(linkTo.length),requireActor || /^[和跟与]$/u.test(linkTo)) ||
      (gesture && gestureActor(lead.slice(linkTo.length))) ||
      (motion && motionActor(lead.slice(linkTo.length))) || (shared && pairPerson(lead.slice(linkTo.length))))
    const one = solo.exec(lead)
    const many = together.exec(lead)
    // The person walking the dog must already be known. A companion
    // followed by a real destination does not supply the action.
    const companion = actor && scene === 'leashBounce' &&
      /^先?(?:牵|带)着(?:小[\p{Script=Han}]{1,2}|([\p{Script=Han}])\1)(?=去|到|在)/u.exec(lead)
    if (companion) {
      lead = lead.slice(companion[0].length)
      if (place.exec(lead)?.[0] !== lead) return
    } else if (partner && actor && !joined) {
      if (shared && !/^[和跟与同]$/u.test(linkTo)) return
      // In e.g. 和朋友俩人, 俩人 counts the complete joined pair.
      // Never strip a plural from a standalone third party.
      const suffix = lead.slice(linkTo.length+partner.length)
      if (gesture && !counted && partner.endsWith('俩') && suffix.startsWith('人') &&
          onePerson(partner.slice(0,-1))) partner = partner.slice(0,-1)
      if (actor===partner || (motion && !counted && (several.test(actor) || several.test(partner)))) return
      joined = partner
      joint = true
      lead = lead.slice(linkTo.length+partner.length)
      if (gesture && !counted) lead = lead.replace(/^(?:两个人|俩人)/u,'')
      if (possessive.test(lead)) return
    } else if (person && !actor) {
      actor = person
      lead = lead.slice(actor.length)
      if (possessive.test(lead)) return
    } else if (one) {
      alone = true
      lead = lead.slice(one[0].length)
    } else if (many) {
      joint = true
      lead = lead.slice(many[0].length)
    } else {
      const detail = close && ((scene === 'mapTable' && /^(?:在|往)(?:桌子?|书桌|餐桌|茶几|地板|地)上/u.exec(lead)) ||
        (scene === 'stoneSkips' && shorePath.exec(lead)) ||
        nearby.exec(lead) || (actor && /^(?:先|正(?=拿|用|握|抓))/u.exec(lead)) ||
        (actor && bookAction(scene) && helpWithBooks.exec(lead)) ||
        (actor && scene==='clothSweep' && wipeTool.exec(lead)))
      const posture = to && (club.exec(lead) || (actor && standing.exec(lead)))
      // A physical departure can qualify an already named giver. 从 in
      // a catch stays in the predicate, with its own named counterparty.
      const departure = actor && to && exchangeScene(scene) && /^从.{1,2}出来/u.test(lead) && event.exec(lead)
      const turn = gesture && actor && gestureTransition(scene,lead)
      const frame = detail || posture || departure || turn || (shared && momentFrame(scene,lead,actor)) ||
        (motion && motionFrame(lead)) || frameAt(lead,requireActor,gesture) ||
        (!gesture && !i && frontedPlace(lead,requireActor)) || aspect.exec(lead) ||
        (actor && !mechanical.test(actor) && observedModifier(text,actor,lead)) || (requireActor && /^正$/u.exec(lead))
      if (!frame) return
      lead = lead.slice(frame[0].length)
    }
  }
  const group = joint || (actor && several.test(requireActor ? actor.replace(roleOwner,'') : actor))
  if (lead || (soloInSource && !alone) || (alone && group)) return
  // Together / alone describes how, not who. A bare second-person
  // clause can be a direction. 过 in 递过 is ambiguous on its own.
  if (requireActor && (!actor || (/^你/u.test(actor) &&
      !/了|刚才|刚刚|[昨前]天|已经|正在|曾经/u.test(text)))) return
  // These compositions show a pair lifting one object or a close-up
  // of one action. Don't illustrate a different explicit headcount.
  if (shared && !momentCast(scene,actor,joined,joint)) return
  if (!shared && motion && actor && (/一群|[几三四五六七八九十][个位名人]/u.test(actor) ||
      (scene!=='tableLift' && (joined || /俩|两[个位名人]/u.test(actor))))) return
  if (scene==='tableLift' && !joined && !several.test(actor)) return
  // 接过…递给…的 describes this exchange only if the receiver agrees.
  const receiver = to && /[接拿]了?过.+给([我你他她])的/u.exec(word)
  if (receiver && receiver[1]!==actor) return
  // Repeating the speaker as the recipient does not establish a partner.
  if (scene==='helloSleeve' && !group && /^(?:我|你)$/u.test(actor) &&
    /[向跟冲朝对]([我你])(?!们)/u.exec(word)?.[1]===actor) return
  const delivery = requireActor && hasRecipient.has(scene) && handoffCue(word)
  // Only a full direct delivery can use the catalog's third-person
  // reading. A nested offer in a catch cannot establish two identities.
  const target = to || delivery?.to
  if (target && target===actor &&
      !(delivery?.word===word && delivery.to===target && /^[他她]们?$/u.test(actor))) return
  if (!target && !group && actor==='我' && (requireActor ? /[给向]我(?!的)/u : /[帮给]我/u).test(word)) return
  // A collective may offer something to one named person in a shared
  // scene. Never reinterpret a joined pair, a count or a catch this way.
  if (to && sharedScenes.has(scene) && exchangeScene(scene) && !joint &&
      /^(?:大家|大伙儿?)$/u.test(actor) && spokenInteraction(word)?.word===word) return 'collective'
  return alone?'alone':group?'group':actor?'single':'bare'
}

// This describes the expressed agents, not recipients or identities.
// A caller still has to check publication, tone and the exact source.
export function actionParticipants(text,word,at=typeof text==='string'?text.indexOf(word):-1) {
  const role = actionScope(text,word,at)
  return role==='group'?'group':role==='single'||role==='alone'?'single':'unknown'
}

// A recognizer may return two completed sentences together. Only a
// self-contained physical setup can precede a new handoff. Treat the
// whole first clause as a veto unless its actor, action and object parse.
// Never use the first actor for a missing participant in the second.
const physicalSetup = /^(?:今天|刚才|刚刚|已经|一起|刚|在|正在|又|先|去){0,2}(?:打开|关上|收起|收拾|整理|带来|拿出|拿来|拿起|放下|放好|放回|看完|查看|看|核对|找到?|搬开|摆好|推开|擦完|擦干净|翻开)了?(?:[这那一][本张个把件份只扇条支])?(?:(?:购物|电子|信用卡|消费)?[账帐]单|小票|收据|发票|车票|门票|房门|大门|门窗|窗户|门|书包|背包|雨伞|行李箱|书架|桌子|椅子|柜子|笔记本|课本|水杯|箱子|盒子|篮子|衣服|外套|书桌)$/u
function precedingSetup(lead) {
  if (!lead || lead.length > 22 || notAnAction.test(lead) || nonliteral.test(lead) ||
      pending.test(lead) || separate.test(lead)) return false
  const actor = personAt(lead,true)
  return !!actor && physicalSetup.test(lead.slice(actor.length))
}

export function afterPhysicalSetup(label, detail, cue) {
  if (!pairedScenes.has(cue?.id) || !detail || !label) return false
  const source = detail.replace(/[。！!.]$/u,'')
  const tail = '。' + label.replace(/[。！!.]$/u,'')
  return source.endsWith(tail) && precedingSetup(source.slice(0,-tail.length))
}

// Extra word forms must describe a complete, observed event in the
// visible clause. A classifier or a recipient is never its actor.
export function spokenInteraction(label) {
  return interactionPhrase(label,gesturePerson)
}

// An intended or quoted action cannot donate a tool or a participant
// to the automatic noun fallback. A standalone object has no such cue.
function unasserted(lead) {
  return notAnAction.test(lead) || nonliteral.test(lead) || pending.test(lead) ||
    /预告|演练|排练|正要|想|应该|要去/u.test(lead)
}
export function unassertedGesture(text,word) {
  const at = text.indexOf(word)
  return at<0 || unasserted(text.slice(0,at))
}

function counterpart(id,to) {
  if (addressesGroup(id,to) || (isLiveGesture(id) && to==='对方')) return true
  return onePerson(to) || motionActor(to)===to ||
    (isLiveGesture(id) && !several.test(to) && gestureActor(to)===to)
}

export function confirmedAction(text,{id,word,to}) {
  const at=text.indexOf(word)
  if (at<=0 || at!==text.lastIndexOf(word)) return false
  const lead=text.slice(0,at)
  if (virtualRoom.test(lead) || simulatedPlace.test(lead) ||
      /助手|智能体|程序|仿生|预告|严肃/u.test(lead) || /助手|智能体/u.test(to || '') ||
      /(?:远程|连线|隔空|遥控|数字|网课|网校|网盘|云端|电子|桌面软件|机器|自动|仿真)/u.test(lead) ||
      (pendingDirection(lead,id,to) && !observed.test(text))) return false
  if (!to && (everydayScenes.has(id) || practicalScenes.has(id))) return literalAction(id,text,word,at)
  if (to && (isPassedProp(id) || exchangeScene(id)) &&
      !gesturePerson(to) && handRole(to)!==to && to!=='对方') return false
  const role=actionScope(text,word,at,true,id,to)
  return to ? role==='single' || role==='collective' : !!role
}

export function literalAction(id,text,word,at) {
  // A topic can be discussed. Its catalog tag still cannot restore
  // an explicitly denied, remote or reported interaction.
  if (socialTopic(id,word)) {
    if (typeof text!=='string' || at<0 || !text.startsWith(word,at)) return false
    const lead = text.slice(0,at)
    return !virtualRoom.test(lead) && !unasserted(lead.replace(/讨论$/u,''))
  }
  // Preserve standalone shelf phrases. In a sentence, even the same
  // canopy words need two participants and a complete visible action.
  if (id==='sharedCanopy' && at===0 && canopyLabels.has(word) &&
      typeof text==='string' && text.replace(/[。！.!]$/u,'')===word) return true
  // The exchange parser accepts one clause. Let the pair guard below
  // validate a preceding sentence before parsing the current one alone.
  if (at>0 && exchangeScene(id) && typeof text==='string' &&
      !(pairedScenes.has(id) && text.slice(0,at).includes('。'))) {
    const exchange = sceneExchange(text)
    if (exchange?.id===id && exchange.word===word) return at===text.indexOf(word) && confirmedAction(text,exchange)
  }
  if (practicalScenes.has(id) || everydayScenes.has(id) || isLiveGesture(id,word)) {
    // The verb on a card is not a statement that it happened. Require
    // a subject in this clause, and joint action for two active workers.
    if (typeof text!=='string' || !word || at!==text.indexOf(word) || at!==text.lastIndexOf(word)) return false
    const lead = text.slice(0,at)
    if (pairedScenes.has(id) && lead.includes('。')) {
      const boundary = lead.indexOf('。')
      if (boundary !== lead.lastIndexOf('。') || !precedingSetup(lead.slice(0,boundary))) return false
      return literalAction(id,text.slice(boundary+1),word,at-boundary-1)
    }
    // A screen position cannot establish a physical work surface either.
    if (virtualRoom.test(lead) || (isEverydayAction(id) && !everydayAction(id,lead,word))) return false
    // A remote "room" can share a suffix with a physical meeting room.
    if (/远程|连线|隔空|遥控|数字|网课|网校|网盘|云[端上]|(?:云|语音|视频)\p{Script=Han}{0,2}(?:室|房|间|课|堂|会议|厅|馆|空间)/u.test(lead)) return false
    if (isSharedMoment(id)) {
      if (/[去来]$/u.test(lead) && !observed.test(text) && !(id==='busDash' && lead.endsWith('跑去'))) return false
      const cue = sharedMoment(text)
      if (cue?.id!==id || cue.word!==word) return false
      if (cue.to && !counterpart(id,cue.to)) return false
      return !!actionScope(text,word,at,true,id,cue.to)
    }
    if (dailyGestures.has(id)) {
      const scene = observedChore(text)
      if (scene?.id !== id || scene.word !== word) return false
      const role = actionScope(text,word,at,true,id)
      return !!role && role !== 'bare'
    }
    if (pairedScenes.has(id)) {
      // A volunteer can be offering to do this next. A named sport
      // must not turn a different ball into a basketball.
      if (/[去来]$/u.test(lead) && !/起身?来$/u.test(lead) && !observed.test(text)) return false
      if (id==='bouncePartner' && /[^篮]球(?:比赛|训练|课|活动|运动|队|联赛|教练|选手)/u.test(lead)) return false
      const pair = pairedCue(text)
      return pair?.id===id && pair.word===word && actionScope(text,word,at,true,id,pair.to)==='single'
    }
    const modifier = (hasRecipient.has(id) && recipient(lead)) ||
      (id==='fastenTurn' && mountingPoint(lead)) || (id==='curlingNotes' && surface.exec(lead)) ||
      platform.exec(lead)
    const start = modifier ? modifier.index : at
    const role = actionScope(text,text.slice(start,at)+word,start,true,id)
    if (!role || role==='bare') return false
    if (mustWorkTogether.has(id)) return role==='group'
    return role!=='alone' || !hasRecipient.has(id)
  }
  if (singleScenes.has(id)) {
    // Some shelf tags already contain the modifier. Count it exactly
    // once, including when an earlier subject conflicts with it.
    const n = solo.exec(word)?.[0].length || 0
    return actionParticipants(text,word.slice(n),at+n)==='single'
  }
  if (!sharedScenes.has(id)) return true
  const pair=(id==='waterHandoff' || id==='portraitFavor') && spokenInteraction(text)
  const receiver=pair?.id===id && pair.word===word ? pair.to : undefined
  const role = actionScope(text,word,at,false,id,receiver)
  if (receiver && !role) return confirmedAction(text,pair)
  return soloVariant.has(id) ? role==='group' : !!role && role!=='alone'
}

export function singleVariant(id,word) {
  if (!together.test(word) && word!=='给雪人戴帽子') return soloVariant.get(id)
}

export const isSingleScene = id => singleScenes.has(id)

// Inflect only existing verb / object pairs. Keep the intervening characters
// in the matched span so a cue can be rechecked against the published text.
// No general keyword like "拍" or "打气" becomes a live drawing by itself.
const classifiers = new Map([
  ['树','棵'], ['树苗','棵'], ['雪人','个'], ['春联','副'], ['对联','副'],
  ['塑料瓶','个只'], ['照','张'],
])
const predicate = /^(种|栽下?|植|贴[好上]?|捡[起拾]?|堆|共用|分享|给\p{Script=Han}{1,6}打|(?:起身|主动|[给为]\p{Script=Han}{1,3})让|玩|参加|递[来过]|[帮给]\p{Script=Han}{1,3}拍)([^了过].*)$/u
const practicalPredicate = /^(分发|发放?|按[下响]?|抽签决定|分组抽|抽|研究|讨论|贴上?|用卷尺量|拉开?|递[来过]?|拧[紧好]?|上|做|玩|表演|吹动?)([^了给过].*)$/u
export function actionForms(id,words) {
  const practical = practicalScenes.has(id)
  if (!practical && !sharedScenes.has(id)) return []
  const forms = new Set()
  for (const word of words) {
    if (practical && word.includes('了')) continue
    // A recipient can precede the handoff instead of following the verb.
    const handoff = /^(递)(给[我他她])(.+)$/u.exec(word)
    if (handoff) forms.add(handoff[2]+handoff[1]+'了'+handoff[3])
    const parts = (practical ? practicalPredicate : predicate).exec(word)
    if (!parts) continue
    const [,verb,object] = parts
    forms.add(verb+'了'+object)
    if (!practical && !verb.endsWith('过')) forms.add(verb+'过'+object)
    if (/^[栽捡贴][下起好上]$/u.test(verb)) forms.add(verb[0]+'了'+object)
    if (verb==='贴') {
      forms.add(verb+'好了'+object)
      forms.add(verb+'上了'+object)
    }
    for (const unit of classifiers.get(object) || '') for (const n of ['','一','两','几']) {
      const counted = verb+'了'+n+unit
      forms.add(counted+object)
      if (object==='雪人') {
        forms.add(counted+'大'+object)
        forms.add(counted+'小'+object)
      }
    }
  }
  return [...forms]
}
