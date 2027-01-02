import { adjacentPublicFinals, disavowedTurn, introducedScope, reportedVoice } from './engine/evidence.js'
import { reportPending } from './reportPolicy.js'
import { unavailable } from './motion/utterance.js'

// A pause can separate an intention to name something from the name.
// A name always comes from the second line. Do not move the earlier
// speaker's words, a document heading or a vocabulary entry into it.
const declared = /(?:[取起想造]|创造|琢磨|发明|提出)了(?:一?个)?(?:新)?(?:名字|名称|名|术语|概念|词|说法)$/u
const notSettled = /(?:本来|原本|还想|曾想|愿望|似乎|故事里|假定|提议|告诉|请求|提醒|建议|计划|暂定|打算|举例|比如|听说|说过|希望|如果|请|人名|姓名|家人|学生|客户|朋友|孩子|儿子|女儿|同学|同事|老师|医生|先生|女士|网友|嘉宾|参会者|员工|导演|作者|[给为](?:我|咱|你|他|她|人|自己|别人|大家|阿)|[？?“”「」])/u
const direction = /^(?:了|来|走|醒|起|开|过|出|上|住|停|你|我|咱|他|她|人|辆|份|几|俩|这|那|好|外卖|快递|出租|网约|司机|同学|同事|同伴|朋友|家人|哥|姐|别|请)|(?:帮忙|回家|来接|等我|回电|去做|来一下|进来|过来|出去|来帮|拿来|去拿|带来|来吧|开门|报警|回来|想想|试试)$/u

// The grammatical object can be introduced by a classifier rather
// than by one of the familiar nouns below. Require an inanimate topic,
// a personal subject and a completed act of naming in that order.
// The prefix stays in scope for checks on reports and qualifications.
function frontedObject(line) {
  const match = line.match(/(?:^|[，,])([这那]一?[套种款项门道幅张首篇部本段条座台枚支卷组样类]([\p{Script=Han}]{1,8}))[，, ]?(?:我们?|咱们)(?:也|还|就|又|刚刚?|专门|一起)?(?:[取起想造]|创造|琢磨|发明|提出)了(?:一?个)?(?:新)?(?:名字|名称|名|术语|概念|词|说法)$/u)
  if (!match || /[我你他她谁给被帮替请让说]|名字|取名|起名|(?:师|人|者|员|代表|队长|经理|主管|主任|领导|总裁|同伴|队友|邻居|家属|成员|演员|同门|亲戚|大夫|店长|向导|宝宝|小孩|姑娘|亲友)$/u.test(match[2])) return false
  // A comma may follow a first-person statement of completed work.
  // An invitation to suggest a name or a reported choice is insufficient.
  if (!match.index) return match[1]
  const prefix = line.slice(0, match.index)
  return /^(?:我(?:们)?|咱们)[\p{Script=Han}0-9 ]{2,19}(?:了|完成|完毕|[一二两三四五六七八九十几\d]+[遍次天年])$/u.test(prefix) &&
    !/(?:[没别要让想说问听给不]|该|觉得|可能|好像|转述|假如|曾经|以为|记得|之前|原来|看来|劝|算了|万一)/u.test(prefix) && line.slice(0, match.index + 1 + match[1].length)
}

function eligible(row) {
  return row?.recorded === true && typeof row.text === 'string' && row.text.trim() &&
    !unavailable(row) && !reportPending(row) && !row.typed && !row.omittedReview && !row.pending &&
    !row.noRecord && !row.revoked && !row.redacted && !row.needsReview && !row.masked &&
    !row.superseded && !row.suppressed && !row.withheld && !row.removed && !row.cancelled &&
    !row.blocked && !row.deleted && row.allowed !== false && row.public !== false && row.visible !== false &&
    !reportedVoice(row.text)
}

export function previousNamingPhrase(records, index, row, label) {
  if (!Array.isArray(records) || !Number.isSafeInteger(index) || index < 1 || row !== records[index] ||
      !label || direction.test(label)) return
  const lead = records[index - 1]
  if (!eligible(lead) || !eligible(row) || lead.speakerId !== row.speakerId ||
      lead.to == null || row.at == null || !adjacentPublicFinals(row, lead) ||
      introducedScope(records, index - 1) || introducedScope(records, index) ||
      disavowedTurn(records, index - 1) || disavowedTurn(records, index)) return
  const stop = time => typeof time === 'number' ? time :
    String(time).split(':').reduce((s, part) => s * 60 + Number(part), 0)
  const silence = stop(row.at) - stop(lead.to)
  if (!(silence >= 0 && silence <= 1) || notSettled.test(lead.text)) return
  const passage = lead.text.trim().replace(/[。！!，,：:]$/u, '')
  const utterance = passage.split(/[。！!]/u).at(-1).trim()
  if (utterance.length > 35 || !declared.test(utterance)) return
  // '我们' can be the beneficiary of somebody else's choice. Accept
  // a speaker as the subject, or a topical object followed by the speaker.
  const subject = /^(?:(?:其实|于是|后来|所以|这次|当时|然后|最后|今天|刚才|刚刚|接下来|现在)[，, ]?|(?:这|那)[^，,。！？]{0,10}(?:方法|课程|作品|装置|软件|工具|项目|工艺|产品|展览|模型|应用|设计)[，, ]?)?(?:我(?:们)?|咱们)(?:也|还|就|又|专门|刚刚|刚|一起|给|为|[取起想造]|创造|琢磨|发明|提出)/u
  // Retain any preamble for the checks in spokenExcerpt. A literal
  // object can supply the subject without turning “我” into a name.
  const front = frontedObject(utterance)
  if (front) return front
  if (!subject.test(utterance)) return
  // The grammatical subject of “我们想了一个名字” may have been
  // stated in the immediately preceding sentence of that same turn.
  if (/^(?:我们|咱们)(?:取|想|起)了(?:一?个)?名字$/u.test(utterance)) {
    const before = passage.slice(0, -utterance.length - 1)
    if (!/(?:工具|作品|课程|软件|工艺|产品|展览|模型|项目|应用|装置)$/u.test(before)) return
    return before
  }
  return utterance
}
