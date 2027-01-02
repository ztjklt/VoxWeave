import { posterContext, withdrawLastPoster } from '../posterVeto.js'
import { hiddenSpeech } from '../speechRelations.js'
import { disputed, isQuestion, unreliable } from '../statementChecks.js'
import { oralReport } from './claimScope.js'
import { change, unsafe } from './spokenCommands.js'
import { unprovenCause } from './transcript.js'

// The relay can remember the shape of an explicit request, never the title.
// The renderer must still match the literal name of the actual visible card.
export function requestedOriginal(text) {
  return typeof text === 'string' && text.length <= 64 &&
    /^(?:请|麻烦)(?:看看?|展示|打开|调出|出示|显示)(?:一下)?([\p{L}\p{N}]{2,26})[。!]?$/u
      .exec(text.normalize('NFKC').trim())?.[1]
}

// Require a positive reading of every clause, including text before a
// comma. Neither a pause nor a lone 了 proves that a lead-in has finished.
// Only accept spatial descriptions, completed results and measurements.
const motion = /^.{2,}(?:[行走跑驶飞游回搬移运送升降涨跌]到|[浮露冒涌]出|[落沉降]下)了?[\p{Script=Han}\d]{2,16}$/u
const background = /(?:[向朝往][东西南北上下左右前后]\p{Script=Han}+|.{2,}的时候)$/u
const settled = /^.{2,}已(?:经)?.+[完好齐妥稳清]了$/u
const measured = /(?:达到|增至|减至|升至|降至)[零一二两三四五六七八九十百千万\d]+[\p{Script=Han}]{1,4}$/u
const framing = /[说讲读念述稿词句话引例写问答令喊叫请听语言演字文信约]|要求|通知|提醒|提示|练习|示范|内容|如下|指示|告诉/u
const conflict = /[图照屏页撤删改换投私密禁错]|[上下前后]一?[步条段次]|仅供|仅限|画面|内部|展示|公开|操作|执行|取消|作废/u
const qualified = /[你您他她这那否勿没未不若假别倘等待吗呢吧]|要是|一旦|只要|只有|除非|万一|以为|希望|打算|必须|接下来|下面|稍后/u

function completed(line) {
  if (!/^[\p{Script=Han}\d]+(?:,[\p{Script=Han}\d]+)*$/u.test(line) || !/[已了]/u.test(line) ||
      framing.test(line) || conflict.test(line) || qualified.test(line) || hiddenSpeech(line) ||
      oralReport(line) || unprovenCause(line) || disputed.test(line) || unreliable.test(line) ||
      unsafe.test(line) || change.test(line)) return false
  const parts = line.split(',')
  return parts.every((part, i) => !isQuestion(part) && !posterContext(part) &&
    (settled.test(part) || measured.test(part) || motion.test(part) ||
      (i < parts.length - 1 && background.test(part))))
}

// Live final only. Never feed the suffix to the journal or infer a missing
// object. Require the same literal removal grammar after resolving 当前.
const picture = '(?:当前的?)?这一?[张幅](?:图片?|照片|原图)'
const removal = new RegExp('^(?:请|麻烦)(?:撤下' + picture + '|[把将]' + picture + '撤下)[。!]$', 'u')
export function finalPosterRemoval(text) {
  if (typeof text !== 'string' || text.length > 512 || !text.includes('撤下')) return false
  const line = text.normalize('NFKC')
  const boundary = line.lastIndexOf('。', line.length - 2)
  const tail = line.slice(boundary + 1)
  if (tail.length > 64) return false
  const last = tail.replace(/[ \t]/gu, '')
  if (!removal.test(last) || !withdrawLastPoster(last.replace(/当前的?/u, ''))) return false
  return boundary < 0 || line.slice(0, boundary).replace(/[ \t]/gu, '').split('。').every(completed)
}

// A completed rehearsal or playback can still introduce somebody else's
// words. Keep the relay's privacy decision even when the stage declines.
export const stagedPosterSpeech = /彩排|排练|模仿|模拟|旁白|配音|录音|音频|录制|回放|重放|播放|播报|广播|原声|台本|剧本|同事|观众|主持人|旁人/u

// Presenter confirmation only. Inspect the entire private final, never a
// suffix of an arbitrary narrative or an object from a later ASR turn.
const explicitBan = /^(?:请|麻烦)?(?:先|暂时)?(?:别|不要)(?:再|继续)?(?:展示|显示)这一?[张幅](?:图片?|照片|原图)[。!]$/u
export function confirmPosterBan(text) {
  if (typeof text !== 'string' || text.length > 128 || !text.includes('。')) return false
  const line = text.normalize('NFKC').replace(/[ \t]/gu, '')
  if (stagedPosterSpeech.test(line)) return false
  const boundary = line.lastIndexOf('。', line.length - 2)
  if (boundary < 1) return false
  const request = line.slice(boundary + 1)
  const lead = line.slice(0, boundary).split('。')
  return explicitBan.test(request) && withdrawLastPoster(request) && lead.length <= 3 &&
    lead.every(sentence => sentence.length <= 26 && completed(sentence))
}
