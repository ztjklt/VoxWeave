import { hasConditionalContext } from '../captionScope.js'
import { supportedAssertion } from '../engine/claimScope.js'
import { evidenceScope, quotedScope } from '../engine/evidence.js'
import { numericPoint, seriousPoint, sourceOnly } from '../pen/intent.js'
import { sharedTerm } from '../speechRelations.js'
import { disputed, unreliable } from '../statementChecks.js'
import { liveSourceSafe, spokenQuestion } from './album.js'
import { separateDenial } from './introContext.js'
import { commentary, deniedMotion, restrictedSpeech } from './utterance.js'
import { suppressAccent } from './visualAccent.js'

// A pause after a discourse marker is different from a question about
// someone or something. Never skip a free-form noun or a reporting verb.
const discourse = /^(?:所以|于是|然后|那么|其实|总之|反正|结果|最后|再?后来|当时|当初|眼下|现在|之前|[昨今前那]天|[这那](?:时|时候|会儿?|次|回))([呢嘛啊呀])?[，,]/u
const alternative = /^(?:不管|甭管|管它)(\p{Script=Han})[不没]\1(\p{Script=Han}{0,2})[，,]/u
// Limit the alternative to a physical condition. A choice of what to
// do, whether to publish, or whether a claim is true cannot be set aside.
const condition = /^(?:[冷热暖凉干湿早晚忙闲远近快慢明暗高低大小轻重]|[起刮停]风|[降下停][雨雪]|[起散]雾|结[霜冰]|打雷|[涨退]潮|[断停通][水电网])$/u

function frameEnd(detail, text) {
  const opener = discourse.exec(detail)
  const end = opener?.[0].length || 0
  const aside = alternative.exec(detail.slice(end))
  if (aside && condition.test(aside[1] + aside[2])) {
    const clause = aside[0].slice(0, -1)
    if (!liveSourceSafe(clause) || deniedMotion(clause) || sourceOnly(clause) ||
        sharedTerm(text, clause)) return 0
    return end + aside[0].length
  }
  // 有没有 contains the negative predicate. It must remain in the
  // contiguous source passed to the original background check.
  return opener && /^[呢嘛]$/u.test(opener[1]) ? end : 0
}

// The complement must describe the surroundings. An abstract absence
// (authority, corroboration, etc.) can govern the assertion that follows.
const site = /^\p{Script=Han}{1,6}[里内外边旁前后上下间口厅场院站馆室湾岸库房楼区园台局头厂]$/u
const place = /^(?:(?:[不甭]管|管它)有|(\p{Script=Han}{2,7}))?没有(\p{Script=Han}{1,4})[，,。；;]$/u
function independentSetting(background) {
  const parts = place.exec(background)
  if (!parts) return false
  const [, location, object] = parts
  if (location && (!site.test(location) || stance.test(location))) return false
  return /^(?:[霜冰浪水电]|[冷暖热潮湿]气|[大暴小微浓]?[风雨雪雾]|信号|空调|阳光|灯光)$/u.test(object) ||
    !!location && /^(?:[人车船树灯]|行人|车辆|窗户|观众|访客)$/u.test(object)
}

const represented = /(?:[剧戏梦片画文稿书话]|小说|故事|视频|剧本|消息|记录|材料)[里中]|虚构|扮演|假装|想象|设想|示例|剧[情本]/u
const directive = /请|务必|必须|麻烦|指令|命令|要求|提醒|代替|改成|强调|配图|上屏|展示|保留|照读|公开|复述|举例|假设|演示|预告|打算|将要|给我|帮我|应当|[该要]|^(?:[把将让您你]|先|别|快)/u
const stance = /[说讲问猜听读念传疑想许盼拟似怕算或能会得将需快据称报]|差[点些]|险些|眼看|几乎|[明改]天|往后|下次|等到|才[怪对]|[吗吧呢嘛]/u

// A location or purpose may qualify the topic. Require an observed
// result, not an instruction ending in 了 or a modal verb + destination.
function observedPoint(text, word) {
  const start = text.indexOf(word)
  const before = text.slice(0, start)
  const after = text.slice(start + word.length)
  const topic = /^(?:(\p{Script=Han}{2,7})的)?(?:所有|全部|[这那]一?[部本台个架艘只支条张件束])?$/u.exec(before)
  if (!topic || stance.test(text) || (topic[1] && !site.test(topic[1]) && !topic[1].endsWith('用'))) return false
  const result = /^(?:我们?)?(?:全?都|统统)?(?:已经?|早已|早就|刚刚?|[昨今前][早晚天]就?)(.+)$/u.exec(after)?.[1]
  if (result) return /^(?:\p{Script=Han}{1,8}了|\p{Script=Han}{1,4}[到进出回入上下]了\p{Script=Han}{1,6})$/u.test(result)
  return /^我们?(?:全都|统统)\p{Script=Han}[进出到入回]了?\p{Script=Han}{1,5}$/u.test(after)
}

// Only a short, separate observation can follow. Require a physical
// state or transition, not a free-form predicate addressed to the crowd.
function settledTail(tail) {
  if (!tail || /^[。！!]$/u.test(tail)) return true
  const next = /^[。！!](\p{Script=Han}{3,16})[。！!]?$/u.exec(tail)?.[1]
  if (!next || directive.test(next) || stance.test(next) || hasConditionalContext(next) ||
      suppressAccent(next) || sourceOnly(next) || !liveSourceSafe(next)) return false
  // Bare motion verbs after a group can be commands, e.g. "大家回来".
  if (!next.endsWith('了')) {
    return /^\p{Script=Han}{1,5}(?:很|还|非常|渐渐|才刚|刚刚?|已经)(?:[早晚冷热暖凉暗亮黑静晴]|[安平宁]静)$/u.test(next)
  }
  const state = /^(?:大家|大伙儿?|人群|\p{Script=Han}{1,5}(?:已经|早已|也|都|才|很|还|渐渐|刚刚))(.+)$/u.exec(next)?.[1]
  return !!state && /^(?:也|都|刚刚?|又)?(?:[早晚冷热暖凉暗亮黑静晴]|[安平宁]静|[开关锁系挂][上下好紧]?|[进出回][来去]|[走散到离][开齐场站家]?|换|解散)了$/u.test(state)
}

// The caller already proved self-ownership, the exact word and the
// illustration veto. This decision only permits an in-place colour change.
// Recheck the original source before examining an unmodified suffix.
export function framedPointWords(item) {
  const { text, detail, performance: { word } } = item
  if (item.locked || item.sceneLabel || item.annotation || item.tag || item.replyTo ||
      item.visualLabel || item.penKey || item.penWord || item.artwork || item.image ||
      detail.length > 95 || !/^[\p{Script=Han}，,。；;！!]+$/u.test(detail) ||
      !/^\p{Script=Han}{6,42}$/u.test(text) || !observedPoint(text, word) || /[和与及]|还有/u.test(text) ||
      directive.test(text) || hasConditionalContext(text) || evidenceScope(text)) return false
  const cut = frameEnd(detail, text)
  const at = detail.indexOf(text)
  if (!cut || at <= cut || at !== detail.lastIndexOf(text) ||
      detail.indexOf(word) !== detail.lastIndexOf(word)) return false
  const background = detail.slice(cut, at)
  if (!independentSetting(background) || directive.test(background) ||
      !settledTail(detail.slice(at + text.length))) return false
  if (!sourceOnly(detail) || represented.test(detail) || restrictedSpeech(detail) ||
      seriousPoint(detail) || numericPoint(detail) || unreliable.test(detail) || disputed.test(detail) || spokenQuestion(detail) ||
      commentary(detail, true) || quotedScope(detail, text) || !supportedAssertion(text, detail) ||
      evidenceScope(detail) !== 'denial' || !liveSourceSafe(text) || suppressAccent(text)) return false
  return separateDenial(text, detail.slice(cut), word)
}
