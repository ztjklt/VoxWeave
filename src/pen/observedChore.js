// Keep the hand, implement and object in one public clause. Actors and
// tense are checked again in actionScope, including on saved illustrations.
const gestures = [
  ['staplePages',
    /(?:(?:拿起?|用|拿着)订书机)?(?:装订(?:好|完)?了?(?:[一这那几][叠沓份摞本])?(?:文件|材料|资料|试卷|讲义|报告)|把(?:[一这那几][叠沓份摞本])?(?:文件|材料|资料|试卷|讲义|报告|[这那]几页)订(?:好|完|在一起|了?起来))/u],
  ['dryTresses',
    /(?:(?:拿起?|用|拿着)吹风机)?(?:吹(?:了吹|干了?|好了?|完了?)?(?:头发|长发)|把(?:自己的?)?(?:头发|长发)吹干)/u],
  ['chalkSweep',
    /(?:踮起?脚(?:尖)?|值日)?(?:(?:拿起?|用|拿着)(?:黑板擦|板擦))?(?:擦(?:了擦|了|完了?|好了?|干净了?)?黑板|把黑板擦(?:干净|了?一遍|好|完))/u],
  ['stoneSkips',
    /(?:(?:用|扔|丢|拿起?|捡起)(?:[一这那块颗片小扁平的]+)?(?:石头|石子|石片|鹅卵石)|往水里)?打(?:了个?|起了?|过)?水漂/u],
]

const patterns = gestures.map(([id, body])=>[id,new RegExp(body.source+'(?=(?:了|啦|呀|啊)?[。！.!]?$)','u')])
const tools = /游戏|软件|系统|虚拟|线上|在线|数字化|电子|云端|屏幕|视频|远程|机械|机器人|自动化/u
const shore = /岸边|水岸|(?:河|江|溪|湖|海|池塘|水库|水塘|水池|水)(?:面|畔|边|旁|里|岸|滩)/u
const pebble = /石头|石子|石片|鹅卵石|水里/u
const loss = /钱|款|工资|积蓄|预算|收入|成本|付出|投入|投资|经费|资金|精力|时间|心血|努力|生意|机会|希望|计划|白费|泡汤|打了?水漂的/u

export function observedChore(label) {
  if (typeof label !== 'string' || label.length > 80 || tools.test(label)) return
  for (const [id,pattern] of patterns) {
    const match = pattern.exec(label)
    if (!match) continue
    const word = match[0]
    const lead = label.slice(0,match.index)
    if (/[去来]$/u.test(lead) && !/了|过|刚|昨天|已经|正在/u.test(label)) return
    if (id === 'stoneSkips' && (loss.test(label) || !pebble.test(word) && !shore.test(lead))) return
    if (id === 'dryTresses' && /[帮给替]|为.+/u.test(lead)) return
    return {id,word}
  }
}
