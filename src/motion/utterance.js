import { reportedVoice } from '../engine/evidence.js'
import { hiddenSpeech } from '../speechRelations.js'
import { mentionsWording } from '../illustrationLexicon.js'

// Local vetoes only. These helpers cannot authorize a source, edit public
// wording, advance an object or infer a fact. Check the whole original before
// testing any noun taken from a shorter public label.
export const compactSpeech = (text) => text.normalize('NFKC').replace(/[\s\p{Cf}]/gu, '')
export const repeatKey = (text) => compactSpeech(text).replace(/[。.!、,;…]+$/u, '')

// A short label and the public sentence that grounds it are a pair. Distinct
// excerpts of one sentence (and different book titles) are not repetitions.
export function sameTurnKey(text, excerpt = text) {
  return repeatKey(text) + '\n' + repeatKey(excerpt)
}

const restricted =
  /撤回|撤销|收回|作废|保密|私密|私下|不公开|不外传|仅自己|不上屏|不展示|不投屏|不显示|(?:别|禁止|不能|不许|请勿|不要|不得|无需|不再)(?:再|对外|继续)?(?:放|传|公开|投屏|上屏|展示|显示|分享|播出|配图)/u

export function restrictedSpeech(text) {
  if (typeof text !== 'string' || !text.trim() || hiddenSpeech(text)) return true
  const compact = compactSpeech(text)
  return !compact || restricted.test(compact) || hiddenSpeech(compact)
}

export function unavailable(row) {
  return (
    !row ||
    row.private ||
    row.withdrawn ||
    row.draft ||
    row.partial ||
    row.final === false ||
    row.provisional ||
    row.verifiedShort ||
    row.speakerReview ||
    row.captionCheck ||
    row.gapReview ||
    restrictedSpeech(row.text)
  )
}

const reported =
  /引用|引述|转述|复述|引文|原话是|原句是|照着念|误引|传闻|传言|谣言|误传|听(?:人|别人|同事)?说|据(?:称|传|说)|网传|据悉|不属实|未证实|没证实|误报|说反了|错误(?:示范|示例)|(?:有人|[他她]们?)(?:曾经?|刚才|当时)?(?:声称|提议|建议|喊道|问道|说(?:道|过|要|请|[:：]))/u
const aside =
  /^(?:(?:我|这里|先|顺便|再|来)?插一?句|题外话|说句题外话|顺(?:便|带)(?:提一[下句]|一提|说一?[下句])|稍等(?:一下)?|(?:先|暂时|这里先)?(?:歇一?下|停一?下|休息一下))/u
const deferred =
  /待会|等会|下回再|下次再|下(?:一)?(?:节|章|期|段)再|稍后|回头再讲|过会儿|晚点再|之后再|以后再|后面再|先不|暂不|推迟|暂缓|预告|打算|计划(?:明|下|将|要|去|在)|将会|将要|拟于|暂定|(?<![主需重紧简概次])要是|倘使|一旦|万一|除非|只要|只有.{1,22}才|有待|待(?:定|核|确认|批准)|假定|倘若|假使|推测|或许|未必|不确定|尚未|还没定/u

// A quoted work can be an argument of a real action. Mask its *contents* so
// “play <title> video” can use video but a noun in the title cannot win.
// Keep UTF-16 positions identical to the published label.
const title =
  /《[^《》\n]{1,60}》|(?:“[^“”\n]{1,40}”|「[^「」\n]{1,40}」|"[^"\n]{1,40}")(?=(?:这|那|的)?[张部份套个段本款]?(?:表格|文件|文档|报告|讲义|手册|视频|影片|电影|录音|软件|插件|卡片|海报|画册|封面|照片))/gu
export function outsideTitles(text) {
  return text.replace(title, (str) => ' '.repeat(str.length))
}
// Describing a scene in a story may still justify a landscape. A reported
// voice cannot instruct the director, state an amount, or operate a tool.
const operation =
  /[元块]|第.{1,3}笔|改[成为到]|更正|替换|修改|翻[开到回转]|展开|收拢|打开|关闭|播放|发送|启动|安装|导入|删除|展示|查找|核对|执行|指令|命令/u
export function reportedSpeech(text, action = false) {
  const s = outsideTitles(compactSpeech(text))
  if (reported.test(s) || mentionsWording(s)) return true
  if ((action || operation.test(s)) && reportedVoice(s)) return true
  const unquoted = s.replace(/(?:命名为|取名为|名字叫|定名为)“[\p{L}\p{N}·-]{1,16}”/gu, '')
  return /[“”「」『』‘’"《》]/u.test(unquoted)
}

export function commentary(text, action = false) {
  if (typeof text !== 'string') return true
  const s = compactSpeech(text)
  return aside.test(s) || deferred.test(s) || reportedSpeech(s, action)
}

// Limit negation to the action clause. “查不到” is evidence for the lookup,
// and “没想到” can be a spoken contrast. Neither is a refusal to act.
const refusal =
  /(?:并非|不是|并不|没有|并未|未曾|从未|拒绝|否认|无人(?!机|驾驶|售货|值守)|没人|谁也没|禁止|请勿|切勿|不必|不应|不得|不准|不许|不可|不愿|不该|不再|不想|不要|无需|不用|不能|不支持|不需要|不打算|未能|不曾|先别|暂别|(?<![区差特分个类告鉴识])别(?:再|去|把|将|让|看|放|用|动|翻|改|换|打|查|核|画|播|读|说|讲|提|做|点|开|展|传|拍|写|删|加|安装|确认|更正|撤销|执行)|(?:不|没|未)(?:去|看|画|拍|提|谈|讲|说|打开|完成|使用|播放|安装|做|用|拿|带|把|将|收到|寄|送|查|核|改|翻|换|动|放|执行|展示|显示|授权|批准|同意|确认|发生|生效|找到|调整|发布|付款|支付|打印|添加))/u
// The album also checks the prefix ending just before a candidate noun.
const failedHandling = /(?:没|未|不)(?:能)?(?:举(?:起|着|$)|端起|捧起|拿起|拿出|取出)|[举拿端捧]不起/u
export function deniedMotion(text) {
  const compact = compactSpeech(text)
  return refusal.test(compact) || failedHandling.test(compact) || compact.startsWith('而非')
}
