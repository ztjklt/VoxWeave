import { conditionalCue } from './pagePhrases.js'
import { reviewLabels } from './materialPrivacy.js'
import { recheckGrants } from './presentationGrant.js'
import { validateMaterials } from './presentationMaterials.js'
import { grantedProvider } from './artProvider.js'
import { validImageLimit } from './imageLimits.js'
import { matchPresentation, spokenCropNames, spokenImageName } from './presentationMatch.js'
import { posterDirection, withoutPosition } from './posterRegion.js'
import { forecast } from './meetingGraph.js'
import { hiddenSpeech } from './speechRelations.js'
import { disputed, isQuestion, unreliable } from './statementChecks.js'

export const maxCards = 24
export const maxImageData = 24 * 1024 * 1024
export const maxOutline = 20000
export const emptyPresentation = () => ({ outline: '', cards: [] })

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
  return recheckGrants(validateMaterials(doc, cards))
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

// Crops are separate, manually approved pictures. Only their own name or
// manually entered cue can select them. A private original is never a cue.
function unambiguousCrop(card, cards, request, context) {
  if (
    !card.src ||
    displayMatch(request, [card]) !== card ||
    conditionalCue(context) || stopDisplay.test(context) || quotedCommand.test(context) ||
    /[“”「」『』"‘’']|引述|引用|转述|写道|写着|原话|口令|示例|标注着?|还原|复原|恢复|整页|整图|整张|完整|全部|全图|取消裁剪|(?:看|显示|展示|出示|打开|换回|调出|切回)(?:这张|这幅|一下)?原图/u.test(context)
  ) return false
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

// An ASR turn often contains several independent sentences. Never lift a
// quoted instruction out of context or publish an ambiguous second image.
function resolveCue(text, cards, previousText) {
  if (!text || hiddenSpeech(text) || !cards?.length || /撤回|撤销|撤下|保密|取消|收回/u.test(text)) return
  if (/[“「『"‘'][^”」』"’']*(?:展示|看|播放|打开|调出|放|出示|留意|注意)/u.test(text)) return
  // ASR can finalize the first half of a negative or quoted instruction
  // before its object. Do not turn the next fragment into a new command.
  const prefix = previousText
    ?.split(/[。！？!?；;\n]/u)
    .at(-1)
    ?.trim()
  if (prefix && (quotedCommand.test(prefix) || stopDisplay.test(prefix) || !certain(prefix))) return
  if (/[“「『"‘'][^”」』"’']*$/u.test(previousText || '')) return
  const example = !prefix && directExample(text.trim(), cards)
  const parts = (example ? example.request : text)
    .split(/(?<=[。！？!?；;\n])/u)
    .map((t) => t.trim())
    .filter(Boolean)
  let card = null,
    independent = !!example,
    request = example?.request || '',
    caution = example?.caution
  for (const [i, part] of parts.entries()) {
    if (card && stopDisplay.test(part)) return
    if (quotedCommand.test(part)) continue
    const previous = i ? '' : prefix
    if (
      previous &&
      /(?:说|说道|举例|例如|比如|原话|口令|指令|命令|引用|写着|如果|假如)[，,：:“「『"\s]*$/u.test(previous)
    )
      continue
    const explicit = standaloneRequest(part, cards, previous)
    if (explicit === null) return
    const hit = explicit || clauseCue(part, cards, previous)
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
    }
  }
  if (!card || card.excluded || (card.visibility && card.visibility !== 'auto')) return
  if (!independent && correcting.test(text)) return
  if ((card.region || card.reviewReason) && (card.quickGranted || card.visibility !== 'auto')) return
  if (card.region && !unambiguousCrop(card, cards, request, (prefix || '') + text)) return
  // Local aliases have no authority outside their unambiguous speech
  // context. A quotation or condition can start in the previous fragment.
  if (card.quickGranted && card.cueHints && !independent &&
      conditionalCue((prefix || '') + text)) return
  const name = spokenImageName(request, card)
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
  return { card, independent, heading, caution, direction }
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
    )
  let preceding
  for (const [i, row] of rows.entries()) {
    if (!eligible(row)) continue
    const items = points.get(row) || []
    const prev = rows[i - 1]
    const adjacent =
      eligible(prev) &&
      (points.has(prev) || context?.posterRows?.has(prev)) &&
      prev.order + 1 === row.order &&
      prev.speaker === row.speaker &&
      (prev.endMs == null || row.beginMs == null || row.beginMs - prev.endMs <= 3500)
    let cue = resolveCue(row.text, cards, adjacent ? prev.text : '')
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
    if (!cue && adjacent && preceding?.row === prev && !preceding.card.region && directFollowup(row.text))
      cue = { card: preceding.card, direction: posterDirection(row.text) }
    if (!cue) continue
    const { card, independent, heading, caution, direction } = cue
    if (!shown.has(card)) {
      const target = independent
        ? original(row, heading)
        : items.length === 1
          ? items[0]
          : items.find((p) => presentationCue(p.text, cards) === card) ||
            items.find((p) => presentationCue(p.detail, cards) === card) ||
            original(row, heading)
      if (!target) continue
      target.image = card.src
      target.poster = true
      if (card.region) target.posterPartial = true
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
