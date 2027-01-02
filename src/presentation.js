import { approvedPagePhrase, conditionalCue, keepApprovedPages } from './pagePhrases.js'
import { reviewLabels } from './materialPrivacy.js'
import { recheckGrants } from './presentationGrant.js'
import { validateMaterials } from './presentationMaterials.js'
import { grantedProvider } from './artProvider.js'
import { validImageLimit } from './imageLimits.js'
import { matchPresentation, requestsSelection, spokenCropNames, spokenImageName } from './presentationMatch.js'
import { pendingIntent, withheldIntent } from './presentationIntent.js'
import { posterDirection, withoutPosition } from './posterRegion.js'
import { asksForOriginal } from './sourceMedia.js'
import { disavowedRequest, posterAside, posterContext, withdrawLastPoster } from './posterVeto.js'
import { artWithheld } from './pen/intent.js'
import { forecast } from './meetingGraph.js'
import { hiddenSpeech } from './speechRelations.js'
import { disputed, isQuestion, unreliable } from './statementChecks.js'

export const maxCards = 24
export const maxImageData = 24 * 1024 * 1024
export { withdrawLastPoster }
export const maxOutline = 20000
export const emptyPresentation = () => ({ outline: '', cards: [] })

// This exclusion belongs to an old reference, not a card slot. Replacing
// the page or turning off its grant must not bind it to a new document.
export function retainedPosterHolds(holds, before, after) {
  const next = holds?.filter(([id]) => {
    const page = before?.cards.find(c => c.id === id)
    return page?.visibility === 'auto' &&
      after?.cards.some(c => c.id === id && c.src === page.src && c.visibility === 'auto')
  })
  if (next?.length) return next
}

// A damaged card must never silently resolve an ambiguous cue to a different
// poster. Discard the whole set on a bad restore, and never accept remote URLs.
export function safePresentation(doc) {
  if (
    typeof doc?.outline !== 'string' ||
    doc.outline.length > maxOutline ||
    !Array.isArray(doc.cards) ||
    doc.cards.length > maxCards
  )
    return
  const ids = new Set()
  const cards = []
  let remaining = maxImageData
  for (const card of doc.cards) {
    if (
      typeof card?.id !== 'string' ||
      !card.id ||
      card.id.length > 100 ||
      ids.has(card.id) ||
      typeof card.title !== 'string' ||
      card.title.length > 80 ||
      typeof card.keywords !== 'string' ||
      card.keywords.length > 300 ||
      typeof card.src !== 'string' ||
      card.src.length > remaining ||
      !/^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]+={0,2}$/u.test(card.src)
    )
      return
    const { id, title, keywords, src } = card
    ids.add(id)
    remaining -= src.length
    const { visibility, sectionId, region, credit, quickGranted, excluded, cueHints } = card
    const { reviewReason } = card
    if (reviewReason !== undefined &&
        (typeof reviewReason !== 'string' || !Object.hasOwn(reviewLabels, reviewReason) || quickGranted)) return
    if (excluded !== undefined && typeof excluded !== 'boolean') return
    if (excluded && visibility !== 'private' && visibility !== 'manual') return
    if (doc.version !== 2 && quickGranted) return
    if (quickGranted !== undefined && typeof quickGranted !== 'boolean') return
    if (quickGranted && (visibility !== 'auto' || excluded || region)) return
    if (cueHints !== undefined && (!quickGranted || typeof cueHints !== 'string' || cueHints.length > 300))
      return
    if (visibility !== undefined && !['private', 'auto', 'manual'].includes(visibility)) return
    if (sectionId !== undefined && (typeof sectionId !== 'string' || sectionId.length > 100)) return
    if (credit !== undefined && (typeof credit !== 'string' || credit.length > 120)) return
    if (
      region !== undefined &&
      (!Array.isArray(region) ||
        region.length !== 4 ||
        region.some((n) => !Number.isFinite(n) || n < 0 || n > 1) ||
        region[0] >= region[2] ||
        region[1] >= region[3])
    )
      return
    cards.push({
      id,
      title,
      keywords,
      src,
      ...(visibility && { visibility }),
      ...(reviewReason && { reviewReason }),
      ...(quickGranted && { quickGranted: true }),
      ...(excluded && { excluded: true }),
      ...(cueHints && { cueHints }),
      ...(sectionId && { sectionId }),
      ...(credit && { credit }),
      ...(region && { region: [...region] }),
    })
  }
  return keepApprovedPages(doc, recheckGrants(validateMaterials(doc, cards)))
}

export const activePresentation = (desk) => (desk?.presentationOff ? undefined : desk?.presentation)

// Only a fresh, explicitly configured launch carries this one-use permission.
// The field is consumed before creating the session and is never archived.
export function launchArt(choice, canDraw) {
  if (!choice) return {}
  if (choice.presentation)
    return { desk: { presentation: choice.presentation }, startExploring: true, autoArt: false }
  const { library, autoArt, artLimit, artGrant } = choice
  return {
    library,
    autoArt,
    ...(autoArt &&
      canDraw &&
      validImageLimit(artLimit) && {
        startArtLimit: artLimit,
        ...(artGrant && { artGrant }),
      }),
  }
}

export function initialArtLimit({ id, showcase, autoArt, artGrant }, desk, request) {
  return !id && !showcase && autoArt === true && !activePresentation(desk) && grantedProvider({ artLimit: request, artGrant })
    ? request
    : 0
}

function certain(text) {
  return (
    text &&
    !hiddenSpeech(text) &&
    !isQuestion(text) &&
    !unreliable.test(text) &&
    !disputed.test(text) &&
    !forecast({ text }) &&
    !/(?:当|等到?)(?:我|你|讲者|大家|主持人).{0,5}(?:说|讲|提到|听到)|听到.{1,30}(?:时|再|才)|(?:计划|准备|打算).{0,12}(?:展示|出示|播放|放出|介绍|打开|看)/u.test(
      text,
    ) &&
    !/[?？]|待定|不太确定|不一定|未必|还没|也可能|能不能|要不要|是否|将会|没有|并不|我(?:们)?(?:将|会|打算|准备)(?:给大家)?(?:展示|放|讲|介绍)|(?:接下来|下面|一会儿?|后面).{0,8}(?:将|会|准备|打算|想|再)/u.test(
      text,
    )
  )
}

// Speech-only variants never become document prompts or stored card aliases.
function displayMatch(text, cards, options) {
  return matchPresentation(text, cards, { ...options, localNames: true })
}

// A single voiced pause can interrupt a verbatim reading. Require every
// printed character, in order, and no surrounding instruction or qualifier.
// Neither a caption nor a manual alias can gain a new way to select a page.
function pausedReading(text, cards) {
  if (!/[嗯呃]/u.test(text) || !certain(text)) return
  const line = text.normalize('NFKC').replace(/[ \t]/gu, '')
  const halves = /^(\p{Script=Han}{4,20}),(?:嗯|呃),(\p{Script=Han}{4,20})[。!]?$/u.exec(line)
  if (!halves) return
  const sentence = halves[1] + halves[2]
  const hit = displayMatch(sentence, cards)
  if (!hit || !approvedPagePhrase(hit, sentence)) return
  for (const other of cards) {
    if (other !== hit && (other.src === hit.src || displayMatch(text, [other]) || displayMatch(sentence, [other])))
      return null
  }
  return hit
}

function clauseCue(text, cards, previousText) {
  if (!certain(text)) return null
  if (
    previousText &&
    /(?:不要|先别|先不|稍后|待会儿?|等会儿?|还没|未必|可能|假设|如果)(?:给大家)?(?:展示|播放|放|看|讲|介绍|再看)?[，,\s]*$/u.test(
      previousText,
    )
  )
    return null
  return displayMatch(text, cards, { previousText: certain(previousText) ? previousText : '' })
}

// Retrospective descriptions of a mistake can belong to the image being
// explained. A presenter may still have issued a complete display instruction
// BEFORE the comma. Do not promote the reported error to a caption or a fact.
const exampleOfError =
  /^(?:前面|之前|刚才|先前|当时|原来|上面|原先|那时)(?:我|他|她|我们|讲者|对方|不小心|故意|曾经|误将){0,3}(?:说|写|听|读|念|记|识别|转写|讲|标|打)(?:错|反)了?的/u
const displayRequest =
  /^(?:但是|不过|可是|那么|好|所以|现在|接下来|下面|这里|给大家|请|各位|同学们?|大家|你们?|我们|您|可以|一起|来|再|先|直接|麻烦|就){0,7}(?:看(?:一下|看|一眼)?|展示|打开|播放|调出|出示|放出)/u
const quotedCommand =
  /[“「『"‘'].*(?:展示|看|播放|打开|调出|放出|放大)|(?:举例|例如|比如|假如|假设|如果|示范|原话|指令|命令|说了?一句|转述|引用|写着|写道|(?:他|她|有人|主持人|老师|讲者)(?:刚才|之前|曾经)?(?:说|让|要求|提议|叫)|我说|说的是|说过).{0,48}(?:看|展示|放|打开|调出|留意|注意)|(?:这句|这条)(?:话|指令|命令|口令)(?:是|只是|仅仅是|只作)/u
const stopDisplay =
  /先别|请勿|不要|先不|暂不|暂缓|不必|不该|不可|不想|不能|不会|不需要|不用|别放|别看|别展示|不对|别打开|跳过|稍后|待会|等会|等下|晚点|下次|以后再|之后再|改口|撤下|说错了[，,。！？]|[?？]/u

function standaloneRequest(part, cards, previousText) {
  const comma = part.search(/[，,]/u)
  if (comma < 0) return
  const tail = part.slice(comma + 1).trim()
  if (!exampleOfError.test(tail)) return
  if (!displayRequest.test(part) || stopDisplay.test(part) || isQuestion(part)) return null
  const head = part.slice(0, comma)
  const hit = clauseCue(head, cards, previousText)
  if (!hit) return null
  // The suffix may itself refer to a different original. Only the first,
  // exact spoken request can provide the image. Never use the error as a cue.
  const rest = tail.replace(exampleOfError, '')
  if (displayMatch(head + '。' + rest, cards) !== hit || !certain(rest)) return null
  return hit
}

// A later sentence may explain the picture without repeating its name.
// Accept only a complete, unqualified statement about this very image.
// No part of that statement becomes a cue for publishing a new asset.
function describedError(text) {
  const line = text?.trim().replace(/[。！!.]+$/u, '')
  if (!line || line.length > 48 || hiddenSpeech(line) || isQuestion(line)) return
  const ref = /^(?:(?:现在|注意|请注意|这里|刚才|刚刚|前面)(?:的)?[，,]?){0,2}(?:这(?:一)?(?:张|幅|个)(?:截图|照片|图片|图表|图|表)|这一?页|该图|此图|图(?=[中上里])|(?<=刚才|刚刚)那(?:一)?(?:张|幅)(?:截图|图片|图))(?:上|里|中)?(?:的|把|将)?/u
  const match = line.match(ref)
  if (!match) return
  const claim = line.slice(match[0].length)
  if (/^(?:只是|就是|是|属于|展示的是)(?:一[个次例]|个)?(?:此前的|之前的|原来的)?(?:错误示例|错误示范|反例|错误案例|错误例子|误识别|误转写)$/u.test(claim))
    return /识别|转写/u.test(claim) ? 'recognition' : 'mistake'
  if (
    /^(?:时间|日期|数字|金额|数值|数据|单位|方向|位置|顺序|名称|文字|标注|标题|结果|箭头)?(?:有误|是错的|不正确)$/u.test(claim)
  )
    return 'mistake'
  const error = claim.match(
    /^(?:时间|日期|数字|金额|数值|数据|单位|方向|位置|顺序|名称|文字|标注|标题|结果|箭头)?(?:之前|先前|刚才|原来|被|曾经){0,2}(识别|转写|听写|转录|提炼|写|印|算|标|画|记|填|打|抄|弄|排)(?:错|反)了?(?:时间|日期|数字|金额|数值|数据|单位|方向|位置|顺序|名称|文字|标注|标题|结果|箭头)?$/u,
  )
  if (error) return /识别|转写|听写|转录|提炼/u.test(error[1]) ? 'recognition' : 'mistake'
}

// An error report alone is not a request to publish the referenced page.
// In particular, manually approved aliases must not bypass this distinction.
// Distinguish an assertion of a mistake from ordinary metrics such as an error rate.
const correcting =
  /有误(?!差)|是错的|不正确|(?:识别|转写|听写|转录|提炼|听|写|印|算|标|画|记|填|打|抄|排|说|录|弄)(?:错(?!误(?:率|数|量|占比))|反)了?|(?:先|要|请|正在|来)纠正|(?:是|作为|属于)(?:一[个次例]|个)?(?:此前的|之前的|原来的)?(?:错误示例|错误示范|反例|错误案例|错误例子)/u

// A complete, literal instruction may be followed by a short explanation
// of the pictured mistake in the same final. The explanation can only
// supply a warning. It cannot choose a page, position, or corrected value.
function directExample(text, cards) {
  if (!displayRequest.test(text) || quotedCommand.test(text) || stopDisplay.test(text)) return
  const pair = /^([^，,。！!；;\n]{2,80})[，,。！!；;]\s*([^，,。！!；;\n]{2,48})[。！!]?$/u.exec(text)
  if (!pair) return
  const [, head, explanation] = pair
  const caution = describedError(explanation)
  if (!caution || conditionalCue(head)) return
  const card = clauseCue(head, cards)
  if (!card || card.region || !card.src) return
  const name = spokenImageName(head, card)
  const target = withoutPosition(head.normalize('NFKC').replace(displayRequest, ''))
  if (!name || (target !== name && target.replace(/^(?:这|那)(?:张|幅|份)/u, '') !== name)) return
  for (const other of cards) {
    if (matchPresentation(explanation, [other])) return
    if (other !== card && (other.src === card.src || displayMatch(head, [other]))) return
  }
  return { request: head, caution }
}

// Separate a speech preamble only after an independently resolvable,
// literal request. A failed disambiguation must not fall through to a
// weaker match on the combined turn.
function beforeAside(text, cards) {
  const pair = /^([^，,。！!；;\n]{2,80})[，,。！!；;]\s*([^，,。！!；;\n]{2,48}[。！!]?)$/u.exec(text)
  if (!pair) return
  const [, head, tail] = pair
  if (!displayRequest.test(head) || !posterAside(tail)) return
  const card = clauseCue(head, cards)
  if (!card?.id || !card.src || card.visibility !== 'auto' || card.excluded || card.region ||
      card.quickGranted || card.reviewReason || conditionalCue(head) || quotedCommand.test(head) ||
      stopDisplay.test(head) || correcting.test(head)) return null
  const literal = head.normalize('NFKC').replace(displayRequest, '').trim()
  if (typeof card.title !== 'string' || !literal || literal !== card.title.normalize('NFKC')) return null
  for (const other of cards) {
    if (displayMatch(tail, [other])) return null
    if (other !== card && (other.id === card.id || other.src === card.src || displayMatch(head, [other]))) return null
  }
  return { request: head }
}

// Crops are separate, manually approved pictures. Only their own name or
// manually entered cue can select them. A private original is never a cue.
function unambiguousCrop(card, cards, request, context) {
  if (
    !card.src ||
    displayMatch(request, [card]) !== card ||
    conditionalCue(context) || stopDisplay.test(context) || quotedCommand.test(context) ||
    /[“”「」『』"‘’']|引述|引用|转述|写道|写着|原话|口令|示例|标注着?|还原|复原|恢复|整页|整图|整张|完整|全部|全图|取消裁剪|(?:看|显示|展示|出示|打开|换回|调出|切回)(?:这张|这幅|一下)?原图/u.test(context)
  ) return false
  // A twice-processed picture must name both operations in order. Its
  // excluded intermediates can overlap that name, never any other card.
  const pair = card.reviewReason === 'masked' && card.title?.match(/^(.+) · (遮盖|局部) · (局部|遮盖)$/u)
  if (pair && pair[2] !== pair[3] && displayMatch(request, [{ title: pair[1] }])) {
    const i = cards.indexOf(card)
    const root = cards[i - 2], part = cards[i - 1]
    if (!spokenCropNames(request, card).length ||
        root?.title !== pair[1] || root.region || part.title !== pair[1] + ' · ' + pair[2] ||
        (pair[2] === '遮盖' ? part.region || part.reviewReason !== 'masked' : !part.region) ||
        [root, part].some(c => !c.excluded || c.visibility !== 'private' || c.sectionId !== card.sectionId) ||
        new Set([root.src, part.src, card.src]).size !== 3) return false
    return cards.every(other => other === card || other === root || other === part ||
      (other.src !== card.src && !displayMatch(request, [other])))
  }
  const base = card.title?.match(/^(.*?) · 局部$/u)?.[1]
  const referringToBase = base && displayMatch(request, [{ title: base }])
  if (referringToBase && !spokenCropNames(request, card).length) return false
  for (const other of cards) {
    if (other === card) continue
    if (other?.src === card.src) return false
    if (!displayMatch(request, [other])) continue
    // keepPrivateCopy places a new crop immediately after its excluded
    // original. A second full page, another crop or a reused cue is unsafe.
    if (!referringToBase || cards[cards.indexOf(card) - 1] !== other ||
        other.region || !other.excluded || other.visibility !== 'private' ||
        other.sectionId !== card.sectionId || other.title !== base) return false
  }
  return true
}

const tailClause = text => text?.split(/[。！？!?；;\n]/u).at(-1)?.trim()

function pendingRequest(text, cards) {
  if (!text) return false
  if (pendingIntent(text)) return true
  const end = text.match(/(?:或者?|还是|以及|并且|还有|和|与|及|、)[，,。！!；;：:\s]*$/u)
  if (!end) return false
  // An ordinary sentence can also end in 和 or 及. Only a dangling
  // connector on an actual candidate can keep a choice unresolved.
  const head = text.slice(0, end.index).trim()
  const hit = displayMatch(head, cards)
  if (!hit) return false
  const name = spokenImageName(head, hit)
  return !name || head.normalize('NFKC').endsWith(name)
}

// A request and its cancellation can share one final. Only suppress
// that turn. Withdrawing an earlier row still requires a standalone cue.
function vetoInTurn(text) {
  if (withdrawLastPoster(text)) return true
  if (!/[图照页]/u.test(text)) return false
  return text.split(/[。！!；;\n]/u).some((part, i) => {
    if (i && withdrawLastPoster(part.trim())) return true
    const at = Math.max(part.lastIndexOf('，'), part.lastIndexOf(','))
    if (at < 0 || !withdrawLastPoster(part.slice(at + 1).trim())) return false
    const prefix = part.slice(0, at).trim()
    return !pendingIntent(prefix) && !/(?:说|讲|要求|表示|写着|如果|假设)$/u.test(prefix)
  })
}

// An ASR turn often contains several independent sentences. Never lift a
// quoted instruction out of context or publish an ambiguous second image.
function resolveCue(text, cards, previousText) {
  if (!text || hiddenSpeech(text) || !cards?.length || /撤回|撤销|撤下|保密|取消|收回/u.test(text) ||
      vetoInTurn(text)) return
  if (pendingRequest(previousText, cards) || posterContext(previousText) === 'quote' ||
      disavowedRequest(text)) return
  if (/[“「『"‘'][^”」』"’']*(?:展示|看|播放|打开|调出|放|出示|留意|注意)/u.test(text)) return
  // ASR can finalize the first half of a negative or quoted instruction
  // before its object. Do not turn the next fragment into a new command.
  const prefix = tailClause(previousText)
  if (prefix && (quotedCommand.test(prefix) || stopDisplay.test(prefix) || !certain(prefix))) return
  if (/[“「『"‘'][^”」』"’']*$/u.test(previousText || '')) return
  // Wait for the object of a possessive. A bare direction can finish a
  // display request, but must pass every check again on the complete cue.
  if (prefix?.endsWith('的') && displayRequest.test(prefix)) {
    const location = text.trim().replace(/[。！!.]+$/u, '')
    if (location && !withoutPosition(location) && posterDirection(prefix + location))
      return resolveCue(prefix + text, cards)
  }
  const aside = !prefix && beforeAside(text.trim(), cards)
  if (aside === null) return
  const example = !prefix && (aside || directExample(text.trim(), cards))
  const parts = (example ? example.request : text)
    .split(/(?<=[。！？!?；;\n])/u)
    .map((t) => t.trim())
    .filter(Boolean)
  let card = null,
    independent = !!example,
    request = example?.request || '',
    caution = example?.caution
  for (const [i, part] of parts.entries()) {
    const previous = i ? '' : prefix
    const combined = (previous || '') + part
    const held = withheldIntent(combined) || pendingRequest(part, cards)
    if (card && (held || stopDisplay.test(part))) return
    if (held || quotedCommand.test(combined) || (i && pendingRequest(parts[i - 1], cards))) continue
    if (
      previous &&
      /(?:说|说道|举例|例如|比如|原话|口令|指令|命令|引用|写着|如果|假如)[，,：:“「『"\s]*$/u.test(previous)
    )
      continue
    const explicit = standaloneRequest(part, cards, previous)
    if (explicit === null) return
    const paused = parts.length === 1 ? pausedReading(combined, cards) : undefined
    if (paused === null) return // The words, with and without the pause, identify competing cards.
    const hit = explicit || clauseCue(part, cards, previous) || paused
    if (!hit) {
      if (card && directFollowup(part)) request += part
      if (card && !caution) caution = describedError(part)
      continue
    }
    if (card && card !== hit) return
    card = hit
    independent ||= !!explicit
    if (explicit) {
      request = part.split(/[，,]/u)[0]
      caution = /提炼|识别|转写|转录|听写/u.test(part) ? 'recognition' : 'mistake'
    } else if (!independent) {
      request = displayMatch(part, cards) === hit ? part : (previous || '') + part
      if (previous && !spokenImageName(request, hit)) {
        const spaced = previous + ' ' + part
        if (spokenImageName(spaced, hit)) request = spaced
      }
    }
  }
  if (!card || card.excluded || (card.visibility && card.visibility !== 'auto')) return
  if (!independent && correcting.test(text)) return
  if ((card.region || card.reviewReason) && (card.quickGranted || card.visibility !== 'auto')) return
  const context = (prefix || '') + text
  if (requestsSelection(context, card) || (request !== context && requestsSelection(request, card))) return
  if (card.region && !unambiguousCrop(card, cards, request, context)) return
  // Local aliases have no authority outside their unambiguous speech
  // context. A quotation or condition can start in the previous fragment.
  if (card.quickGranted && card.cueHints && !independent &&
      conditionalCue(context)) return
  const name = spokenImageName(request, card)
  if (name && request.trim().normalize('NFKC').endsWith(name + '的')) return
  // Keep a literal title intact. A place or an instruction inside that title
  // is neither an instruction to zoom nor a reason to ignore one outside it.
  // All publication checks above and crop restrictions below use the full cue.
  // A manually supplied alias may end with an explicit possessive location.
  const at = name.lastIndexOf('的')
  const suffix = at > 0 && name.slice(at + 1)
  const subject = card.region ? withoutPosition(name)
    : suffix && !withoutPosition(suffix) ? name.slice(0, at) : name
  const position = !card.region && subject ? request.normalize('NFKC').replaceAll(subject, '图示') : request
  const heading = caution ? (subject || '图中') + '哪里有误？' : subject || '现场图示'
  // A location on the original page cannot safely be interpreted as a
  // location *within* a cropped card. Require an explicit local reference.
  const direction =
    !card.region || (/局部|选区|截取部分/u.test(request) && !/原图|整页|整图|整张|完整/u.test(request))
      ? posterDirection(position)
      : undefined
  return { card, independent, heading, caution, direction, request }
}

// Only a direct reference to the just-shown image can stand in for its
// name. Never bind an isolated location or a new subject to an older slide.
function directFollowup(text) {
  if (!certain(text) || !posterDirection(text)) return false
  const remaining = withoutPosition(text).trim()
  return /^(?:现在|大家|一起|我们|请|再|接着|来看|来|重点){0,5}(?:看一下|看看|看|注意|留意|放大|聚焦)(?:它|这张图|这个选区|这幅图|该图)的?[。！!.]?$/u.test(
    remaining,
  )
}

export function presentationCue(text, cards, previousText) {
  return resolveCue(text, cards, previousText)?.card ?? null
}

// A local shortcut to the existing shelf. Never infer that an original
// is missing, change a grant or open a picture without a separate choice.
export function offerOriginalPicker(doc, row, previous) {
  if (!doc?.cards?.length || artWithheld(row) || row.review || row.repair || row.kind === 'withdraw') return false
  const { text } = row
  if (typeof text !== 'string' || text.length > 800 || !asksForOriginal(text) ||
      /私[密人]|隐私|保密|禁发|未授权|不公开|不对外|撤[除回下销]|取消|先不要/u.test(text) ||
      !certain(text) || quotedCommand.test(text) || stopDisplay.test(text) || withheldIntent(text) ||
      vetoInTurn(text)) return false
  const before = previous?.text
  const prefix = tailClause(before)
  if (pendingRequest(before, doc.cards) ||
      /(?:对|跟|向)[^，。；!?！？]{1,18}(?:说|喊|讲|提到|表示)[，,：:。][“「『]?请?(?:看|展示|打开|调出|播放)?$/u.test(before || '') ||
      (prefix && (quotedCommand.test(prefix) || stopDisplay.test(prefix) || !certain(prefix))) ||
      /(?:例句|引用|照读|转述|原话)[，,：:。]*$/u.test(before || '')) return false
  return doc.cards.some(c => c.src && !c.excluded &&
    (!c.visibility || c.visibility === 'manual' || c.visibility === 'auto')) &&
    !presentationCue(text, doc.cards, before)
}

// A positional instruction and a comment on an image error refer back
// to the preceding page. The local archive uses exactly these same links.
export const refersToPoster = text => Boolean(directFollowup(text) || describedError(text))

function trimPosterCaption(target, heading) {
  if (!target.detail) return
  const caption = target.text.trim().replace(/[。！!]+$/u, '')
  const parts = /^([^：:]+)[：:]\s*(.+)$/u.exec(target.detail)
  const detail = parts && parts[1].trim() === heading ? parts[2] : target.detail.trim()
  if (!caption || !detail.startsWith(caption)) return
  // A verbatim excerpt may be the first clause of a longer voice final.
  // Keep the rest of the quote, without shortening paraphrases or matching
  // a partial word. The original transcript is untouched.
  const rest = detail.slice(caption.length)
  if (rest && !/^[。！!，,；;]/u.test(rest)) return
  const continuation = rest.replace(/^[。！!，,；;\s]+/u, '')
  if (continuation) target.detail = continuation
  else delete target.detail
}

// If a slide has been taken down, a title such as “please look at …”
// points the audience to an empty space. Keep only a verbatim public name.
// Never copy a document label into a claim, strip an explanation, or touch
// the underlying record. The expanded excerpt still carries the full cue.
function titleAfterDismissal(item, row, cue) {
  const label = cue.heading
  if (!label || label !== cue.card.title || cue.direction || cue.caution || cue.independent ||
      item.role !== 'claim' || item.detail !== row.text ||
      item.text !== row.text.trim().replace(/[。！!.]$/u, '') || !item.text.endsWith(label)) return
  const instruction = item.text.slice(0, -label.length)
  if (/^(?:现在|接着|接下来)?请?(?:大家|我们)?再?来?(?:看一下|看看|看)$/u.test(instruction))
    item.text = item.text.slice(instruction.length)
}

// Work only from the final public nodes, after grouping and withdrawal.
// One per source and one copy per poster, even on a long walk back through
// the same material. Never attach a card object, title or file name.
export function placePosters(graph, cards, rows, sourceFor, context) {
  if (!cards?.length) return
  const points = new Map()
  const headings = new Map()
  for (const b of graph.branches)
    for (const g of b.groups)
      for (const p of g.items) {
        if (!p.text || p.formula || p.variable || p.mark || p.role === 'question') continue
        const row = sourceFor(p)
        if (!row || row.provisional || row.verifiedShort) continue
        if (!points.has(row)) points.set(row, [])
        points.get(row).push(p)
        headings.set(p, g.label || b.label)
      }
  const shown = new Map()
  // A direct reference to a picture may be deliberately omitted by the
  // outline writer. Bind a standalone original to THAT public recording
  // only, never to the preceding unrelated point or an unverified draft.
  let originals
  function original(row, heading) {
    if (
      !context?.narrated ||
      context.evidence.get(row.sourceId) !== row ||
      !context.posterRows?.has(row) ||
      !context.safe(row.text)
    )
      return
    if (!originals) {
      const id = context.key('presentation:originals')
      originals = { id: 'body-' + id, label: '', items: [] }
      graph.branches.push({
        id,
        label: '现场原图',
        side: graph.branches.length % 2 ? 1 : -1,
        groups: [originals],
        role: 'topic',
        core: false,
      })
      graph.weights[id] = 0.15
    }
    const cue = context.publicTime.get(row.sourceId)
    const target = {
      id: context.key('presentation:' + row.sourceId),
      text: context.safe(heading) ? heading : '现场图示',
      role: 'claim',
      ...(Number.isFinite(cue) ? { cue } : {}),
    }
    originals.items.push(target)
    return target
  }
  const eligible = (row) =>
    row &&
    !(
      row.provisional ||
      row.verifiedShort ||
      row.private ||
      row.withdrawn ||
      row.draft ||
      row.partial ||
      row.final === false ||
      row.speakerReview
    ) &&
    // Bound notes include local text, whereas posterRows is recording-only.
    // Check the current snapshot when provided, including for follow-ups.
    (context?.evidence === undefined || context.evidence?.get?.(row.sourceId) === row) &&
    (!context?.safe || context.safe(row.text))
  const evidenced = row => points.has(row) || context?.posterRows?.has(row)
  const consecutive = (a, b) => eligible(a) && eligible(b) &&
    a.order + 1 === b.order && a.speaker === b.speaker &&
    (context?.posterAdjacent ? context.posterAdjacent(a, b)
      : b.beginMs == null || ((a.beginMs == null || b.beginMs >= a.beginMs) &&
        (a.endMs == null || b.beginMs - a.endMs <= 3500)))
  // One original can have multiple mentions. Retire every earlier copy
  // before creating any node, without blocking a later fresh request.
  // A screened instruction can only veto an existing public source row.
  const retired = new Map()
  for (const [i, row] of rows.entries()) {
    const next = rows[i + 1]
    // The live adapter has both the journal and the recording metadata.
    // A non-authoritative replay cannot veto by matching the words alone.
    const veto = context?.posterVetoRows ? context.posterVetoRows.has(row) :
      withdrawLastPoster(next?.text) && consecutive(row, next) && next.recorded !== false &&
      !next.imported && !next.replayed &&
      !(Number.isFinite(next.beginMs) && Number.isFinite(row.beginMs) && next.beginMs < row.beginMs)
    if (!veto) continue
    if (!eligible(row) || !evidenced(row)) continue
    let at = i
    while (consecutive(rows[at - 1], rows[at]) && evidenced(rows[at - 1]) &&
           refersToPoster(rows[at].text)) at--
    const prev = rows[at - 1]
    const prefix = consecutive(prev, rows[at]) && evidenced(prev) ? prev.text : ''
    const card = presentationCue(rows[at].text, cards, prefix)
    // A retained selection has its own identity. Withdraw only that
    // picture, never its parent, a sibling, or an unrelated manual image.
    if (card) {
      retired.set(card, i)
      // Local archive comparison only. A private or uncertain final
      // can never identify a page merely because the picture disappeared.
      context?.posterStops?.set(card.id, row.order + 1)
    }
  }
  // Source numbers increase inside this recording, independently of
  // graph ids and positions. A later fresh request remains eligible.
  const withheld = (card, row, i) => {
    if (retired.get(card) >= i) return true
    const cutoff = context?.posterHolds?.get(card.id)
    if (!cutoff) return false
    const id = context.posterOrigin?.(row.sourceId) ?? row.sourceId
    return /^r[1-9]\d*$/u.test(id) && Number(id.slice(1)) <= cutoff
  }
  // A scope qualifier may itself be split across short adjacent finals.
  // Join only an unfinished clause, using the same speaker/time boundary
  // as the cue. This context can veto a candidate, never select a card.
  function scopeVeto(i, card) {
    const words = rows[i].text
    let before = '', after = ''
    for (let j = i - 1; before.length < 80 && consecutive(rows[j], rows[j + 1]); j--) {
      const tail = tailClause(rows[j].text)
      if (!tail) break
      before = tail + before
      if (tail !== rows[j].text.trim()) break
    }
    if (tailClause(words)) {
      for (let j = i + 1; after.length < 80 && consecutive(rows[j - 1], rows[j]); j++) {
        if (!rows[j].text) break
        const part = rows[j].text.split(/[。！？!?；;\n]/u)[0]
        after += part
        if (part !== rows[j].text || !part.trim()) break
      }
    }
    return (before || after) && requestsSelection(before.slice(-80) + words + after.slice(0, 80), card)
  }
  let preceding, pendingVeto = false
  for (const [i, row] of rows.entries()) {
    if (!eligible(row)) continue
    const items = points.get(row) || []
    const prev = rows[i - 1]
    // An eligible qualifier may have no note of its own. It can veto an
    // unfinished cue, but only visible sources may supply a name or focus.
    const linked = consecutive(prev, row)
    const adjacent = linked && evidenced(prev) && evidenced(row)
    const veto = linked && pendingVeto
    const tail = tailClause(row.text)
    const continuing = tail && tail === row.text.trim()
    const scope = adjacent && continuing ? (tailClause(prev.text) || '') + tail : tail
    // A third fragment may complete the name after a denial or quotation.
    // Carry only a veto, never an older name, across incomplete finals.
    pendingVeto = pendingRequest(row.text, cards) || Boolean(tail && (
      (veto && continuing) || withheldIntent(scope) || quotedCommand.test(scope) ||
      stopDisplay.test(scope) || !certain(tail)
    ))
    if (veto || !evidenced(row)) continue
    let cue = resolveCue(row.text, cards, adjacent ? prev.text : '')
    // A withdrawn original must not silently turn into a stock sketch.
    // Restrict only the public item that would have carried this card.
    // Never erase a separate manual photo or change the saved transcript.
    if (cue && withheld(cue.card, row, i)) {
      for (const p of items) {
        if (p.image && !p.autoPhoto && !p.generated) continue
        if (items.length === 1 && !p.image) titleAfterDismissal(p, row, cue)
        if (items.length === 1 || presentationCue(p.text, cards) === cue.card ||
            presentationCue(p.detail, cards) === cue.card) p.allowArt = false
      }
      continue
    }
    const followup = !cue && adjacent && preceding?.row === prev && !preceding.card.region && directFollowup(row.text)
    if (followup)
      cue = { card: preceding.card, direction: posterDirection(row.text), request: row.text }
    // Re-evaluate an unfinished mention when an adjacent public final
    // supplies its scope or a competing object. It can veto, never grant.
    const next = rows[i + 1]
    if (cue && scopeVeto(i, cue.card)) continue
    if (cue && tail && consecutive(row, next) && next.text) {
      const suffix = next.text.trim()
      if (/^[，,]?(?:[?？]|吗|么|呢|对吗|可以吗|还是|或者?)/u.test(suffix)) {
        pendingVeto = true
        continue
      }
      const continuation = suffix.split(/[。！？!?；;\n]/u)[0]
      if (followup && /^[，,]?(?:请)?(?:先别|别|不要|不用|不必|暂不|取消|停止)(?:再|继续)?(?:放大|聚焦|框选)/u.test(continuation))
        continue
      if (requestsSelection(cue.request + continuation, cue.card)) continue
      if (/^[，,]?(?:以及|还有|与|和|及|、)/u.test(continuation)) {
        const alternative = displayMatch(continuation, cards)
        if (alternative && alternative !== cue.card) {
          pendingVeto = true
          continue
        }
      }
    }
    if (!cue && adjacent && preceding?.row === prev && context?.posterRows?.has(row) &&
        context.evidence.get(row.sourceId) === row && context.safe(row.text)) {
      const caution = describedError(row.text)
      if (caution) {
        const target = shown.get(preceding.card)
        const name = preceding.heading === '现场图示' ? '' : preceding.heading
        cue = {
          card: preceding.card,
          caution: target.posterCaution || caution,
          heading: target.posterCaution ? target.text : (name || '图中') + '哪里有误？',
          direction: target.posterFocus,
        }
      }
    }
    if (!cue || withheld(cue.card, row, i)) continue
    const { card, independent, heading, caution, direction } = cue
    if (!shown.has(card)) {
      const target = independent
        ? original(row, heading)
        : items.length === 1
          ? items[0]
          : items.find((p) => presentationCue(p.text, cards) === card) ||
            items.find((p) => presentationCue(p.detail, cards) === card) ||
            original(row, heading)
      // Never overwrite an already visible, explicitly chosen picture.
      // A redacted photo is absent here and cannot be restored by this check.
      if (!target || (target.image && context?.manualImage?.(target))) continue
      target.image = card.src
      target.poster = true
      if (card.region) target.posterPartial = true
      // Structural sampling only. No mask coordinates or parent reference.
      if (card.reviewReason === 'masked') target.posterMasked = true
      delete target.generated
      delete target.generatedBy
      delete target.autoPhoto
      delete target.mood
      trimPosterCaption(target, headings.get(target))
      shown.set(card, target)
    }
    const target = shown.get(card)
    preceding = { card, row, heading: heading || preceding?.heading }
    if (direction) target.posterFocus = direction
    else delete target.posterFocus
    if (caution) {
      target.posterCaution = caution
      if (originals?.items.includes(target) && context.safe(heading)) target.text = heading
    }
    if (row === rows.at(-1)) {
      graph.activeId = target.id
      delete graph.bridge
    }
  }
}
