import { fieldTextLimits } from '../live.js'
import { adjacentPublicFinals, framedNotice } from './publicNotice.js'
import { openSpokenNegation } from './surveyNotes.js'

// Keep the research attribution on the same card as the finding. Its
// spoken preamble plus the complete finding can exceed the projector width.
const research = /^(?:所以|因此)?[，,]?(?:我们通过研究|我们研究了)规划(?:跟|和|与)(?:环境影响评价|环评)(?:其实)?发现[，,：:]?(?:其实)?/u
const law = /^(?:我国|国内)的?环境法(?:里面|里|中)?(?:其实)?也?(?:(?:留下了|留出了|留有)(?:不少的?|一定的?)?空间(?:去)?给公众(?:去)?参与|为公众参与(?:留下了|留出了|留有)(?:不少的?|一定的?)?空间)$/u
const diagram = /^(?:这[个张幅]|该)(?:规划)?流程图(?:其实)?是(?:我们(?:的)?(?:机构|团队)|本机构)(?:用|花)了(?:几|数|[一二两三四五六七八九十])年(?:时间)?(?:整理|梳理)(?:出来|出)的?(?:(?:跟|与|和)生态相关的|生态相关的|生态)(?:一些)?规划的?(?:一个|一套)?流程$/u

// An instruction to look at the diagram carries no claim about approval.
const pointer = /^(?:走完(?:这个|该)流程(?:去到底|到底|走到底)?[，,]?)?(?:大家|请大家)(?:看一看|看一下|看)[，,]?/u
const namedStep = /^(?:那个|这个|这里|这一步)(?:就是|是)(?:环境影响评价|环评)的?(?:那个|这个)?(?:部分|环节)/u
const completion = /^(?:做完|完成)这(?:个|一)(?:部分|环节)(?:之?后)?才(?:可以|能)(?:动工|开工)的?$/u
const explicitGate = /^(?:(?:做完|完成)(?:环境影响评价|环评)(?:之?后)?|(?:环境影响评价|环评)(?:做完|完成)(?:之?后)?)[，,]?(?:项目)?才(?:可以|能)(?:开工|动工)的?$/u

function words(row) {
  return row.text.trim().replace(/[。！!]$/u, '')
}

function opensFrame(row, prior) {
  if (!adjacentPublicFinals(row, prior)) return false
  const line = words(prior)
  // A dangling hypothetical can govern the next final. A complete example
  // (“如果…的话，其实…”) already has its own consequent.
  const condition = /(?:^|[，,。！？!?])(?:如果|假如|假设|倘若|要是|只有)[^。！？!?]*$/u.exec(line)
  if (condition && !/(?:的话[，,]?(?:其实|那么|就)|[，,](?:那么|就|则)).+/u.test(condition[0])) return true
  return framedNotice(row, prior) || openSpokenNegation(line) ||
    /(?:[“「『：:]|不是说|并非|不能说|有人认为|据称|原话如下|做个假设|举个反例|(?:下面|以下|接下来).{0,12}(?:引述|引用|转述|假定|猜测|反例|原话)|(?:我想问|我想知道))[\s，,。]*$/u.test(line)
}

function card(label, point) {
  if (point.length <= fieldTextLimits.point) return { label, points: [point] }
}

export const planningContinuation = row => completion.test(words(row))

export function planningNotes(row, previous, before) {
  if (!adjacentPublicFinals(row, previous) || opensFrame(row, previous) || opensFrame(previous, before)) return
  const text = words(row)
  const study = research.exec(text)
  if (study) {
    const finding = text.slice(study[0].length)
    if (law.test(finding)) return card('讲者的规划与环评研究发现', finding)
  }
  if (diagram.test(text)) return card('生态规划流程图', text)
  if (explicitGate.test(text)) return card('环评与开工', text)

  const point = text.replace(pointer, '')
  const step = namedStep.exec(point)
  if (step && completion.test(point.slice(step[0].length).replace(/^[，,]/u, '')))
    return card('流程中的环评', point)
  // Sometimes the recognizer cuts immediately after the named step. Only
  // this exact antecedent resolves “这个部分”; keep the point on the current final.
  if (planningContinuation(row)) {
    const lead = words(previous).replace(pointer, '')
    if (namedStep.exec(lead)?.[0] === lead) return card('流程中的环评', text)
  }
}
