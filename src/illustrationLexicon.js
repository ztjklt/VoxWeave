import { reserveDrawing, requestedMedium } from './sourceMedia.js'

// One small, decorative object per publishing slot. These words are matched
// locally against the public label only. They never steer speech recognition,
// select a chapter or manufacture a new fact, number or step in a process.
export const illustrationLexicon = [
  ['transcript', '声波转文字', '语音识别 语音转写 语音转文字 实时转写 听写 转写记录 逐字稿 语音输入'],
  ['mic', '录音话筒', '录音 收音 麦克风 话筒 音轨 音频 播客 配音'],
  ['proof', '校对铅笔', '校对 校稿 勘误 纠错 订正 批注 审稿 修订稿'],
  ['versions', '版本叠页', '版本 初稿 定稿 草稿 历史记录 迭代 回滚 修订版'],
  ['report', '装订稿', '文档 讲稿 提纲 会议纪要 说明书 研究报告 手稿 论文'],
  ['slides', '演示支架', '演讲 汇报 幻灯片 投影 演示文稿 投屏 演示台 路演'],
  ['board', '分支画板', '画布 思维导图 脑图 白板 黑板 流程图 概念图 关系图'],
  ['photo', '相片', '截图 照片 插画 海报 原图 相册 配图 图像文件'],
  ['feedback', '留言卡', '反馈 评价 访谈 回访 用户意见 留言 访谈记录 意见箱'],
  ['circle', '圆桌讨论', '会议 开会 讨论 研讨会 例会 圆桌会 座谈 小组交流'],
  ['team', '协作拼图', '协作 合作 团队 分工 合作伙伴 协同 共同完成 联合开发'],
  ['idea', '灵感灯泡', '灵感 思考 创意 构思 新想法 启发 头脑风暴 新思路'],
  ['checklist', '记录夹', '测试 试用 验收 评估 检查表 复查 调研 问卷'],
  ['bookmark', '书签索引', '书签 目录 索引 回看 回顾 回放 收藏夹 回到原处'],
  ['lock', '挂锁与钥匙', '隐私 权限 授权 防盗 访问控制 加密 门禁 身份验证'],
  ['mailbox', '邮封', '邮件 邮箱 收件箱 发件箱 信封 通知书 来信 邀请函'],
  ['lab', '实验烧瓶', '实验室 化学实验 试管 烧杯 试剂 取样 溶液 化验'],
  ['sprout', '育苗盆', '种植 植物 幼苗 秧苗 花盆 园艺 栽培 浇水'],
  ['package', '瓦楞纸箱', '快递 包裹 物流 纸箱 发货 配送 运单 寄件'],
  ['bicycle', '单车', '自行车 单车 骑行 骑车 脚踏车 车把 自行车道 骑手'],
].map(([kind, title, words]) => ({ kind, title, words: words.split(' ') }))

// Prefer the specific phrase to an embedded generic noun (会议纪要 > 会议).
// For two separate objects keep the first one the speaker named. Never
// stretch across punctuation. Skip figurative and compound-word collisions.
const entries = illustrationLexicon.flatMap(({ kind, words }) => words.map((word) => [word, kind]))
const categories = new Map(entries)
const mentions = new RegExp(
  entries
    .map(([word]) => word)
    .sort((a, b) => b.length - a.length)
    .join('|'),
  'gu',
)
const avoid =
  /私密|隐去|不公开|保留给自己|别放|禁止|拒绝|避免|停用|无需|取消|未授权|稍后|打比方|举例说|假定|前提是|不要|请勿|仅供|好像|仿佛|比喻|就像|说反|否认|算错|[“「『]/u
// A clause which principally describes the link between two subjects
// should leave room for the line. This gate never asserts a link itself.
const structure =
  /先.{1,22}(?:然后|接着|再).+|因为.+所以.+|(?:为了|为的是|目的是|旨在).+|.+(?:包括|包含|涵盖|分为|归入|归在|属于).+|(?:与|和|跟|同).{1,22}(?:并重|并行|并列|同时推进|相互影响|相关|关联|相连|相比)|一方面.+另一方面|比.{1,16}更(?:快|慢|早|晚|多|少|高|低|贵|便宜|难|好)/u
const nonliteral =
  /打比方|比喻|仿佛|好像|就像|(?<![图画人肖摄影镜头录])像(?:是|一(?!共))|(?:只是|仅是|不过是).{0,12}(?:标题|名字|名称|代号|绰号|昵称|说法|举例|例子)|尚待|待核|推迟|延期|暂缓|下回再|暂不|先别|请勿/u
const unpublish = /(?:不|别|不能|禁止|撤销|取消)(?:对外|再|继续)?(?:公开|展示|播出|上屏|投屏|显示|分享)|撤回|不再授权/u
// Fold only for the veto. Never derive a public character offset or
// rewrite an amount from the normalized text.
const compact = (text) => text.normalize('NFKC').replace(/[\s\p{Cf}]/gu, '')
const deniedAmount =
  /(?:不是|并非|不等于|绝非)(?:(?:实际|已经?|总共)?(?:实付|支付|付了?|扣款|转账|付款|收款|合计)(?:了|的|为)?)?(?:[\p{Sc}+\-−负]|人民币|美元|港币|欧元){0,3}[零〇一二两三四五六七八九十百千万亿壹贰叁肆伍陆柒捌玖拾佰仟萬億\d]/u
// A word being discussed is not a physical object or a file to animate.
// Do not suppress actual named works or a document about vocabulary.
export function mentionsWording(label) {
  return /(?:[”’」』"']\s*(?:的)?(?:意思|解释|含义|定义|拼法)|(?:这(?:个词|几个字|两字|两个字|三个字)|一词)|的(?:释义|拼写|读音|词义|词源))/u.test(label)
}
function reservedContext(label, lexical = false) {
  return typeof label !== 'string' || !label.trim() || mentionsWording(label) ||
    structure.test(label) || nonliteral.test(label) || unpublish.test(label) ||
    (lexical ? !!requestedMedium(label) : reserveDrawing(label))
}
export function reserveText(label) {
  return reservedContext(label) || deniedAmount.test(compact(label))
}

// The general reservation remains strict for amounts, relationships,
// generic artwork and operation cues. Only a selector that checks the exact
// position of a word may use the affirmative side of a noun correction.
const nounContrast =
  /^[^，,。；;!！?？]{0,16}?(?:不是|并非)\s*一\s*[本封册部幅张条台件朵座只把支场款段架辆间枚棵束][\p{Script=Han}]{1,16}?\s*(?:[，,]\s*而?是|而是)\s*(?=\p{Script=Han})/u
const quantitative =
  /[\d\p{Sc}%‰+\-−零〇二两三四五六七八九十百千万亿壹贰叁肆伍陆柒捌玖拾佰仟萬億元角块钱币]|金额|单价|总价|价格|成本|费用|预算|[账帐]单|收据|发票|支票|收款|付款|支付|扣款|转账|交易|余额|代金券|数量|总数|总共|合计|折扣/u
export function pictureOffset(label, lexical = false) {
  if (reservedContext(label, lexical)) return -1
  const text = compact(label)
  if (!deniedAmount.test(text)) return 0
  if (quantitative.test(text)) return -1
  const correction = nounContrast.exec(label)
  if (!correction || deniedAmount.test(compact(label.slice(correction[0].length)))) return -1
  return correction[0].length
}
// Extra predicates for pictures only. A lookup that failed (“查不到”)
// is still a lookup. Do not use this to classify a spoken edit.
export function deniedIllustration(label) {
  return /从来没|未获(?:得)?(?:许可|同意|授权|批准|确认|核实|证实)|未经(?:许可|同意|授权|批准|确认|核实|证实)|(?:不|没|未)(?:举办|召开|开会|参加|出席|发出?|发送|到过|来过|收到|寄出|寄送|登台|使用)|并无|不做|不实/u.test(compact(label))
}

const collisions = {
  slides: /投影(?:矩阵|变换|坐标|空间|算子|面积|映射|函数|向量)|正交投影|投影到/u,
  mic: /话筒效应|音频(?:取样|采样|编码|格式|码率|压缩)/u,
  circle: /会议室/u,
  board: /黑板报/u,
  idea: /反思考试|启发式/u,
  sprout: /植物人|植物神经|种植牙|植物油|植物蛋白|种植体/u,
  lab: /市场取样|取样率|音频取样|信号取样|统计取样/u,
  feedback: /正反馈|负反馈|反馈环|反馈回路|评价函数|评价指标/u,
  bicycle: /单车成本|单车价值|单车价格|人均单车|赛车手/u,
  package: /包裹(?:在|着|住|了)|被.{0,8}包裹|云端配送/u,
  bookmark: /根目录|子目录|文件目录|目录树|索引(?:树|键|值|表|号|列|文件|结构|优化|字段|类型|算法)|倒排索引/u,
  lock: /(?:授权|验证)(?:码|号|字符串)|隐私条款/u,
  versions: /版本(?:号|编号|字符串|格式|字段)/u,
  checklist: /测试(?:版|服|环境|用例|框架|代码|数据集)/u,
  team: /分工作|分工时|团队伍/u,
}

// “Let's discuss …” introduces a subject. It is not evidence that
// anyone is seated in a meeting. Skip that verb and continue scanning
// the public words for the actual subject, in spoken order.
function topicIntroduction(label, at) {
  const left = label.slice(0, at).split(/[。；！？;!?]/u).at(-1).replace(/[\s，,]/gu, '')
  const right = label.slice(at + 2).trimStart()
  if (/^(?:区|群|组|帖|串|版|板块|框|按钮|页|模块|功能|入口|链接|菜单|窗口|话题标签)/u.test(right)) return true
  if (!right || /^(?:了|着|过|会|现场|结束|中|期间|以后|很|一下[。！!]|[。！？、；!?,.;])/u.test(right)) return false
  const leading = left
    .replace(/^(?:好吧|好|那么)/u, '')
    .replace(/^(?:这(?:次|回|里|节课|段|一?节|一?章|一?部分|篇文章)|本[节课章文]|下一(?:节|章|步|部分|段)|第[一二三四五六七八九十0-9]+[节章段])/u, '')
    .replace(/^(?:今天|现在|首先|接下来|下面|接着|然后|最后|其次)/u, '')
    .replace(/^(?:让我们|我们|我|咱们)/u, '')
  return /^(?:今天|接下来|接着|现在|然后|最后|首先|下面|再|先|主要|着重|重点|专门|想|要|将|继续|一起|来){0,4}$/u.test(leading)
}

// A place is the setting only if an arrival names a different registered
// subject. A change to the place itself or an unknown noun leaves it alone.
const site = /(?:园|院|林|场|站|厅|室|房|屋|店|馆|学校|河岸|河边|湖面|海面|水面|路口|街道|门口)$/u
const arrival = /^(?:里|内|中|上|旁边|附近|外面?|门口)?(?:又|也|终于|突然|慢慢|才)?(?:出现|端出|飞来|飘来|走出|开来|搬来|升起|亮起|冒出|停了|多了|摆了|开了)了?([\p{Script=Han}]{2,14})[。！!.]?$/u
const classifier = /^(?:这|那|[一二两三四五六七八九十几数]+)(?:只|艘|架|辆|封|台|把|群|杯|碗|个|盆|朵|枝|本|条|支|张|盏|箱|扇|双)/u
export function resultSetting(word, right, registered) {
  if (!site.test(word)) return false
  const subject = arrival.exec(right)?.[1]
  if (!subject || subject === word) return false
  const noun = subject.replace(classifier, '')
  return registered(subject) || noun !== subject && noun !== word && registered(noun)
}

// Do not make the load into the vehicle or the setting into the action.
// Match this occurrence, so a later independent mention can still draw.
export function backgroundUse(left, right) {
  if (/(?:装满|装着|载着|载有|盛满|塞满|堆满|挂满|放满|摆满|贴着|贴有|绑着)(?:了一?些|了|许多|很多|一堆)?$/u.test(left) &&
      /^的(?:[\p{Script=Han}]{0,3}(?:车|船|箱|盒|柜|架|包|墙|板|袋|篮|筐|桌|台|桶))/u.test(right)) return true
  return /(?:住在|坐在|站在|在)(?:[\p{Script=Han}]{0,4})$/u.test(left) &&
    /^(?:院子|院落|屋子|屋|村庄)?(?:里|内|旁|里面|门口|附近|那边)?(?:正好|一起|正在|刚刚|又|忙着|帮忙)?(?:晾|晒|叠|织|缝|抬|推着|搭|修理|折|收起|收(?=衣|被|伞|拾|袜|鞋)|捡起|扎|搬|接住)[\p{Script=Han}]{1,}/u.test(right)
}

export function illustrationForLabel(label) {
  if (avoid.test(label) || reserveText(label)) return
  let first
  for (const match of label.matchAll(mentions)) {
    if (match[0] === '收音' && label.startsWith('收音机', match.index)) continue
    if (match[0] === '讨论' && topicIntroduction(label, match.index)) continue
    if (backgroundUse(label.slice(0, match.index), label.slice(match.index + match[0].length))) continue
    const kind = categories.get(match[0])
    if (collisions[kind]?.test(label)) continue
    if (!first) {
      // A group convening an event is an actor. Keep two separate
      // objects in spoken order, especially across a pause.
      if (kind !== 'team' || !/^(?:团队|合作伙伴)$/u.test(match[0])) return kind
      first = match
      continue
    }
    const action = label.slice(first.index + first[0].length, match.index)
    const convened = /^(?:已经|已|刚刚|正式|共同)?(?:召开|出席|主持|参加|举办|组织|发起)了?(?:一场|本次|这次|这场)?$/u
    const tail = label.slice(match.index + match[0].length)
    const event = /^(?:$|[\s。！？,.，!?、]|以后|之后|期间|结束|当天|现场)/u.test(tail)
    return kind === 'circle' && convened.test(action) && event ? kind : 'team'
  }
  if (first) return 'team'
}

// An automatic stock print must not bypass a more precise local drawing
// *or* its disambiguation checks. A homonym may intentionally yield no art.
export function deferStockPrint(label, detail) {
  if (!label) return false
  return avoid.test(label) || reserveText(label) ||
    !!(detail && (avoid.test(detail) || reserveText(detail))) ||
    !label.matchAll(mentions).next().done
}
