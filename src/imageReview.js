import { printRestriction, reviewLabels } from './materialPrivacy.js'
import { noticeLabel } from './materialHint.js'

const descriptions = {
  conflict: '权限冲突',
  sensitive: '疑似限用',
  limited: '限用章节',
  unclear: '文字不清',
  skipped: '跳过识字',
  unavailable: '未能识字',
  animated: '动态图',
  masked: '遮盖副本',
  scanned: '图片识字',
}

// Import-only evidence. Keep the kind of restriction, never the actual
// words, path or pixels. The saved card still uses the existing veto.
const sourceReasons = {
  source: '图片文件名、压缩包或目录提示限用',
  hiddenName: '原文件名可能含私人信息或特殊字符，已隐藏',
  caption: '图注或附加说明提示限用',
  object: '文档中的图片或组合对象提示限用',
  next: '原文对下一张图有限用说明',
  document: '原文对整份资料有限用说明',
  documentSource: '文档文件名、压缩包或目录提示限用',
  section: '所在章节或上级标题提示限用',
  hidden: '图片来自隐藏页或讲者备注',
  retry: '原来的配图位置有限用提示',
  conflict: '同图在另一处被标为限用',
}

const scanReasons = {
  sensitive: '图中文字可能含私人信息或限用提示',
  unclear: '未能看清图中部分文字或笔画',
  skipped: '已跳过本机识字',
  unavailable: '本机未能完成识字',
  animated: '动态图需逐帧核对',
  scanned: '只有图片识字结果，不能代替原图授权',
}

function imageReason(source, scan) {
  const origin = Object.hasOwn(sourceReasons, source) && sourceReasons[source]
  const check = Object.hasOwn(scanReasons, scan) && scanReasons[scan]
  return [origin, check].filter(Boolean).join('，')
}

const origins = new WeakMap()
export function rememberImageReason(card, source, scan) {
  const reason = imageReason(source, scan)
  if (card && reason && source) origins.set(card, reason)
}

export function imageWarning(index, { source, scan, name, visibility }) {
  const title = !source && noticeLabel(name, '')
  const which = [title, '第 ' + (index + 1) + ' 张图'].filter(Boolean).join(' · ')
  const why = imageReason(source, scan) || '原图展示权限待核对'
  const lead = which + ' · ' + why + '。不参与一键授权。'
  if (source === 'conflict') {
    const state = visibility === 'auto' ? '手选的「自动展示」仍有效' :
      visibility === 'manual' ? '仍可手动上屏' : '现为「仅自己」'
    return lead + state + '。请核对权限，「仅手动」也能上屏。未获许可请选「仅自己」。'
  }
  const action = scan === 'animated' ? '请在原图中核对每一帧。' :
    scan && scan !== 'scanned' ? '请在原图中核对边角小字和号码。' : '请核对原图及展示权限。'
  return lead + action + '未获许可请保持「仅自己」，「仅手动」仍可上屏。'
}

// A local view of the current cards, never a permission or an import log.
// In particular, an explicit choice remains visible after bulk revocation.
export function imageChecks(doc) {
  const sections = new Map(doc.sections.map(s => [s.id, s]))
  const checks = new Map()
  for (const card of doc.cards) {
    if (card.quickGranted) continue
    const section = sections.get(card.sectionId)
    const limited = section && (section.private || section.manualOnly ||
      printRestriction(section.title) || printRestriction(section.text))
    const marked = [card.title, card.keywords, card.credit].some(printRestriction)
    const reason = card.reviewReason === 'conflict' ? 'conflict' :
      marked || card.reviewReason === 'sensitive' ? 'sensitive' :
      limited ? 'limited' : card.reviewReason || (section?.ocrConfidence !== undefined && 'scanned')
    if (reason) checks.set(card, reason)
  }
  return checks
}

export function checkSummary(checks) {
  const reasons = new Set(checks.values())
  const list = Object.keys(descriptions).filter(k => reasons.has(k))
  const labels = list.slice(0, 2).map(k => descriptions[k]).join('、') + (list.length > 2 ? '等' : '')
  const cards = [...checks.keys()]
  const count = value => cards.filter(c => c.visibility === value).length
  const auto = count('auto'), manual = count('manual')
  const detail = cards.length === 1 && origins.get(cards[0])
  return [detail || labels, auto && '手选自动展示 ' + auto + ' 张', manual && manual + ' 张仅手动',
    cards.some(c => !c.visibility) && '旧图权限待核对'].filter(Boolean).join(' · ')
}

export function checkMessage(card, reason) {
  const label = origins.get(card) || (reason === 'limited' ? '所在章节限用' :
    reason === 'scanned' ? '图片识字不能代替原图授权' : reviewLabels[reason])
  const caution = ['limited', 'conflict', 'sensitive'].includes(reason)
  if (caution && card.visibility === 'private' && !card.excluded)
    return label + '。未经许可，请保持「仅自己」。可点缩略图放大核对，或用「选区与遮盖」另存副本。'
  if (card.visibility === 'private' && !card.excluded && ['unclear', 'scanned'].includes(reason))
    return label + '。请核对原图。确认可公开后，可选「仅手动」点图上屏，或「自动展示」匹配公开定稿。'
  if (card.visibility === 'private' && !card.excluded && ['skipped', 'unavailable', 'animated'].includes(reason))
    return label + '。' + (reason === 'animated' ? '此处只预览静帧，请查看原文件。' : '请放大核对边角小字和号码。') +
      '未确认可公开前请保持「仅自己」。'
  const current = !card.visibility ? '旧资料未注明权限，请核对。' :
    card.visibility === 'auto' ? '已手选自动展示。' :
    card.visibility === 'manual' ? '已选仅手动，点托盘中的图可上屏。' :
    card.excluded ? '已选仅自己。' : '默认仅自己。'
  const hint = caution ? '未经许可请选「仅自己」。' :
    reason === 'animated' ? '此处只预览静帧。' : ''
  return label + '。' + current + hint
}
