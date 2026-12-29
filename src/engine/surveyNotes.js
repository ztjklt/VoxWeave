import { interruptsPreview } from '../sceneEvidence.js'
import { fieldTextLimits } from '../outlineText.js'

// These endings still need a proposition. A completed question can instead
// be followed by a factual answer, including one from the same speaker.
export const openSpokenQuestion = (text) =>
  typeof text === 'string' &&
  /(?:是否|是不是|有没有|能否|能不能|会不会|要不要|可不可以|请问(?:一下)?|想(?:请教|问问|问一下)|想确认一下)[\s，,：:。…]*$/u.test(text)

export const questionReset = (text) =>
  /^(?:好[，,、\s]*)?(?:换(?:一?个)?(?:话题|问题|项目)|(?:下面|接下来)(?:我们)?(?:讲|说|谈|看)|回到|再说另一|另一个(?:项目|问题|案例)|答案是|实际情况是|是的[，,。]|对[，,。])/u.test(text.trim())

// A nominal object is still missing, even if ASR put a stop at the cut.
export const openSpokenNegation = (text) => typeof text === 'string' && !openSpokenQuestion(text) &&
  /(?:没有|尚无|并无|并非|不具备|未具备|不具有|不涉及|不包含|不满足|不符合|不属于)(?:(?!是|了|的)[\p{Script=Han}]){0,8}的[\s，,。…]*$|(?:没有|并无|尚无|(?:不|未|没有)(?:具备|具有|涉及|包含|满足|符合|属于))[\s，,。…]*$/u.test(text)

// In isolation recognise only short nominal forms. A new speaker saying
// “学校调整入学条件” or a full denial is an independent statement.
export function bareSpokenObject(text) {
  const words = text.trim().replace(/[。！!，,\s]+$/u, '')
  return /^(?:[\p{Script=Han}]{1,3}性|实施|执行|施工|准入|入学|验收|法律|现场|基本|必要|相关|具体|的){0,3}(?:要求|条件|规定|依据|效力|义务|资格|权限)$/u.test(words) &&
    !/^(?:有|无|是|不|可)|没有|并非|并无|[已未须需应]|具备|符合|取消|缺乏/u.test(words)
}

// With a known prefix the modifier can be longer than an isolated noun.
// Keep the rest of the same final and do not edit the ASR source row.
export function afterSpokenNegation(previous, current) {
  if (!openSpokenNegation(previous) || questionReset(current)) return current
  const first = /^\s*([^，,。！？!?；;\n]+?)([，,。！？!?；;]+\s*|(?=(?:就|才)(?:要|必须|能|可以|不能)|否则)|$)([\s\S]*)$/u.exec(current)
  if (!first || /[？?]/u.test(first[2])) return current
  const words = first[1].trim()
  const qualifiedObject = /^(?:法律|行政|现场|独立|履约|实际|直接|强制|执行|实施|技术|经济|安全|施工|配套|其他|任何|相关|基本|必要|相应|的){0,5}(?:要求|条件|规定|依据|效力|义务|资格|权限|能力|责任|证据|许可|基础|约束力)$/u
  // On a hard cut ASR may restart the predicate (“没有法律的” /
  // “有强制性要求”). Do not decide which half is true. Exclude the
  // ambiguous excerpt only, keeping questions and new subjects intact.
  const restart = /^(?:有|具有|具备)(.+)$/u.exec(words)
  const object = restart && /的[\s，,。…]*$|(?:具备|具有)[\s，,。…]*$/u.test(previous)
    ? restart[1] : words
  if (!bareSpokenObject(object) && !qualifiedObject.test(object)) return current
  const rest = first[3]
  const lead = previous.trim().replace(/[，,。…]+$/u, '').split(/[。！？!?；;]/u).at(-1)
  const conditional = /如果|假如|只要|只有|除非|要是|一旦/u.test(lead)
  if (/^(?:那么|那就|就|才|否则|所以|因此)/u.test(rest) ||
      (conditional && /^[，,]/u.test(first[2])))
    return rest.replace(/^[^。！？!?；;]*(?:[。！？!?；;]|$)\s*/u, '')
  return rest
}

// The captures are literal stretches of dictation. In particular, “还行”
// describes an observation; it does not establish restoration or protection.
const count = /(?:[1-9]\d{0,2}(?:,\d{3})|[1-9]\d{0,5}|[一二两三四五六七八九十][零一二两三四五六七八九十百千万]{0,6})多?/.source
const extent = new RegExp(
  '^(?:这个是|这里是|这是)((?:[\\p{Script=Han}]{1,6}(?:三角洲?|流域|沿海|片区|地区|市|区|县|湾)(?:其中)?)?' +
  '(?:一个|一片|一处)(?:滨海|沿海|河口)?湿地[，,]?(?:的?面积)?(?:大概|大约|约)?(?:有|为)?' +
  count + '(?:公顷|亩))[。！!]?$',
  'u',
)

// A location and a complete area are enough to introduce the landscape.
// A comparison, a unit in flight, or a question about its size is not.
export function wetlandExtent(source) {
  if (typeof source !== 'string' || interruptsPreview(source) ||
      /不|无|未|否|别的|另一|有人|据说|假设|([十百千万])\1/u.test(source)) return
  const point = extent.exec(source.trim())?.[1]
  if (point && point.length <= fieldTextLimits.point) return { label: '湿地原状', points: [point] }
}

const feature = new RegExp(
  '(?:(?:沿岸|两岸|岸边)(?:还有|有|的)?|还有)?' +
  '(?:(?:大概|大约|约)有?)?' + count +
  '(?:(?<river>条原生态的?河[涌冲])|亩的?红树林?)' +
  '(?<survival>(?:也|都)?还(?:活着|在|行|好))?',
  'gu',
)

// Check everything outside the captures as well. A report, a different
// site, or a qualifier after a number invalidates the shortcut as a whole.
const introduction = /^(?:这个地区|这个地方|这片湿地|这里|当地|上面|我们(?:就)?(?:评估|调查|考察)过|我们(?:赶紧)?去到那个地方做考察|(?:我们)?发现(?:还是剩下一点点东西可以保护的)?|当时|以前|原先|原来|其实|是有|有)*$/u
const between = /^(?:然后|还有|而且|以及|另外|上面|有)*$/u
const assessment = /^(?:上面|这里的?)?生态价值(?:挺好|很好|很高)的?$/u
// This incomplete transition in the field recording starts a separate
// discussion. Extra words (including a completed claim) need normal handling.
const nextSubject = /^(?:而且|然后)我们把刚才说的(?:法规|规划)(?:上面)?$/u
const gapText = (s) => s.replace(/[\s，,。！!、；;：:]/gu, '')

export function surveyNotes(source) {
  if (typeof source !== 'string' || interruptsPreview(source)) return
  const observations = [...source.matchAll(feature)]
  if (!observations.length || observations.length > 2) return
  const first = observations[0], last = observations.at(-1)
  const prefix = gapText(source.slice(0, first.index))
  const tail = gapText(source.slice(last.index + last[0].length))
  if (!introduction.test(prefix)) return

  const survivor = Boolean(first.groups.survival)
  if (first !== last) {
    const gap = source.slice(first.index + first[0].length, last.index)
    if (!between.test(gapText(gap)) || survivor !== Boolean(last.groups.survival) ||
        Boolean(first.groups.river) === Boolean(last.groups.river)) return
  }
  if (tail && !(survivor ? nextSubject.test(tail) : assessment.test(tail))) return
  // An isolated acreage without a verb could be the object of the next
  // turn (“七百亩红树……被砍了”). Wait for an inventory or an assessment.
  const historicalSurvey = /当时|以前|原先|原来|评估过|调查过/u.test(prefix)
  if (!survivor && !historicalSurvey &&
      (prefix.includes('剩下') || first[0].startsWith('还有') || (first === last && !first.groups.river && !tail))) return
  if (observations.some(([text]) => /([十百千万])\1/u.test(text))) return
  return { label: survivor ? '湿地幸存' : '湿地原状', points: observations.map(([text]) => text) }
}
