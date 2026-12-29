import { clockSubject, clockTerms, pictureNames } from './pictureNames.js'
import { reserveText } from '../illustrationLexicon.js'
import { hiddenSpeech } from '../speechRelations.js'
import { disputed, unreliable, isQuestion } from '../statementChecks.js'
import { conditionalClause } from '../captionScope.js'

// Every title is a literal substring of the point the presenter published.
// A picture is an illustration, never a claim or an input to grouping.
const plates = [
  ['scroll', /起了?(?:一?个)?名(?:字)?叫|命名为|取名为|取了个名字叫|名字叫|定名为/gu],
  ['cinema', /剧情|口碑|影评|导演|观影|剧集|看完|想看|观众/gu],
  ['book', /藏书/gu],
  [
    'meal',
    /饮食|早餐|午餐|晚餐|晚饭|午饭|早饭|外卖|送餐|点餐|饭盒|餐具|餐厅|餐饮|套餐饭|餐桌|食物|吃饭|做饭|下厨|美食|菜品|菜谱|食谱|食材|水果|蔬菜|米饭|面条|午膳|晚膳|美味|零食|小吃|点心|便当/gu,
  ],
  [
    'spark',
    /灵感|智[慧能]的火花|火花|灵光|顿悟|好点子|想法|点子|发明|创意|创造力|启发|启示|想象力|有想法|奇思妙想|脑洞|奥秘|好奇心|灯泡|魔法|原理|构思|设计理念|新思路|新概念|直觉|创新/gu,
  ],
  [
    'cloud',
    /云存储|云盘|网盘|云服务|文件夹|存储|硬盘|磁盘|服务器|机房|备份|压缩包|资料库|文件管理|上传文件|下载文件|下载到|文件系统|数据中心|内存卡|存档|存文件|云计算/gu,
  ],
  [
    'safe',
    /安全性|安全等级|安全感|网络安全|信息安全|防护|防盗|防火墙|保险箱|保护措施|权限|加密|解锁|上锁|钥匙|风险|保障/gu,
  ],
  [
    'sound',
    /声音|音乐|乐器|音量|唱片|录音|音频|语音|播客|听一遍|听到|听懂|旁白|讲解|口语|转录|听写|配音|演唱|歌声|旋律|广播|歌词|录制|声线|唱歌|麦克风|原声/gu,
  ],
  ['clock', new RegExp(clockTerms.source, 'gu')],
  [
    'ledger',
    /信用卡|账单|帐单|对账|查账|记账|账本|账目|支出|开支|收支|消费|花销|经济|成本|费用|定价|价格|预算|收入|工资|存款|储蓄|零钱|零花钱|交易|明细|转账|付款|支付|续费|退款|报销|发票|小票|会员费|套餐|订阅|省钱|节省|赚了|冤枉钱|花钱|现金|利息|钱包/gu,
  ],
  [
    'vital',
    /健康|体检报告|体检|化验单|医疗|医院|医生|生病|康复|心率|脉搏|睡眠|失眠|睡觉|睡得|入睡|作息|早睡|熬夜|营养品|胶囊|药瓶|营养|维生素|补剂|蛋白质|血压|血糖|血脂|心电图|体温|药物|药品|药片/gu,
  ],
  [
    'sport',
    /运动鞋|运动量|运动会|体育|跑步|慢跑|晨跑|马拉松|配速|健身|增肌|减脂|减肥|锻炼|杠铃|力量训练|举重|举铁|深蹲|俯卧撑|哑铃|有氧|骑行|步数|体重|球场|球赛|瑜伽|健步|训练计划|跑道/gu,
  ],
  [
    'mail',
    /邮件|邮箱|来信|书信|信纸|邮票|明信片|信封|寄信|寄出|快递|包裹|纸飞机|短信|消息|留言|聊天|私信|通讯录|群聊|微信|飞书|回信/gu,
  ],
  [
    'book',
    /书本|读书|书籍|书架|图书馆|学说|新思路|观点|小说|文学|读者|阅读|书店|教室|学生|老师|上课|课程|学习|讲课|授课|笔记|知识|日记|文章|故事|情节|剧本|文档|写作|整理资料|清单|大纲|报告|方案|规则|原理|定义|概念|翻译|收藏|书页|翻页|草稿|作文|课本|课堂|台词|论文|教材|演讲|演示文稿/gu,
  ],
  [
    'engine',
    /电脑|计算机|键盘|鼠标|硬件|主机|显示器|屏幕|终端|桌面|界面|按钮|窗口|软件|应用程序|应用商店|操作系统|应用平台|程序员|浏览器|网站|网页|程序设计|系统设置|技能|编译|框架|算力|开源|闭源|开发者|客户端|功能|工具栏|安装包|\b(?:app|apps|mac|windows|linux|ios|android|cpu|gpu)\b/giu,
  ],

  [
    'river',
    /山水画?|江南|江畔|湖畔|江面|湖面|小船|渔船|帆船|轻舟|江水|山川|山峦|群山|远山|风景|山河|泛舟|渡船|河流|河畔|山间|西湖|湖水|湖泊|湖边|水面|山景|山谷|风光|旅行|江边|山村|河面|水墨画?|踏青|水乡|小舟|晨雾|山雾|游船|划船|日出|落日/giu,
  ],
  [
    'garden',
    /花开|开花|盛开|山茶花?|一朵花|一束花|花朵|鲜花|花园|花瓣|蝴蝶|枝条|花苞|吐芽|萌芽|含苞|花蕊|花丛|花香|开出(?:了|一朵|了朵)?花|春天|春意|春日|种子|发芽|破土|生根|绽放|生长|成长|大树/giu,
  ],
  [
    'cinema',
    /放映机|放映厅|电影院|电影|影库|影视库|影视|影片|时间轴|老胶片|胶片|放映|摄影|拍摄|拍照|拍张照|拍了张照|照片|相机|原片|片单|片名|分镜|字幕|剪映|镜头语言|影像|短片|纪录片|剪辑|动画片?|视频/giu,
  ],
  [
    'workshop',
    /智能体|人工智能|智能助手|机器人|机器助手|小助手|大语言模型|大模型|语言模型|自动化|自动处理|自动生成|自动完成|自动整理|工作流|插件|模型工具|代码|编程|对话框|应用程序|效率|\b(?:ChatGPT|GPT|LLMs?|AI|agents?)\b/giu,
  ],
  [
    'orbit',
    /数据流|数据库|数据|信息流|网络连接|互联网|云端|连接起来|分布式|多平台|跨平台|互联|协作|模型|算力|算法|搜索引擎|星球|银河|星空|宇宙|太空|卫星|轨道/giu,
  ],
]
// Publication applies to the whole source. A local negation only
// disqualifies the subject in its own clause ("不是花园，是湖面").
const withhold =
  /撤回|保密|说错|私下|暂不公开|不公开|隐藏这|不上屏|不投屏|不展示|不显示|不允许上屏|别放|(?:别|不必|禁止|不能|无需|不要|不可|不宜|暂不)(?:再|给大家|对外)?(?:配图|展示|出现|显示|上屏|投屏|放出|放映|画|播)|验证码|\d{11}/u
const denied =
  /(?:不是|并非|不做|别画|没有|未曾|拒绝|不想|不再|并不|不能|不需要|无需|不用|不看|不拍|不去|不谈|不讲|不放|不支持|没(?:用|有|看|拍|做|去|画|装)|未(?:用|看|拍|做|去|画|装))[^，。！？,!?；;：:]{0,9}$/u
const withheld = (text) => hiddenSpeech(text) || withhold.test(text.replace(/\s+/gu, ''))
const excluded = (row) =>
  !row ||
  row.private ||
  row.partial ||
  row.draft ||
  row.withdrawn ||
  row.provisional ||
  row.speakerReview ||
  row.final === false
const hero = /^(?:智能体|智能助手|小助手|机器人|机器助手|人工智能|agents?)$/iu

// A relative cost or a change in rate does not establish a transaction.
// Look for an actual amount in the same clause. Concrete objects such as
// a bill or a ledger can still supply an independent match.
const financialMeasure = /^(?:成本|费用|定价|价格|预算|收入|支出|开支|工资|利息)$/u
const priced = /[¥￥$€£]\s*\d|(?:\d|[零〇一二两三四五六七八九十百千万亿])\s*(?:(?:美|欧|港|日|台|澳|新台|加)?元(?!素|件|音|数据|旦|宇宙)|块钱|人民币|美元|英镑)/u
// Ongoing household expenses can themselves be the subject of a talk.
// Require an actual change or record, not a projection, price or ratio.
// This is a generic drawing; it never creates an amount or a receipt row.
function actualSpending(clause, text, word) {
  if (word !== '支出' && word !== '开支') return false
  if (/如果|要是|假[设如定]|听说|据[说传]|有人|预计|预测|可能|或许|也许|计划|预期|估计|希望|尚未|待核|不属实|未证实|往后|应当|不认为|[“”「」]/u.test(text))
    return false
  const expense = /(?:日常|家庭|生活|家[里中]|(?:每个?|本|这|上个?)(?:天|日|周|星期|月|季度|年))的?(?:开支|支出)/u
  const match = expense.exec(clause)
  if (!match || !match[0].endsWith(word)) return false
  const rest = clause.slice(match.index + match[0].length).replace(/^(?:也|都|又|已(?:经)?|确实)+/u, '')
  return /^(?:(?:变[少多]|增加|减少|上升|下降|涨|降)了|(?:记下|记清|记录|结清|结算)(?:来)?了?)$/u.test(rest)
}

function relevant(text, picture, { index, 0: word }) {
  if (picture === 'clock' && !clockSubject(text, word, index)) return false
  const before = text.slice(0, index).replace(/\s+/gu, '')
  const after = text.slice(index + word.length).trimStart()
  if (picture === 'ledger' && financialMeasure.test(word)) {
    const clause = before.split(/[，,。；;！？!?]/u).at(-1) + word + after.split(/[，,。；;！？!?]/u, 1)[0]
    if (!priced.test(clause.normalize('NFKC')) && !actualSpending(clause, text, word)) return false
  }
  if (
    denied.test(before.split(/而是|但是|其实是/u).at(-1)) ||
    /^(?:这(?:个词|几个字|两个字|三个字)|一词|的拼写|怎么写|不在这里|并不存在|不存在)/u.test(after)
  )
    return false
  // Words can straddle two unrelated Chinese tokens, e.g. 明日出发,
  // 开花店, 滚动画布. Keep looking for another occurrence after a miss.
  if (picture === 'spark' && /^(?:理论|基金|指数|模型|定律|术语|商标|引擎|算法|结构)/u.test(after))
    return false
  if (word === '点子' && /一|这|那|有/u.test(before.at(-1) || '')) return false
  if (word === '餐具' && /聚$/u.test(before)) return false
  if (word === '文件夹' && /^(?:的拼写|这个词)/u.test(after)) return false
  if (word === '报告' && /体检|检查|检验|化验/u.test(before.slice(-4))) return false
  if (word === '时间' && /花的|花了|多少/u.test(before.slice(-5)) && /听|读/u.test(before)) return false
  if (word === '软件' && /剪辑|编辑器/u.test(before)) return false
  if (word === '时间轴' && !/剪辑|字幕|视频|音频|轨道|片段/u.test(text)) return false
  if (word === '时间' && /^轴/u.test(after)) return false
  if (word === '时间' && /^点/u.test(after)) return false
  if (word === '技能' && /手艺|工艺/u.test(before.slice(-5))) return false
  if (word === '睡得' && /^着/u.test(after)) return false
  if (word === '账单' && /^位/u.test(after)) return false
  if (word === '桌面' && /^(?:上|下)/u.test(after)) return false
  if (word === '窗口' && /^期/u.test(after)) return false
  if (word === '日出' && /(?:今|明|昨|周|每|本|当|同|次|翌|生|节|末|工|\d)$/u.test(before)) return false
  if (word === '山水' && /^库/u.test(after)) return false
  if (word === '水面' && /浮出$/u.test(before)) return false
  if (word === '山茶' && /(?:高|武夷)$/u.test(before)) return false
  if (word === '开花' && /^(?:店|洒|费|钱|销|票|园)/u.test(after)) return false
  if (word === '花开' && /^(?:销|支|票)/u.test(after)) return false
  if (word === '山茶' && /^油/u.test(after)) return false
  if (
    word === '动画' &&
    /^(?:布|面|像|笔|图)/u.test(after) &&
    /[启动滚移转拖带推联运自驱滑互]$/u.test(before)
  )
    return false
  if (
    word === '模型' &&
    /(?:玩具|沙盘|建筑|汽车|飞机|铁路|火车|车模|比例|数学|商业|物理|纸|立体|3D|手工|木制)(?:的)?$/iu.test(
      before,
    )
  )
    return false
  if (picture === 'garden' && /^(?:定律|术语|理论|假说|算法|结构|模型|引擎|基金|指数|代码|轮胎)/u.test(after))
    return false
  if (
    picture === 'cinema' &&
    /^(?:视频剪辑软件|剪辑工具|视频编辑器|视频播放按钮|剪辑软件|视频会议|视频通话|视频电话|视频聊天|视频接口|视频信号)/u.test(
      text.slice(index),
    )
  )
    return false
  return true
}

export function spokenQuestion(text) {
  return (
    isQuestion(text) ||
    /(?:好不好看|好不好用|怎么样|咋样|怎么做|怎么办|怎么用|在哪儿|值不值|行不行|去问吧)[。！!？?]*$/u.test(
      text,
    ) ||
    /(?:你|您|大家)(?:们)?(?:想|要|喜欢|准备|看了|想看|想去)(?:什么|哪一?[本张个部套])/u.test(text)
  )
}
// Checking subtitle timing names an editing action. The general uncertainty
// rule still applies to unresolved figures and to every other clause.
function contestedPicture(text) {
  return disputed.test(text.replace(/正在核对(?=(?:原片|影片|视频|电影|中英|中文|英文)?字幕)/gu, '校对'))
}
function candidates(text, limit = 95) {
  if (
    typeof text !== 'string' ||
    !text ||
    text.length > limit ||
    reserveText(text) ||
    withheld(text) ||
    /[?？]/u.test(text) ||
    spokenQuestion(text) ||
    contestedPicture(text) ||
    unreliable.test(text)
  )
    return
  const hits = []
  for (const [picture, re] of plates) {
    for (const m of text.matchAll(re)) {
      if (relevant(text, picture, m)) hits.push({ picture, word: m[0], index: m.index })
    }
  }
  // Explicit subjects outrank generic tools and data. Preserve the
  // original spelling and offset in every case, including Latin names.
  hits.sort((a, b) => a.index - b.index)
  return hits
}

export function pictureFor(text) {
  const hits = candidates(text)
  if (!hits?.length) return
  const subject = hits.find((h) => h.picture === 'workshop' && hero.test(h.word))
  const generic =
    /^(?:时间|方向|计划|进度|安排|周期|时代|未来|功能|技能|报告|故事|同事|消息|方案|经济|历史|速度|原理|交流|收藏)$/u
  return (
    subject ||
    hits.find((h) => !generic.test(h.word) && subjectChoices(h, domain(hits), text).length) ||
    hits.find((h) => subjectChoices(h, domain(hits), text).length)
  )
}

// Resolve only the word on screen. The previous public clause contributes a
// category, never a title. A weak noun alone is not evidence for an object.
function domain(hits) {
  const has = (re) => hits.some((h) => re.test(h.word))
  if (
    has(/电影|影院|影片|影库|影视|片单|放映|字幕|胶片|影评|剧情|纪录片|片名|观影|导演|剧集/) ||
    (has(/情节/) && has(/口碑/))
  )
    return 'film'
  if (has(/小说|书籍|藏书|图书|书店|书架|读书|书本|书页|阅读|读者/)) return 'books'
  if (has(/相机|拍摄|摄影|照片|拍照|拍张照|拍了张照/)) return 'photo'
  if (has(/睡眠|健康|体检|体温|睡得|心率|血压|脉搏|血糖/)) return 'vital'
  if (has(/锻炼|健身|跑步|增肌|减脂|深蹲|哑铃|杠铃/)) return 'fitness'
  return ''
}

function subjectChoices(h, topic, text) {
  const { picture, word } = h
  if (/^(?:收藏|情节|口碑|故事|台词|剧情|剧本|看完|观众|想看)$/.test(word)) {
    if (topic === 'film') return word === '收藏' ? ['filmShelf'] : ['cinema', 'filmShelf']
    if (topic === 'books' && !/口碑|观众/.test(word)) return ['book']
    if (topic === 'photo' && word === '收藏') return ['camera']
    return []
  }
  if (/^(?:报告|数据)$/.test(word)) {
    if (topic === 'vital') return ['vital']
    if (topic === 'fitness') return ['sport']
    if (word === '报告') return []
  }
  if (picture === 'meal' && /外卖|送餐|配送员/.test(word)) return ['delivery']
  if (picture === 'cinema') {
    if (/相机|摄影|拍摄|照片|拍照|拍张照|拍了张照/.test(word)) return ['camera']
    if (/字幕|原片/.test(word)) {
      if (/校对|校准|检查|核对|原片|自带|内嵌|内置|识别|同步|对齐|翻译|审校|查错|审核/.test(text))
        return ['subtitles']
      if (/制作|做(?:了|好|到)|剪辑|剪映|添加|加上|合成|剪出/.test(text)) return ['cut']
      return ['subtitles', 'cut']
    }
    if (/剪辑|剪映|分镜|时间轴/.test(word)) return ['cut']
    if (/影库|影视库|片单/.test(word)) return ['filmShelf', 'cinema']
    return ['cinema']
  }
  if (picture === 'workshop' || picture === 'orbit') {
    if (/模型|算法|LLM|GPT/i.test(word)) return ['neural', 'orbit']
    if (/插件|扩展包/.test(word)) return ['module', 'engine']
    if (/代码|编程|对话框/.test(word)) return ['engine', 'workshop']
    if (/^(?:智能助手|机器助手)$/u.test(word)) return ['assistant', 'workshop']
    if (hero.test(word) || /^AI$/i.test(word)) return ['workshop', 'automaton', 'assistant']
  }
  if (picture === 'vital' && /维生素|补剂|药物|药品|药片|胶囊|药瓶|营养品/.test(word)) return ['cabinet']
  if (picture === 'sport' && word === '深蹲')
    return /(?:杠铃|哑铃|负重|器械)(?:的)?深蹲/.test(text) && !/徒手|自重|无负重|不负重/.test(text)
      ? ['weights']
      : ['squat']
  if (picture === 'sport' && /哑铃|杠铃|增肌|举铁|力量训练|举重/.test(word)) return ['weights']
  if (picture === 'scroll' && !text.slice(h.index + word.length).replace(/[\s，,。！？:“”]/g, '')) return []
  return [picture]
}

function motif(picture, text) {
  if (picture === 'river' && /套色|印刷|版画/.test(text)) return 'river:print'
  if (picture === 'vital' && /睡|作息|熬夜/.test(text)) return 'vital:sleep'
  if (picture === 'orbit' && /星空|星球|宇宙|太空|银河|轨道/.test(text)) return 'orbit:sky'
  return picture
}

const abstractNoun =
  /^(?:方案|功能|时间|方向|计划|进度|安排|周期|时代|未来|报告|故事|同事|消息|观点|交流|规则|原理|概念|定义|口碑|看完|想看|技能)$/u
function choose(hits, text, context = '', recent = [], skip = new Set()) {
  const choices = []
  const topic = domain(hits) || context
  for (const hit of hits) {
    const { word } = hit
    const weak = abstractNoun.test(word)
    const strong =
      /^(?:深蹲|杠铃|哑铃|增肌|补剂|插件|字幕|剪辑|影库|影视库|收藏|体检报告|相机|照片|拍照|拍张照|拍了张照|安全等级|安全性|账单|服务器|会员费|片单|营养品|网盘)$/.test(
        word,
      )
    if (weak && /^(?:方案|功能|观点|规则|原理|概念|定义)$/.test(word)) continue
    if (/^星球/.test(word) && /^大战/.test(text.slice(hit.index + word.length))) continue
    const score =
      strong || word === '对话框' || word === '山水画'
        ? 8
        : hero.test(word)
          ? 7
          : weak
            ? 1
            : word === '数据' || /^AI$/i.test(word)
              ? 3
              : 5
    const options = subjectChoices(hit, topic, text)
    for (const [i, picture] of options.entries()) {
      if (skip.has(picture)) continue
      const age = recent.indexOf(motif(picture, text))
      const penalty = age < 0 ? 0 : [12, 5, 3, 2, 1][age] || 0
      choices.push({ hit: { ...hit, picture }, score: score - i * 1.3 - penalty })
    }
  }
  choices.sort((a, b) => b.score - a.score)
  return choices[0]?.hit
}

// Questions, corrections and withheld information always apply to the
// entire source, even if the caption has scrolled past a sentence break.
function blockedSource(text, compact) {
  return (
    withheld(text) ||
    withheld(compact) ||
    /隐私|私密|内部|密[码钥]|口令|银行卡号|卡号|账号|帐号|身份证|手机号|电话号|住址|[0-9]{10,}|@|https?:|[<>?？]|收回|纠正|作废/iu.test(
      compact,
    ) ||
    contestedPicture(compact) ||
    spokenQuestion(text) ||
    compact.split(/[。！!，,；;]/u).some(spokenQuestion)
  )
}

// Only a boolean travels with the caption, never a noun from the prefix.
export function liveSourceSafe(text) {
  if (typeof text !== 'string' || !text.trim()) return false
  const compact = text.replace(/\s+/gu, '')
  return !blockedSource(text, compact) && !unreliable.test(compact) && !conditionalClause(text)
}

// A complete conditional can stop governing the next independent sentence.
// The caller either dropped the entire sentence or checks the mark's start.
// This never authorizes a picture or a camera move.
export function captionAfterCondition(text, cut) {
  if (typeof text !== 'string' || !Number.isInteger(cut) || cut <= 0 || cut >= text.length) return false
  const compact = text.replace(/\s+/gu, '')
  if (blockedSource(text, compact)) return false
  const earlier = text.slice(0, cut).replace(/\s+/gu, '').split(/[。!！]/u)
  const tail = earlier.pop() + text.slice(cut).replace(/\s+/gu, '')
  if (!earlier.length || unreliable.test(tail) || conditionalClause(tail)) return false
  let closed = false
  for (const part of earlier) {
    if (!part || (!unreliable.test(part) && !conditionalClause(part))) continue
    if (!/^(?:如果|假如|假设)[^，,；;]{2,40}[，,](?:就|则|便|那么)[^，,；;]{2,40}$/u.test(part) ||
        unreliable.test(part.slice(2)) || conditionalClause(part.slice(2))) return false
    closed = true
  }
  return closed
}

function liveHits(p) {
  if (
    !p ||
    p.final ||
    p.clear ||
    p.private ||
    p.draft ||
    p.withdrawn ||
    p.speakerReview ||
    (p.clipped && (p.continued !== true || p.pictureSafe !== true || p.final !== false)) ||
    typeof p.text !== 'string' ||
    p.text.length > 192 ||
    Array.from(p.text).length > 96 ||
    !liveSourceSafe(p.text)
  )
    return
  // Match against the complete visible context first, including any
  // negation or disambiguating suffix. Select from the recent words only.
  // The 64–96 glyph rolling window leaves room for left context even
  // when the recognizer supplies no punctuation.
  const hits = candidates(p.text, 192)
  return hits?.filter(
    (h) =>
      h.picture !== 'scroll' &&
      !/^(?:分钟|小时|秒钟|同事|时间|方向|安排|方案|功能|观点|进度|概念|消息|交流|规则|原理|技能|计划)$/u.test(
        h.word,
      ) &&
      (!p.clipped || h.index >= 12) &&
      (p.text.length <= 56 || h.index >= p.text.length - 40),
  )
}

// Stable caption nouns only. Never predict the next topic, carry a number
// into a provisional illustration, or let a later turn reuse a stale noun.
export function livingDetail(previous, event, existing, elapsed = Infinity, shot, cooling = [], recent = []) {
  if (
    !previous ||
    !event ||
    previous.serial !== event.serial ||
    !Number.isSafeInteger(event.serial) ||
    (previous.clipped && !event.clipped)
  )
    return
  const hits = liveHits(event)
  if (!hits?.length) return
  const prior = liveHits(previous)
  if (!prior?.length) return
  const rolling = previous.clipped || event.clipped
  const stable = hits.filter((h) => {
    const matches = prior.filter((p) => p.word === h.word && p.picture === h.picture)
    // Offsets move when the rolling window advances. Verify the same
    // occurrence by its literal lead-in, not just a repeated noun.
    if (rolling) {
      const before = event.text.slice(Math.max(0, h.index - 12), h.index)
      return (
        before.length === 12 && matches.some((p) => previous.text.slice(p.index - 12, p.index) === before)
      )
    }
    return (
      matches.some((p) => p.index === h.index) ||
      (matches.length === 1 && hits.filter((p) => p.word === h.word && p.picture === h.picture).length === 1)
    )
  })
  const context = domain(candidates(shot?.phrase) || [])
  const skip = new Set(cooling)
  if (shot?.picture) skip.add(shot.picture)
  if (shot?.kind === 'receipt') skip.add('ledger')
  const held =
    existing &&
    !skip.has(existing.picture) &&
    stable.findLast(
      (h) =>
        h.word === existing.word &&
        subjectChoices(h, domain(stable) || context, event.text).includes(existing.picture),
    )
  if (held && (elapsed < 3800 || held.index + 12 >= stable.at(-1).index))
    return { ...existing, index: held.index }
  // Advance only to something said after the held subject. Don't bounce
  // back to an earlier illustration when a long tail is still visible.
  const pool = held ? stable.filter((h) => h.index > held.index) : stable
  if (held) skip.add(existing.picture)
  if (rolling) pool.reverse()
  const chosen = choose(pool, event.text, context, recent, skip)
  if (!chosen) return held ? { ...existing, index: held.index } : undefined
  return chosen.word.length <= 8 ? chosen : undefined
}

// A projected excerpt can start midway through a source clause. The
// containing text may veto a picture, but never donate words to its title.
function eligible(entry, row) {
  if (
    excluded(row) ||
    excluded(entry) ||
    entry.hasNotes ||
    entry.listPart ||
    entry.ordinal ||
    entry.poster ||
    entry.generated ||
    (entry.image && !entry.autoPhoto) ||
    entry.mark ||
    entry.formula ||
    entry.variable ||
    entry.role === 'question'
  )
    return
  const hits = candidates(entry.text)
  if (!hits?.length || !row.text || row.text === entry.text) return hits
  const start = row.text.indexOf(entry.text)
  if (start < 0 || withheld(row.text)) return
  return hits.filter((hit) => {
    const index = start + hit.index
    const sentence =
      row.text
        .slice(0, index)
        .split(/[。！？!?]/u)
        .at(-1) + row.text.slice(index).match(/^[^。！？!?]*[。！？!?]?/u)[0]
    return (
      !spokenQuestion(sentence) &&
      !reserveText(sentence) &&
      !contestedPicture(sentence) &&
      !unreliable.test(sentence) &&
      relevant(row.text, hit.picture, { 0: hit.word, index })
    )
  })
}

// A validated public phrase can describe a drawing without using one of
// our local keywords. Respect more specific evidence within the phrase
// (e.g. a camera cannot illustrate 字幕). Never use free text as an asset id.
function directionFor(cue, entry, row, hits, topic) {
  if (!cue || !hits || !entry.text || entry.text.length > 52) return
  const { word, picture, layout } = cue
  if (
    typeof word !== 'string' ||
    !/^\p{L}{1,8}$/u.test(word) ||
    typeof picture !== 'string' ||
    (picture !== 'none' && !Object.hasOwn(pictureNames, picture))
  )
    return
  const index = entry.text.indexOf(word)
  const at = row.text.indexOf(entry.text)
  if (
    index < 0 ||
    index !== entry.text.lastIndexOf(word) ||
    at < 0 ||
    !relevant(entry.text, picture, { 0: word, index }) ||
    !relevant(row.text, picture, { 0: word, index: at + index })
  )
    return
  if (entry.text !== row.text && (!candidates(row.text) || at !== row.text.lastIndexOf(entry.text))) return
  if (picture === 'none' || layout === 'quote') return { picture: 'verse', word, index }
  const literal = hits.filter((h) => h.index < index + word.length && h.index + h.word.length > index)
  if (literal.length && !literal.some((h) => subjectChoices(h, topic, entry.text).includes(picture))) return
  // An unlisted name is often a better suggestion than the local drawing.
  // Only prefer a concrete local alternative when the proposed emphasis
  // occupies a modifier slot between an actor and a predicate.
  if (!literal.length && picture !== 'clock' &&
      /(?:我|你|他|她|它)们?$|大家$|双方$/u.test(entry.text.slice(0, index)) &&
      /^(?:地|就|便|才|又|再|也|都|还|将|会|能)\p{L}/u.test(entry.text.slice(index + word.length)) &&
      hits.some(h => !abstractNoun.test(h.word) && !/^(?:数据|AI)$/iu.test(h.word) &&
        subjectChoices(h, topic, entry.text).length)) return
  if (picture === 'scroll' && !literal.some((h) => h.picture === 'scroll')) return
  return { picture, word, index }
}

export function illustrateRows(entries, rows, shots, feelings, directions) {
  const busy = new Map(shots.map((s) => [s.id, s]))
  const recent = []
  let context = '',
    last = '',
    run = 0,
    ordinal = 0
  for (const [i, p] of entries.entries()) {
    const row = rows[i]
    const hits = eligible(p, row)
    const cue = directions?.get(p.id)
    const topic = domain(hits || [])
    const guided = directionFor(cue, p, row, hits, topic || context)
    const local = hits?.length && choose(hits, p.text, context, recent)
    // Avoid an immediate repeat when another grounded subject is available.
    const hit =
      guided && recent[0] === motif(guided.picture, p.text) && local && local.picture !== guided.picture
        ? local
        : guided || local
    context = topic
    if (!hit) {
      last = ''
      run = 0
      continue
    }
    let { picture, word } = hit
    if (picture === 'scroll') {
      const name = p.text
        .slice(hit.index + word.length)
        .match(/^[“「《\s:：]*([\p{L}][\p{L}\p{N}·-]{0,8})(?:[”」》，。！？,!?]|$)/u)
      if (!name) continue
      word = name[1]
    }
    const current = busy.get(p.id)
    // Leave existing action sequences intact. An established software or
    // media object can open with a moving illustration, then its controls.
    if (
      current &&
      (!['software', 'media'].includes(current.kind) ||
        current.id !== current.owner ||
        current.action !== 'introduce' ||
        !(hero.test(word) || /工作流|电影|放映|影片|影视|胶片|插件|程序|软件|代码|编程|字幕/u.test(word)))
    )
      continue
    run = last === picture ? run + 1 : 1
    last = picture
    // Alternate with plain type on consecutive synonyms and preserve the
    // occasional large portrait when an aside is the point of the sentence.
    if (run % 2 === 0 || (!current && feelings.has(p.id))) continue
    if (picture !== 'verse') {
      recent.unshift(motif(picture, p.text))
      recent.length = Math.min(recent.length, 5)
    }
    const variant = picture === 'verse' ? 'quote' : motif(picture, p.text).split(':')[1]
    const layout = guided && cue.layout
    const side = ordinal++ % 2 ? 'left' : 'right'
    const artSide = layout === 'left' || layout === 'right' ? layout : side
    const lead = { picture, word, artSide, ...(variant && { variant }), ...(layout === 'map' && { layout }) }
    if (current) Object.assign(current, lead)
    else
      shots.push({
        id: p.id,
        owner: p.id,
        kind: 'spread',
        action: 'introduce',
        accent: word,
        label: word,
        items: [],
        ...lead,
      })
  }
}

// A transient preview only. It has no path into the public node, exported
// picture or the journal. Compare only two eligible caption windows.
export function nextPicture(previous, event, shot) {
  return livingDetail(previous, event, null, Infinity, shot)
}
