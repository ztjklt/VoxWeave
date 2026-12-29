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
const deniedAmount = /(?:不是|并非|并不是|不等于|绝非|并不等于)\s*[¥￥$+\-−负]?\s*[\d０-９零〇一二两三四五六七八九十百千万亿]/u
// A word being discussed is not a physical object or a file to animate.
// Do not suppress actual named works or a document about vocabulary.
export function mentionsWording(label) {
  return /(?:[”’」』"']\s*(?:的)?(?:意思|解释|含义|定义|拼法)|(?:这(?:个词|几个字|两字|两个字|三个字)|一词)|的(?:释义|拼写|读音|词义|词源))/u.test(label)
}
export function reserveText(label) {
  return mentionsWording(label) || structure.test(label) || nonliteral.test(label) || unpublish.test(label) || deniedAmount.test(label)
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

export function illustrationForLabel(label) {
  if (avoid.test(label) || reserveText(label)) return
  let first
  for (const match of label.matchAll(mentions)) {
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
