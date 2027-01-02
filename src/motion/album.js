import { localPrints } from '../inkArt.js'
import { placeInBackground } from '../pen/placeUse.js'
import { elapsedHeld, elapsedPace, elapsedResult } from '../elapsedFrame.js'
import { clockSubject, clockTerms, pictureNames } from './pictureNames.js'
import { backgroundUse, deniedIllustration, pictureOffset, resultSetting } from '../illustrationLexicon.js'
import { avoidSubstitute } from '../sourceMedia.js'
import { commentary, deniedMotion, outsideTitles, sameTurnKey, restrictedSpeech } from './utterance.js'
import { disputed, unreliable, isQuestion } from '../statementChecks.js'
import { conditionalClause } from '../captionScope.js'
import { dependentTitle, depictedSubject, disownedSubject, generalSubject, plateHistory, specificWord, supportsStockCue, ungroundedCamera, virtualItem } from './stockSubject.js'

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
    /声音|音乐|乐器|音量|唱片|录音笔?|音频|音轨|音效|配乐|语音|播客|听一遍|听到|听懂|旁白|讲解|口语|转录|听写|配音|演唱|歌声|旋律|广播|歌词|录制|声线|唱歌|麦克风|原声/gu,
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
    /邮件|邮箱|来信|书信|信纸|邮票|明信片|信封|寄信|寄出|快递|包裹|短信|消息|留言|聊天|私信|通讯录|群聊|微信|飞书|回信/gu,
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
const revisedSubject = /改口|更正|纠正|改说|说反了|讲错了|(?:前面|刚才|之前).{0,6}(?:说成|说的.{0,8}不对)|改成|改为|应当改作|(?:这|上|前|那)一?句.{0,4}换成|(?:有人|别人)(?:曾经?|刚才)?说/u
const withheld = (text) => {
  if (restrictedSpeech(text)) return true
  const compact = text.replace(/[\s\p{Cf}]/gu, '')
  return withhold.test(compact) || revisedSubject.test(compact)
}
const excluded = (row) =>
  !row ||
  row.private ||
  row.allowArt === false ||
  row.partial ||
  row.draft ||
  row.withdrawn ||
  row.provisional ||
  row.speakerReview ||
  row.verifiedShort ||
  row.captionCheck ||
  row.gapReview ||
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

const albumWord = word => plates.some(([,pattern]) => word.match(pattern)?.includes(word))

function relevant(text, picture, { index, 0: word }, start = 0) {
  if (index < start || start < 0) return false
  if (dependentTitle(word) && !['none', 'verse', 'scroll'].includes(picture) && word !== '口碑') return false
  if (picture === 'clock' && !clockSubject(text.slice(start), word, index - start)) return false
  const before = text.slice(0, index).replace(/\s+/gu, '')
  const after = text.slice(index + word.length).trimStart()
  const prefix = before.split(/[，,。；;！？!?]|而是|但是|其实是/u).at(-1)
  const suffix = after.split(/[，,。；;！？!?]|而是|但是|其实是/u, 1)[0]
  if (placeInBackground(prefix,word,after)) return false
  // File extensions, paths and package identifiers are text. A lexical
  // match here would otherwise appoint an actor before the tool parser.
  if (/^[a-z]+$/iu.test(word) &&
      (/[.@#~_/\\]$/u.test(text.slice(0,index)) || /^(?:\.[a-z\d]|[.@_/\\-][\w-])/iu.test(text.slice(index+word.length)) ||
        /(?:文件名|后缀|扩展名|域名|缩写|用户名|变量名)(?:为|是|叫做?)?$/u.test(prefix) ||
        /^(?:的)?(?:字样|缩写|后缀|扩展名|拼法|域名|文件名|变量名|用户名|[两三四]个字母)/u.test(suffix))) return false
  if (word === '开源' && /^(?:[、,，和与及]|并)?节流/u.test(after)) return false
  if (/^AI$/iu.test(word) && /^(?:工作室|公司|实验室|创作组|专栏|部门|小组|协会|社团|俱乐部|研究院)/u.test(after)) return false
  if ((picture === 'ledger' || picture === 'clock') &&
      (/(?:不存在|[搜查找]不到)(?:的|(?:这|那|该|另|任何)?一?[张只座块个笔份条]?)$/u.test(prefix) ||
       /^[，,]?\s*(?:早已|根本|已经|其实|已|也|都|并){0,3}不存在了?(?:[，,。；;.!！]|但|而是|不过|可是|$)/u.test(after))) return false
  const predicate = suffix.match(/^(?:也|都|根本|一直|还|其实|并|确实){0,3}((?:没|不|未|被拒绝|禁止|拒绝)[\p{Script=Han}]{0,6})/u)
  if (deniedMotion(prefix) || deniedIllustration(prefix) || disownedSubject(prefix, word, suffix) ||
      (!['none','verse','scroll'].includes(picture) && virtualItem(before, word, after)) ||
      (predicate && (deniedMotion(predicate[1]) || deniedIllustration(predicate[1]))) ||
      /^(?:并未|并非|不存在|并不存在|未曾|没有|暂不|不再|已?取消)/u.test(suffix))
    return false
  // In a technical compound the concrete head can be only a modifier.
  // Retain the option of a different, literal subject later in the clause.
  if (backgroundUse(prefix, suffix) || ungroundedCamera(prefix, word, suffix)) return false
  if (elapsedResult(text) && resultSetting(word, suffix, albumWord)) return false
  if (word === '种子' && /^(?:选手|队员|球队|排名|轮次|选拔|选区|工程|资金|基金|计划|项目|企业|用户|轮)/u.test(suffix))
    return false
  if (word === '知识' && /^(?:产权|图谱|库|点|体系|结构|分子|经济|付费)/u.test(suffix)) return false
  if (word === '消息' && !/发(?:来|出|了|送)|收到|收取|收发|回复|回了|聊天|短信|群聊|留言|私信|收件|信箱|邮件|推送/u.test(text))
    return false
  if (picture === 'sound' && /^(?:取样|采样|码率|编码|解码|压缩|格式|参数|协议|接口|频率|信号)/u.test(suffix))
    return false
  if (picture === 'vital' && /健康/u.test(word) &&
      /(?:组织|市场|系统|平台|生态|网络|经济|业务|企业|集群|设备|运行|服务|项目)(?:的)?健康|健康(?:度|运行|发展|检查接口)/u.test(text))
    return false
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
  if (word === '模型') {
    // Only depict the neural network reading when the same clause
    // supplies a computing context. A scale model can be made, displayed
    // or discussed without any reference to machine learning.
    if (/(?:玩具|沙盘|建筑|汽车|飞机|铁路|火车|车模|比例|数学|商业|物理|纸|立体|3D|手工|木制)(?:的)?$/iu.test(before))
      return false
    if (!/(?:训练|调用|部署|推理|微调|预训练|深度学习|机器学习|神经网络|大语言|人工智能|算力|\b(?:AI|LLM|GPT)\b)/iu.test(prefix + ' ' + suffix))
      return false
  }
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

const askingForConfirmation = /(?:吗|吧|嘛|是么|对么|对不对|是不是|行不行|好不好)[。！!.？?]*$/u
const openQuestion = /哪(?!怕)|什么|谁|怎么|怎样|咋样|如何|为何|何时|何处|多少|多久/u
const rhetorical = /难道|岂能|何尝/u

// An editorial pen stroke belongs to a whole public line. A quotation,
// an uncertain fragment or a request for confirmation stays typeset.
export function canWriteMark(entry, question) {
  if (excluded(entry)) return false
  const text = entry.text.trim()
  if ((entry.detail && (typeof entry.detail !== 'string' || entry.detail.trim() !== text)) || withheld(text) ||
      commentary(text, true) || deniedMotion(text) || deniedIllustration(text) ||
      conditionalClause(text) || unreliable.test(text) || disputed.test(text) ||
      pictureOffset(text) !== 0 || /[。！？!?][\s\S]/u.test(text)) return false
  if (question && rhetorical.test(text)) return true
  if (askingForConfirmation.test(text)) return false
  return question ? openQuestion.test(text) : !/[?？]/u.test(text)
}

// Checking subtitle timing names an editing action. The general uncertainty
// rule still applies to unresolved figures and to every other clause.
function contestedPicture(text) {
  return disputed.test(text.replace(/正在核对(?=(?:原片|影片|视频|电影|中英|中文|英文)?字幕)/gu, '校对'))
}
function pictureStart(text, limit = 95, excerptAt = -1, lexical = false) {
  if (
    typeof text !== 'string' ||
    !text ||
    text.length > limit ||
    elapsedHeld(text) ||
    withheld(text) ||
    commentary(text) ||
    contestedPicture(text) ||
    unreliable.test(text)
  ) return -1
  const start = pictureOffset(text, lexical)
  const afterQuestion = Math.max(text.lastIndexOf('?'), text.lastIndexOf('？')) + 1
  if (afterQuestion) {
    // Only a unique published excerpt in a separate, final assertion can
    // supply a noun. Keep the vetoes on the entire source, including the
    // question. Live windows and standalone queries never pass an offset.
    if (excerptAt < afterQuestion || start !== 0 || commentary(text, true) ||
        conditionalClause(text) || deniedMotion(text) || deniedIllustration(text)) return -1
    const answer = text.slice(afterQuestion).trimEnd()
    if (!/^[^，,；;。！？!?：:]+[。！!]?$/u.test(answer) || spokenQuestion(answer) ||
        askingForConfirmation.test(answer) || openQuestion.test(answer) || rhetorical.test(answer) ||
        /是否|能否|还是|或者|要不要|不知|会不会|请|准备|计划|希望|打算|即将|大约|似乎|好像/u.test(answer)) return -1
    // A copula, firsthand observation or completed/ongoing action grounds
    // the object. A bare verb can be an instruction or a future intention.
    const predicate = /^[\s\S]{0,18}?(?:是|我(?:们)?看[到见]|(?:指向|拿出|取出|举起|摆出|展示|放|摆|看见|看到)[了着])/u.exec(answer)
    return predicate ? afterQuestion + predicate[0].length : -1
  }
  if (spokenQuestion(text)) return -1
  if (start > 0) {
    // The noun is denied. A second denial, including one attached to
    // the reporting verb, cannot be discarded with the first object.
    const rest = text.replace(/(?:不是|并非)(?=\s*一)/u, '')
    if (deniedMotion(rest) || deniedIllustration(rest)) return -1
  }
  return start
}

function candidates(text, limit = 95, lexical = false) {
  const start = pictureStart(text, limit, -1, lexical)
  if (start < 0) return
  const subjectOnly = lexical && avoidSubstitute(text)
  const hits = []
  const literal = outsideTitles(text)
  for (const [picture, re] of plates) {
    for (const m of literal.matchAll(re)) {
      // A named subject in “X 的照片” may still be identified. Never use the
      // recipient or the photograph itself to infer a camera or a scene.
      if (subjectOnly && !/^\s*的\s*[照相图]片/u.test(literal.slice(m.index + m[0].length))) continue
      if (relevant(text, picture, m, start)) hits.push({ picture, word: m[0], index: m.index })
    }
  }
  // Explicit subjects outrank generic tools and data. Preserve the
  // original spelling and offset in every case, including Latin names.
  hits.sort((a, b) => a.index - b.index)
  return hits
}

// A cached or suggested heading may cover more than the matched noun.
// Check the same registered words in this excerpt and their original
// positions. A declined reward cannot supply an ungrounded picture.
function rewardOnly(label, source, offset, picture, word) {
  let rejected = false, independent = false
  for (const [key, pattern] of plates) {
    if (key !== picture) continue
    for (const hit of label.matchAll(pattern)) {
      if (hit[0] === word) return false // checked occurrence by occurrence below
      const at = offset + hit.index
      if (virtualItem(source.slice(0,at), hit[0], source.slice(at+hit[0].length))) {
        if (word.includes(hit[0])) return true
        rejected = true
      } else independent = true
    }
  }
  return rejected && !independent
}

// A cached spread can outlive the sentence that justified its short
// label. Recheck the selected word and the current public source without
// choosing a different picture or using a noun from outside the label.
export function retainedPicture(text, detail, { word, picture }) {
  if (typeof word !== 'string' || !word.trim() || !supportsStockCue(picture, word)) return false
  const start = pictureStart(text)
  if (start < 0) return false
  const literal = outsideTitles(text)
  const source = detail && detail !== text ? detail : null
  const offset = source ? source.indexOf(text) : -1
  const lower = source ? pictureStart(source, Infinity, offset) : 0
  if (lower < 0) return false
  if (source && offset < 0 && (deniedMotion(source) || deniedIllustration(source))) return false
  if (offset >= 0 && offset !== source.lastIndexOf(text)) return false
  const context = offset >= 0 ? outsideTitles(source) : ''
  if (rewardOnly(literal, context || literal, Math.max(0, offset), picture, word)) return false
  for (let i = literal.indexOf(word, start); i >= 0; i = literal.indexOf(word, i + word.length)) {
    if (!relevant(text, picture, { 0: word, index: i }, start)) continue
    if (offset < 0) return true
    const index = offset + i
    if (context.startsWith(word, index) && relevant(source, picture, { 0: word, index }, lower)) return true
  }
  return false
}

// If a concrete match was declined (sense, denial or repetition), do
// not turn it into a different, unrelated landscape in the fallback pass.
export function mentionsPicture(text) {
  return plates.some(([, re]) => text.search(re) !== -1)
}

export function pictureFor(text) {
  const hits = candidates(text, 95, true)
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
    has(/电影|影院|影片|影库|影视|片单|放映|字幕|胶片|影评|纪录片|片名|观影|导演|剧集|短片|视频/)
  )
    return 'film'
  if (has(/小说|书籍|藏书|图书|书店|书架|读书|书本|书页|阅读|读者/)) return 'books'
  if (has(/情节|剧情/) && has(/口碑/)) return 'film'
  if (has(/相机|拍摄|摄影|照片|拍照|拍张照|拍了张照/)) return 'photo'
  if (has(/睡眠|健康|体检|体温|睡得|心率|血压|脉搏|血糖/)) return 'vital'
  if (has(/锻炼|健身|跑步|增肌|减脂|深蹲|哑铃|杠铃/)) return 'fitness'
  return ''
}

// Context only resolves an ambiguous noun on the present line. It cannot
// reclassify an explicit subject, or lend a film role to an unrelated turn.
function localTopic(hits, context, text) {
  const topic = domain(hits)
  if (topic || !context) return topic
  if (hits.some(h => h.word === '收藏' &&
    !/^(?:里|中|夹|的(?:[这那一]?[部本张]|$)|[，。！？,!?]|$)/u.test(text.slice(h.index + h.word.length)))) return ''
  return hits.length && hits.every(h => /^(?:收藏|报告|数据)$/u.test(h.word)) ? context : ''
}

function subjectChoices(h, topic, text) {
  const { picture, word } = h
  if (dependentTitle(word)) return []
  if (/^(?:收藏|情节|故事|台词|剧情|剧本)$/.test(word)) {
    if (topic === 'film') return word === '收藏' ? ['filmShelf'] : ['cinema']
    if (topic === 'books') return ['book']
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
      return ['subtitles']
    }
    if (/剪辑|剪映|分镜|时间轴/.test(word)) return ['cut']
    if (/影库|影视库|片单/.test(word)) return ['filmShelf']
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
// In a simple sentence the first noun can name a venue or a group,
// while the second names what it supplied. Leave prices, comparisons,
// corrections and compound nouns in their original order.
const ordinaryScore = 5
const qualified = /[比或与和及而但却否非不没费钱元折价]|相较|胜过|优于|取代|替代|换成|虽然|不过|订阅|预算|成本|支付|账单|金额|押金|付款|百分之|[一二三四五六七八九十百千万两]块/u
const supplied = /^(?:馆|房|室|厅|班|课|店|队|团|社)(?:里|内|中)?(?:刚|还|都)?(?:提供|分发|发放|发|配备|配|备有|添置|买|带|摆出|摆放|安装|拿出|展示|有)(?:了|着)?(?:[一两几这那]?[双套张台把本件个枚份])?(?:新|旧|全新)?的?$/u
const course = /^课从[一这那几][篇段首幅套组项轮个]$/u
const provision = /^(?:(?:给|为)\p{Script=Han}{1,4}|\p{Script=Han}{1,3}[员者店室馆厅组队班社上里内]|[你我他她]们?|大家)?(?:刚|新)?(?:提供|分发|发放|配备|备有|添置|买|购买|摆放|准备|拿出|展示|端来|摆上|有)(?:了|着|好)?$/u
let segmenter
function preferObject(first, second, text) {
  if (typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function' || second.index <= first.index || generalSubject(second.word) ||
      !/^\p{Script=Han}{2,32}[。！]?$/u.test(text) || qualified.test(text)) return false
  const end = first.index + first.word.length, stop = second.index + second.word.length
  const tail = text.slice(stop).replace(/[。！]$/u, '')
  const gap = text.slice(end, second.index)
  const overlap = end > second.index && end < stop && !tail
  const object = supplied.test(gap) && /^(?:吃|穿|用|看|读|听)?$/u.test(tail)
  const exercise = course.test(gap) && tail === '开始'
  if (!overlap && (first.index !== 0 || !(object || exercise))) return false
  segmenter ??= new Intl.Segmenter('zh-CN', { granularity: 'word' })
  const words = segmenter.segment(text)
  if (typeof words.containing !== 'function') return false
  const head = words.containing(second.index), last = words.containing(stop - 1)
  if (head?.index !== second.index || !last || last.index + last.segment.length !== stop) return false
  if (!overlap) return true
  // An overlapping hit must cross the boundary of two complete words.
  const previous = words.containing(first.index)
  return previous?.index < first.index && previous.index + previous.segment.length === second.index &&
    head.segment === second.word && (!previous.index || provision.test(text.slice(0, previous.index)))
}

function choose(hits, text, context = '', recent = [], skip = new Set(), history, resolveTie = false) {
  const choices = []
  const topic = localTopic(hits, context, text)
  for (const hit of hits) {
    const { word } = hit
    const weak = abstractNoun.test(word) || /^(?:节奏|速度|历史)$/u.test(word)
    const strong =
      /^(?:深蹲|杠铃|哑铃|增肌|补剂|插件|字幕|剪辑|影库|影视库|收藏|体检报告|相机|照片|拍照|拍张照|拍了张照|安全等级|安全性|账单|服务器|会员费|片单|营养品|网盘)$/.test(
        word,
      )
    if (weak && /^(?:方案|功能|观点|规则|原理|概念|定义)$/.test(word)) continue
    if (/^星球/.test(word) && /^大战/.test(text.slice(hit.index + word.length))) continue
    const score =
      strong || specificWord(word) || word === '对话框' || word === '山水画'
        ? 8
        : hero.test(word)
          ? 7
          : weak
            ? 1
            : word === '数据' || /^AI$/i.test(word)
              ? 3
              : ordinaryScore
    const options = subjectChoices(hit, topic, text)
    for (const [i, picture] of options.entries()) {
      const key = motif(picture, text)
      const age = recent.indexOf(key)
      const blocked = skip.has(picture) || (history ? !history.allows(key, word) : age === 0)
      const penalty = age < 0 ? 0 : [0, 4, 2, 1, 0.5][age] || 0
      choices.push({ hit: { ...hit, picture }, blocked, base: score, score: score - i * 1.3 - penalty })
    }
  }
  const best = Math.max(0, ...choices.map(c => c.base))
  const available = choices.filter(c => !c.blocked &&
    !(c.base < best && (generalSubject(c.hit.word) || c.base < 3)))
  available.sort((a, b) => b.score - a.score)
  // Only break an untouched tie on a completed public line. Keep live
  // captions, cooldown, guided choices and every strong subject intact.
  if (resolveTie && hits.length === 2 && choices.length === 2 && available.length === 2 &&
      available.every(c => c.base === ordinaryScore && c.score === ordinaryScore) &&
      preferObject(available[0].hit, available[1].hit, text)) return available[1].hit
  return available[0]?.hit
}

// Questions, corrections and withheld information always apply to the
// entire source, even if the caption has scrolled past a sentence break.
function blockedSource(text, compact) {
  return (
    withheld(text) ||
    withheld(compact) ||
    commentary(compact) ||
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

// An uncut caption can explicitly contrast two things (“不是 X，而是 Y”)
// or finish a refusal before describing a different, positive action. Let
// only the second object compete, and only after BOTH packets pass this
// test. Never relax the full-source gate for a rolling caption.
function affirmativeStart(text) {
  const clause = /^([^，,。；;！？!?]{0,12}?)(不是|并非|没去|没有)([^，,。；;！？!?]{1,20}?)(?=[，,]?而是|[，,](?:是|只|现在|其实|(?:我们?|[他她]们?)?在))/u.exec(text)
  if (!clause || /[0-9０-９元块]|公开|投屏|展示|允许|授权|隐私|确认|证实|核实|同意|把握|确定|批准/u.test(clause[0]))
    return -1
  if (blockedSource(text, text.replace(/[\s\p{Cf}]/gu, '')) || unreliable.test(text)) return -1
  const [, before, , object] = clause
  const tail = text.slice(clause[0].length).replace(/^[，,]/u, '')
  // A locative restriction after a completed negative is not by itself
  // a prerequisite. A later 才/才能 or any other condition still vetoes.
  const locative = clause[2] === '没去' && /^只在/u.test(tail) && !/才|条件|允许|批准|授权|展示|公开/u.test(tail)
  if (conditionalClause(before + object) || conditionalClause(locative ? tail.slice(1) : tail) || deniedMotion(tail))
    return -1
  return text.length - tail.length
}

function liveHits(p) {
  if (
    !p ||
    p.final ||
    p.clear ||
    p.private ||
    p.allowArt === false ||
    p.draft ||
    p.withdrawn ||
    p.provisional ||
    p.verifiedShort ||
    p.speakerReview ||
    (p.clipped && (p.continued !== true || p.pictureSafe !== true || p.final !== false)) ||
    typeof p.text !== 'string' ||
    p.text.length > 192 ||
    Array.from(p.text).length > 96
  )
    return
  const start = liveSourceSafe(p.text) ? 0 : p.clipped ? -1 : affirmativeStart(p.text)
  if (start < 0) return
  // Match against the complete visible context first, including any
  // negation or disambiguating suffix. Select from the recent words only.
  // The 64–96 glyph rolling window leaves room for left context even
  // when the recognizer supplies no punctuation.
  const hits = candidates(p.text, 192)
  return hits?.filter(
    (h) =>
      h.index >= start &&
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
        subjectChoices(h, localTopic(stable, context, event.text), event.text).includes(existing.picture),
    )
  if (held && (elapsed < 3800 || held.index + 12 >= stable.at(-1).index))
    return { ...existing, index: held.index }
  // Advance only to something said after the held subject. Don't bounce
  // back to an earlier illustration when a long tail is still visible.
  const pool = held ? stable.filter((h) => h.index > held.index) : stable
  if (held) skip.add(existing.picture)
  if (rolling) pool.reverse()
  const focus = depictedSubject(stable, event.text)
  const chosen = choose(focus && pool.includes(focus) ? [focus] : pool, event.text, context, recent, skip)
  if (!chosen) return held ? { ...existing, index: held.index } : undefined
  return chosen.word.length <= 8 ? chosen : undefined
}

// A projected excerpt can start midway through a source clause. The
// containing text may veto a picture, but never donate words to its title.
function eligible(entry, row) {
  if (
    excluded(row) ||
    excluded(entry) ||
    typeof row.text !== 'string' ||
    !row.text.trim() ||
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
  if (!hits || row.text === entry.text) return hits
  const start = row.text.indexOf(entry.text)
  if (start < 0 || start !== row.text.lastIndexOf(entry.text)) return
  const lower = pictureStart(row.text, Infinity, start)
  if (lower < 0) return
  const literal = outsideTitles(row.text)
  return hits.filter((hit) => {
    const index = start + hit.index
    const sentence =
      row.text
        .slice(0, index)
        .split(/[。！？!?]/u)
        .at(-1) + row.text.slice(index).match(/^[^。！？!?]*[。！？!?]?/u)[0]
    return (
      !spokenQuestion(sentence) &&
      literal.startsWith(hit.word, index) &&
      relevant(row.text, hit.picture, { 0: hit.word, index }, lower)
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
    !retainedPicture(entry.text, row.text, cue)
  )
    return
  if (entry.text !== row.text && row.text.length > 95) return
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

// A change early in a talk should not mirror every illustration below it.
// On the board, lead with a physical object or activity, or let the reader
// see the text before an abstract idea. The standalone album alternates.
const objectFirst = new Set([
  'camera','cinema','filmShelf','cut','sound','meal','delivery','cabinet','sport',
  'squat','weights','book','mail','automaton','clock','river','garden',
])

export function illustrateRows(entries, rows, shots, feelings, directions, board = false) {
  const busy = new Map(shots.map((s) => [s.id, s]))
  const recent = []
  const history = plateHistory()
  let context = '',
    ordinal = 0
  for (const [i, p] of entries.entries()) {
    const row = rows[i]
    // Exact restatements must not rotate through alternative pictures. Only
    // compare public text; a blocked turn cannot influence the next choice.
    const hits = eligible(p, row)
    if (!hits) {
      context = ''
      continue
    }
    const bare = hits.some(h => h.word === p.text.trim())
    if (!history.advance(sameTurnKey(row.text, p.text), bare)) continue
    const cue = directions?.get(p.id)
    const guided = directionFor(cue, p, row, hits, localTopic(hits, context, p.text))
    // Only an independent, automatic introduction may yield to an
    // explicit assessment. Leave originals, directions and sequences alone.
    const pace = !cue && !p.artSlot && !p.manual && !p.live && !p.sceneLabel &&
      (!p.image || (p.autoPhoto === true && localPrints.has(p.image) && !p.manualPhoto &&
        !p.approved && !p.reviewed && !p.source && !p.candidate && !p.credit && !p.provider)) &&
      (p.text === row.text || row.text === p.text + '。') &&
      (!p.detail || p.detail === p.text || p.detail === row.text) && elapsedPace(p.text)
    const alone = pace && (!busy.has(p.id) || !shots.some(s => s.owner === p.id && s.id !== p.id))
    const measured = alone && hits.find(hit => hit.picture === 'clock' && hit.index < pace.end)
    const focus = measured || depictedSubject(hits, p.text)
    const resolveTie = !cue && !busy.has(p.id) && !p.image && !p.artSlot &&
      p.text === row.text && (!p.detail || p.detail === p.text)
    const local = hits.length
      ? choose(focus ? [focus] : hits, p.text, context, recent, new Set(), history, resolveTie)
      : undefined
    // Directions and local suggestions share one budget. A specific craft
    // can displace its medium, but a request for a text page stays text.
    const useGuide = guided && history.allows(motif(guided.picture, p.text), guided.word) &&
      (guided.picture === 'verse' || (focus ? guided.word === focus.word :
        !(generalSubject(guided.word) && local && specificWord(local.word))))
    const hit = useGuide ? guided : local
    context = domain(hits)
    if (!hit) continue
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
        !(hero.test(word) || /工作流|电影|放映|影片|影视|胶片|插件|程序|软件|代码|编程|字幕|模型/u.test(word) ||
          (current.kind === 'media' && (specificWord(word) || focus?.word === word))))
    )
      continue
    if (!current && feelings.has(p.id)) continue
    if (picture !== 'verse') {
      const key = motif(picture, p.text)
      history.show(key, word, bare)
      recent.unshift(key)
      recent.length = Math.min(recent.length, 5)
    }
    const variant = picture === 'verse' ? 'quote' : motif(picture, p.text).split(':')[1]
    const layout = useGuide && cue.layout
    const side = (board && picture !== 'verse' ? objectFirst.has(picture) : ordinal++ % 2) ? 'left' : 'right'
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
