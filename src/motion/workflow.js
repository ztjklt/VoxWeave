import { reserveText } from '../illustrationLexicon.js'
import { commentary, compactSpeech, deniedMotion, outsideTitles, repeatKey, unavailable } from './utterance.js'
import { disputed, isQuestion, unreliable } from '../statementChecks.js'

// Match compound names before their components. A video editor is software,
// whereas a video and a separate editor in the same turn have no single owner.
const software =
  /(?:视频剪辑|视频编辑|视频|录音|剪辑|字幕|表格|文档|绘图|办公|编程|设计|翻译|建模|浏览器|应用|模型|智能|AI)?(?:软件界面|应用界面|应用程序|小程序|客户端|软件|插件|智能体|模型工具|开发工具|编辑器)|(?:视频剪辑|剪辑|录音|字幕|编程|搜索|生成|绘图|文本|翻译|AI)工具|(?:语言|推理|生成式|多模态|大|AI)模型|用户界面|操作界面|图形界面|浏览器|操作系统|(?<!\w)app(?!\w)|(?:手机|桌面|移动|AI)应用(?!于|到|在|场景|领域)|(?<![法司])程序(?!员|化|设计语言)|模型(?!玩具|车|飞机)|应用(?!于|到|在|场景|领域|范围|价值|层面|方面)/iu
const document =
  /(?:调研|研究|实验|测试|分析|年度|季度|财务|项目|工作|审计|检测|调查|评估|数据|项目进度|技术|设计|参考|学习|教学|培训|会议|历史|原始|电子|统计|销售|预算|库存|报名|在线|共享)?(?:电子表格|数据表|工作表|表格|报告|文档|资料|讲义|论文|手册|清单)|会议纪要|研究笔记|技术说明书|PDF(?!\w)/iu
const media =
  /(?:教学|演示|培训|采访|课程|会议|现场|原始|配音|短|竖屏|横屏|宣传|剪辑)?(?:视频剪辑|视频(?!会议|通话|聊天)|录像|录音(?!机|笔|室|棚)|电影(?!院|票|节)|影片|短片|音频|音轨|字幕|剪辑(?!师|台)|播客|纪录片)/u
const noun = new RegExp(
  `(?<software>${software.source})|(?<document>${document.source})|(?<media>${media.source})`,
  'giu',
)

const question =
  /[?？]|能否|是否|要不要|能不能|可不可以|会不会|有没有|怎么|为何|为什么|如何|哪[个款种段份]|什么|请问|[吗嘛么](?:[，。!！,]|$)|哪一|多少|几[个份部段]|呢[。.]?$/u
const prospective =
  /假定|假使|倘若|要是|设想|比方说|比如|例如|万一|或许|也可以|应该|不妨|最好|可以|试试|希望|打算|计划|准备|预计|将要|将会|等会|待会|稍后|以后再|接下来会|想要|我想|考虑|假想|想象|要用|提议|似乎|好像|(?:我|我们)会|推荐|不如|设若|倘使|请|再说吧|试一下|要不|吧[。！.]?$/u
const denied =
  /保密|不公开|不展示|不上屏|别投屏|别放|不要|还没|没有|并非|否认|并不|不(?:是|要|会|能|再|想|该|用|做|看|知道|确定|支持|打算|建议|推荐|打开|需要|播放|显示|提供)|未(?:完成|发布|曾|使用|确认|公开|验证|核实)|禁止|删除|作废|误报|错误|尚未|暂不|未打开|未播放|未安装|没(?:看|打|用|找|做|发)|别(?:播放|看|打开|展示)|拒绝/u
const reference = /(?:这|那|该|刚才的|前面的|刚刚的|同一|原来那|上面那)一?[个款套份段部张条页]?\s*$/u
const another = /另[一个外款份段张]|新[的建增一]|换一|第[二三四五六七八九十\d]|再一|下一/u
const revisit = /回到|回过头来看|回头再看|重新看|再看刚才|再看之前/u
const inspect = /检查|核对|查看|查阅|搜索|查找|放大|预览|浏览|回放|暂停|定位|筛选|检索/u
// A location can rule out an earlier bill even if the operation is too
// far from the document name to identify a positive gesture.
export const documentLocation = new RegExp(`(?:${document.source})(?:里|中|内|上)`, 'iu')
const documentCheck = inspect.source + '|查询|核查|[查搜找]不到'
const checkBefore = new RegExp(`(${documentCheck})(?:了|一下)?(?:[这那该另]?一?[张份个]?|刚才的)$`, 'u')
const checkInside = new RegExp(`^(?:里面?|中|内|上)(?:还是?|也|都|一直|仍然)?(${documentCheck})`, 'u')
export const declinedCheck = new RegExp(`(?:不|没|未|(?<![特分区])别)(?:再|去)?(?:${documentCheck})`, 'u')

// A payment can be the search term in a document. Identify the scope
// before the bill director treats a financial word as the object.
export function documentInspection(text) {
  const target = document.exec(text)
  if (!target) return
  return text.slice(0, target.index).match(checkBefore)?.[1] ||
    text.slice(target.index + target[0].length).match(checkInside)?.[1]
}

const actions = [
  ['compare', /比较|对比|对照|相比/u],
  ['revise', /修改|修订|更新|修复|替换|调整|改成|改为|重新剪辑/u],
  ['expand', /展开|添加|插入|导入|载入|加载|拆分|分离|叠加|生成|合并|剪切|渲染/u],
  ['inspect', inspect],
  [
    'focus',
    /点击|选择|打开|启动|运行|启用|调用|安装|使用|播放|录制|制作|创建|新建|保存|导出|上传|下载|发布|展示|演示|分享|整理|拿出|提交|完成|写了|拍了|录了|看了|用的/u,
  ],
]

function blocked(row) {
  return (
    row?.id == null ||
    unavailable(row) ||
    commentary(row.text, true) ||
    deniedMotion(row.text) || declinedCheck.test(compactSpeech(row.text)) ||
    reserveText(row.text) ||
    /(?:音频|视频|录音|语音)(?:采样|取样|码率|编码|压缩|协议|格式|信号|接口)/u.test(row.text) ||
    isQuestion(row.text) ||
    unreliable.test(row.text) ||
    disputed.test(row.text) ||
    question.test(row.text) ||
    prospective.test(row.text) ||
    denied.test(row.text)
  )
}

function choose(text, current, objects) {
  const found = [...text.matchAll(noun)]
  if (found.length > 1) return
  const operation = found.length ? text.replace(found[0][0], ' ') : text
  const verb = actions.find(([, re]) => re.test(operation))
  const search = !verb && found[0]?.groups.document && documentInspection(compactSpeech(text))
  const accent = verb?.[1].exec(operation)[0] || search
  const action = verb?.[0] || (search ? 'inspect' : 'focus')
  if (!found.length) {
    // An isolated operation is not enough to keep an unrelated prop moving.
    if (current && verb && /它(?!们)|其中|这个里面/u.test(text) && !another.test(text))
      return { ...current, action, accent }
    return
  }
  const [match] = found
  const label = match[0]
  const kind = Object.keys(match.groups).find((key) => match.groups[key])
  const before = text.slice(0, match.index)
  const named = reference.test(before)
  const fresh = another.test(before)
  const matches = (o) => o?.kind === kind && o.label.endsWith(label)
  if (revisit.test(before)) {
    const choices = objects.filter(matches)
    if (choices.length === 1 && !fresh) return { ...choices[0], action: 'return', accent: label }
    return
  }

  if (
    label === '模型' &&
    !/(?:训练|调用|部署|推理|微调|加载|运行|生成|编程|算法|开发)/u.test(text) &&
    !(named && matches(current))
  )
    return
  // Ambiguous verbs, procedural language and bare filler are not assets.
  if (
    /^(?:应用|程序|报告|资料|剪辑|模型)$/u.test(label) &&
    !(named && matches(current)) &&
    !/(?:[款份套段个部张类]|这批|那批|一批|一组|该|我的|我们的|开发的)[^，。!？,]{0,6}$/u.test(before) &&
    !/(?:打开|启动|运行|安装|开发|创建|下载|导入|查看|提交|撰写|查阅|编辑|保存|整理|发布|上传|导出|展示|预览|播放|完成|调用|训练|部署|编写|写)了?\s*$/u.test(
      before,
    )
  )
    return
  if (
    /法律程序|司法程序|办理程序|申请程序|审批程序|程序正义|程序设计语言|模型玩具|报告一下|资料不足|资料不全|应用数学|应用物理/u.test(
      text,
    )
  )
    return
  if (named && !fresh && matches(current)) return { ...current, action, accent: accent || label }
  return { kind, label, action: 'introduce', accent: accent || label }
}

// Only the current, explicit public reference can extend an object. Keep
// prior subjects solely for an unambiguous, explicitly named return.
export function directWorkflow(rows) {
  const output = [],
    seen = new Set(),
    objects = []
  let current, previous
  for (const row of rows || []) {
    // Never promote a suggestion, refusal or quote cropped out of the label.
    if (blocked(row) || (row.context && blocked({ id:row.id, text:row.context })) || seen.has(row.id)) {
      previous = current = undefined
      objects.length = 0
      continue
    }
    const { id, text } = row
    seen.add(id)
    const key = repeatKey(text)
    if (key && key === previous) continue
    previous = key
    const next = choose(outsideTitles(text), current, objects)
    current = undefined
    if (!next) continue
    const { kind, label, action, accent, owner = id } = next
    current = { kind, label, owner }
    if (action === 'introduce') objects.push(current)
    output.push({ id, owner, kind, label, action, accent, items: [] })
  }
  return output
}
