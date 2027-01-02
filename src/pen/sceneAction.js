// Resolve an action on an existing plate. Never match a new scene,
// an absent subject, an alternative word from another turn or a caption
// inside a longer sentence. A place may introduce an explicit predicate.
const setting = /^(?:教室|课堂|图书馆|书店|老师)$/u
const empty = /空(?:荡荡的?|的)?教室|教室(?:里|内)?(?:已经|早已|是|还|都)?(?:空|没人|无人)|停课|闭馆|闭门|关门|拆除|改建|维修|装修|粉刷|门锁|门窗|墙壁|面积|天花板|窗户/u
const lesson = /老师讲|上课|授课|讲课|开课|板书|教书|教学|讲台|辅导|批改/u
const denied = /(?:没|未|不|别|取消|无法|停止)(?:有|能|再|在|去|来|继续|参加|法)?(?:上课|开课|开设|授课|讲课|教书|教学|板书)/u
const absent = /(?:老师|教师)(?:们)?(?:已经|早就|都|刚刚?)?(?:走了|离开了?(?:学校|教室|讲台)?|下班了?|退休了?|请假了?)$|(?:给|为|向|替)(?:这位|那位)?老师(?:们)?(?:配|买|送|发|提供|安装|分发|交给)/u
const derivative = /(?:读书|阅读|自习|温习)(?:卡|证|会|节|课|器|平台|软件|机器|设备|速度|材料|方法|技巧|作业|清单|报告|推广|比赛|活动)/u

export function contradictsPage(word, text) {
  if (!/^\p{Script=Han}{3,32}[。！]?$/u.test(text) || /(?:而是|虽然|但是|其实|反而|然而|却|后来)/u.test(text)) return false
  if (word === '学生' || word === '读者')
    return derivative.test(text) && !/(?:读书|阅读|看书|自习|温习|翻阅|翻开)/u.test(text.replace(derivative,''))
  if (!/^(?:老师|教室|课堂|上课|授课|讲课)$/u.test(word)) return false
  const clause = text.replace(/[。！]$/u,'')
  return denied.test(clause) && !lesson.test(clause.replace(denied,'')) ||
    !lesson.test(clause) && (absent.test(clause) ||
      word === '教室' && empty.test(clause) && !/老师|教师/u.test(clause))
}

// Consume the whole prefix rather than look for a verb anywhere in it.
// Any extra subject, unhandled verb, modality or quotation prevents a change.
const prefix = /今天|昨天|现在|刚才|上午|下午|晚上|早晨|学校|老师|读者|学生|图书馆|书店|教室|课堂|门口|窗边|桌前|讲台上|讲台|台上|里面|外面|上课时|有人|大家|有位|坐在|站在|正在|刚刚|认真|专心|安静|静静|已经|开始|继续|上台|手里|给大家|人们|[我他她你]|[了的们里内外中正刚在有地]/gu
const activity = /(读书|阅读|温习|自习|写作|写文章|演讲|讲课|授课|翻页|翻译)(?:了|着|中)?$/u
const prose = /(阅读|翻译)(?:了|着)?(?:这|那|一)(?:篇|段|封|首)(?:文章|课文|短文|信|诗|故事)$/u
const notes = /(?:记|做|写|抄)(?:了|着)?((?:课堂|读书|手写)?笔记)$/u
const page = /(?:翻开|拿着|拿起|捧着|打开|摊开|翻阅)(?:了|着)?(?:[一这那]本)?(课本|教材|书本|小说)$/u
const reader = /(读者|学生)(?:们)?(?:正在|专心|刚刚)?(?:看书|翻阅|(?:看|读)完了?(?:这|那)?一?(?:页|章|本书))$/u
const teaching = /(?:听|听着)(?:老师|教师)(讲课|授课)$/u

export function pageAction(word, text) {
  if (!setting.test(word) || !/^\p{Script=Han}{4,32}[。！]?$/u.test(text) ||
      text.indexOf(word) !== text.lastIndexOf(word)) return
  const clause = text.replace(/[。！]$/u,'')
  const match = teaching.exec(clause) || activity.exec(clause) || prose.exec(clause) ||
    notes.exec(clause) || page.exec(clause) || reader.exec(clause)
  if (!match || match[1] === word) return
  const lead = clause.slice(0,match.index)
  if (!lead.includes(word) || lead.replace(prefix,'') || clause.indexOf(match[1]) !== clause.lastIndexOf(match[1])) return
  const subject = reader.test(clause) ? lead + match[1] : lead
  if (/[的有给]$/u.test(subject) || /上课时/u.test(lead) && !notes.test(clause)) return
  if (!/(?:老师|学生|读者|有人|大家|人们|[我他她你])/u.test(subject) &&
      !/在(?:学校的?)?(?:图书馆|教室|书店|课堂)/u.test(lead)) return
  if (match[1] === '翻译' && !prose.test(clause) && !/(?:正在|在|开始|继续|刚刚|认真|专心|静静)地?$/u.test(lead)) return
  return match[1]
}
