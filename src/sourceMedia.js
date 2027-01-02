import { transferSubject } from './pen/transferSubject.js'

// A veto on substitutes, never a grant to show, send or search for a file.
// An unbound photograph request may still pass the normal public lookup.
// A specific source needs its own authorized match or a manual selection.
const possible = /[图表照影视像画页片件录拍景]/u
const lead = /^(?:好[的了]?|现在|这次|这里|接下来|下面|我们|大家|给大家|给我|让我|我[想要]|麻烦你?|帮我|能否?|可[以否]?|先|再|直接|只|就|来|还是|原样|优先|在线){0,5}/u
const display = /^(?:[切换翻][回到]|打开|播放|放(?!学|假|松|弃)|出示|展[示出](?!柜|架|区)|显示|上屏|投[放屏]|调[出取]|拿出|选[用择取]?|(?:使|沿|改|采)?用|保留|留[下着]|看(?!过|到|见|了)|欣赏)(?!了|过|着)/u
const search = /^(?:在|从)?(?:网上|线上|公[共开]图库|图库|网络上|上网|联网)?[里中]?(?:查找|搜[索寻]?|找)(?!了|过|到|着)/u
const after = /(?:放(?:一下|上来|出来|上去|到画布上)|拿出来|调出来|[切换投放]到.{0,6}屏(?:幕)?上?|投屏|上屏|展示|保留(?:下来|好|着)?|留[下着]|用原件|别替换|不要[动换]|不要重画)(?:吧|一下|就好|就行)?$/u

function request(clause, body, observed) {
  if (display.test(body) || search.test(body) || after.test(body)) return true
  if (observed) return false
  return /^(?:我(?:们)?)?只要/u.test(clause) ||
    /(?:可以?|允许)(?:使|选|采)?用(?:公开|公共)(?:资料|图库|图片)$/u.test(clause) ||
    (body !== clause && /^(?:[一几两这那][幅张段页]|到.{1,12}页)/u.test(body))
}

const photograph = /照片|相片|实景(?:图|照|$)|实物照|[实航抓原]拍(?:[图照]|画面|$)|现场照|[侧正背]面照|全景图/u
const original = /原(?:件|片|图|页|照片)|原始(?:图|照|视频|影像)|截图|截屏|扫描件|现场.{0,8}录像|实况(?:录像|视频)|实拍(?:的)?(?:照片|视频|录像|图像|影像|画面)/u
const captured = /(?:拍(?:下|摄|到|好)?|录(?:下|制|到|好)?)(?:过|给[你我])?的/u
const specific = /(?:上传|提交|提供|发来|传|发|带来)(?:过|给[你我])?的|(?:这|那|该|上|下)一?[张幅份段页组]|(?:我|我们|自己|刚才|之前|先前|上次)的|第[一二三四五六七八九十百\d]+页/u
const document = /(?:资料|手册|文件|讲义|课件|画册|文档|附件|材料|幻灯片|PDF|PPT)(?:中|里|内|上|的|第)/iu
const visual = /照片|相片|影像|视频|画面|录像|实拍|图片|[张幅页]图|[这那该]页|[图页](?:片|里|上|中|$)|第[一二三四五六七八九十百\d]+页/u
const discussion = /(?:图|相片|照片|图片)(?:中|里)?的?(?:构图|比例|亮度|颜色|色彩|色调|分辨率|尺寸|格式|保存|文件名|名称|编辑|按钮|打印|导出|拍摄|识别|处理|墙|纸|框|集|册|滤镜|教程)|用照片(?:演示|说明|解释)/u
const takingPhoto = /(?:用|拿).{1,8}(?<!实|抓|航)拍(?:摄|下)?(?!的).{0,8}照片|拍(?:[一几两\d]+张)?照片/u
// Here the photograph is the reference, not the requested output. Leave
// each existing eligibility check in place, including publication rights.
const illustration = /^(?:使|改|采)?用(?:一?[幅张个])?(?:手绘|速写|插画|插图|简笔画|示意图|素描|水彩[画图]|水彩插图)|^(?:使|采)?用.{0,12}照片(?:作[为]?|当[做作]?)(?:素材|参考).{0,5}(?:画|绘)/u
const privateMedia = /私人|私密|隐私|没(?:有)?(?:授权|同意)|未(?:经)?授权|不(?:可[以]?|允许|要|能)上传/u

// An account of a page is evidence. Disclosing it and prompting someone to
// open it are separate decisions. Neither follows from a passive reference.
const citation = /如(?:上|下|附)?(?:图片?|图表|表)(?:[一二三四五六七八九十\d]{1,4})?所示|(?:详见|参见|(?<![听看遇望可碰])见)(?:[上下附]?[图表][一二三四五六七八九十\d]{1,4}|[上下附][图表]|(?:手册|附件|报告|文档|课件|讲义|资料)?第[一二三四五六七八九十百\d]{1,5}页)(?:$|中|上|的)/u
const visualSource = /图纸|图表|[照相图]片|画面|视频|录像|幻灯片|示意图|地图|表格|[图表][一二三四五六七八九十\d]{1,4}|(?:^|[上下附]|数据|统计|(?<=[从由据在照]))表|第[一二三四五六七八九十百\d]{1,5}页|[这那该本]一?页|[这那该]一?[张份个]?表格?|(?<![构企试意拼绘制谋])图/gu
const position = /^(?:的?(?:最?[左右][上下]角|最?[左右][侧边]|[上下]方|中[央间心])|[中内]|[里上]面?)/u
const report = /^(?:还|就|也|可以?|能够?|不难|清[晰楚]地?|明确地?|明显地?|详细地?|直接|已经?){0,3}(?:看[到见出]|发现|观察到|读[到出]|显示(?!器|屏)|呈现|反映|展示|记录|给出|所[示列]|标[注出明示的了有]|[画写列印拍](?:着|出|的|了|有))/u
const drawing = /^(?:手绘|绘制|画(?:一|出|下)|(?:按(?:照)?|照着|根据|参考|参照|以|用|把|将).{1,24}(?:画[一成出]|绘制|手绘|描摹))/u

function citedContent(clause, continuation) {
  if (citation.test(clause)) return true
  for (const match of clause.matchAll(visualSource)) {
    const before = clause.slice(Math.max(0, match.index - 15), match.index)
    const tail = clause.slice(match.index + match[0].length)
    const place = position.exec(tail)?.[0]
    const rest = tail.slice(place?.length || 0)
    // An action performed on the document or a comparison to a photograph
    // does not identify the document as the evidence being shared.
    if (/在.{0,12}$/u.test(before) && /^[标画写列印拍](?:了|着)/u.test(rest)) continue
    if (/(?:像|如同|仿佛).{0,6}$/u.test(before) && /一样|那样|似的|一般/u.test(rest)) continue
    if (report.test(rest)) return true
    if (/^(?:的)?(?:标[注识记]|说明|记录)/u.test(rest) && /(?:根据|按照|参[考见]).{0,8}$/u.test(before)) return true
    if (!place || match[0] === '地图') continue
    if (!rest && continuation) return true
    if (/^(?:是|有|出现|坐着|站着|停着|放着|摆着|的.{1,12}(?:是|在|有|已经|位于|着))/u.test(rest)) return true
  }
  return false
}

// A time marker within a reading activity is not a command to open the
// page. Leave explicit requests, including an instruction after it, alone.
const readingOrder = /^(?:翻|看|读)(?:完|到|过)第[一二三四五六七八九十百\d]{1,5}页(?:之后|以后|后|的时候|时|(?:[我你他她]们?)?(?:才|就|再))(.+)$/u
function readingStep(clause, body) {
  if (!display.test(body) || /请|麻烦|帮我/u.test(clause)) return false
  const next = readingOrder.exec(body)?.[1]
  if (!next || /^(?:好|行|够|可以)了?$/u.test(next)) return false
  return !display.test(next.replace(lead, '')) && !after.test(next)
}

// A photograph can itself be the object of a transfer. It is neither a
// camera in use nor an instruction to retrieve or generate another picture.
const mediaObject = /[照相图]片|图纸|截图|原[图片件]|扫描件|影像/u
const sent = /[邮转投交]寄|[寄发送传递交](?:过[来去]|[给出去来回往走到了的])|送达|投[递进到入]|转[发交]|快递(?=[给出到来去了])/u
const incoming = /收到|签收|撤[回下掉销]/u
function transferred(clause, body) {
  const found = mediaObject.exec(clause)
  if (!found) return false
  const left = clause.slice(Math.max(0, found.index - 15), found.index)
  const start = found.index + found[0].length
  const right = clause.slice(start, start + 14)
  // Only a verb attached to the picture can continue a capture action.
  const adjacent = right.replace(/^(?:(?:之|以)?后|然后|接着|再|并且?|就){0,2}/u, '')
  if (sent.exec(adjacent)?.index === 0) return true
  if (/拍(?:摄|下|了|过|完|好)?(?:[一二三两几多\d]*张)?$/u.test(left)) return false
  // “找一张…的照片” may describe a depicted action with its own object.
  // Keep a personal pronoun or recipient bound to the existing source.
  const scene = /[一几两\d]+[张幅]([^你我他她]+)的$/u.exec(left)?.[1]
  if (scene && search.test(body)) {
    const action = sent.exec(scene)
    if (action && scene.length - action.index - action[0].length >= 2 &&
        (!action[0].endsWith('给') || /网上|网络|图库/u.test(body))) return false
  }
  if (sent.test(left) || incoming.test(left)) return true
  if (/^(?:的时候|时|之后|前|后)/u.test(right)) return false
  return sent.test(right) || /^(?:已经?|刚刚?|都|还没|早就)?(?:收到|签收|撤[回下掉销])/u.test(right)
}

// Neutral activity has no requested medium, but it still cannot be replaced
// with an unrelated stock image or sent out for illustration.
export function requestedMedium(text, directOnly = false) {
  const intent = medium(text, directOnly)
  if (intent !== 'activity') return intent
}
export const asksForOriginal = text => requestedMedium(text, true) === 'original'
export function avoidSubstitute(text, publicPhoto = false) {
  const intent = medium(text, false)
  return !!intent && !(publicPhoto && intent === 'photo')
}
// A confirmed act of taking a picture can keep its local action stroke.
// This exception does not apply to stock art, generation or public lookup.
export function reserveDrawing(text) {
  const intent = medium(text, false)
  return !!intent && !(intent === 'activity' && transferSubject(text)?.id === 'camera')
}

function medium(text, directOnly) {
  if (typeof text !== 'string' || !possible.test(text)) return
  let need
  const clauses = text.normalize('NFKC').replace(/[\s\p{Cf}]/gu,'').split(/([,。.!?;:])/u)
  for (let i = 0; i < clauses.length; i += 2) {
    const clause = clauses[i]
    if (!possible.test(clause)) continue
    const real = original.test(clause)
    if ((real || photograph.test(clause)) && privateMedia.test(clause)) return directOnly ? undefined : 'original'
    const body = clause.replace(/^.{0,20}?请(?!教|问|求)/u,'').replace(lead,'')
    if (illustration.test(body)) continue
    const observed = !drawing.test(body) && citedContent(clause, clauses[i+1] === ',' && clauses[i+2])
    const moved = transferred(clause, body)
    if (!observed && !moved && discussion.test(clause)) continue
    // An object can precede a short, isolated instruction in the same turn.
    const follow = clauses[i+1] === ',' && /^(?:麻烦|请|帮我|直接){0,2}(?:放一下|投屏|上屏|调出来|原样保留)$/u.test(clauses[i+2])
    const inspect = moved && /^查看(?!了|过|着)/u.test(body)
    const delivery = moved && !display.test(body) && !search.test(body) && !after.test(body)
    if (!follow && !inspect && (readingStep(clause, body) || delivery)) {
      if (observed && !directOnly) return 'original'
      need = 'activity'
      continue
    }
    const capture = captured.test(clause)
    const bound = capture || specific.test(clause) || document.test(clause) || moved
    const held = /^(?:这|那|这里|画面上)是/u.test(clause) && (bound || real || /实拍/u.test(clause))
    if (!follow && !inspect && !request(clause, body, observed)) {
      if (!directOnly && (observed || (held && (real || visual.test(clause))))) return 'original'
      continue
    }
    if (real || (bound && visual.test(clause)) ||
        (capture && /(?:放|看|展示|上屏|选用)/u.test(clause))) return 'original'
    if (photograph.test(clause) && !takingPhoto.test(clause)) need ||= 'photo'
    else if (observed && !directOnly) return 'original'
  }
  return need
}
