import { publicSession } from './legacyPublication.js'
import { reportText } from './reportPolicy.js'

// A local TXT preserves the utterances as shown in the transcript. Check
// the public boundary on demand; never turn this warning into a redaction.
export function textTransferNotice(session, mode, hideNames, copying = false) {
  if (mode === 'outline' && copying) return ''
  const { blocked, hidden, title } = publicSession({ ...session, hideNames: session.hideNames || hideNames })
  const parts = []
  if (mode === 'original' && blocked.size) parts.push('未公开或待核对的原话')
  if (mode === 'reviews') parts.push('未公开的本机复听稿')
  if (mode === 'drafts') parts.push('尚未定稿的临时稿')
  const rows = { original: session.records, reviews: session.reviews, drafts: session.interruptedDrafts }[mode]
  if (rows?.some(row => !row.speakerReview && row.speaker && (hidden || !reportText(row.speaker)))) {
    parts.push('已隐藏的发言人署名')
  }
  const body = parts.length ? '内容包括' + parts.join('、') + '。' : ''
  const filename = !copying && session.title && title !== session.title ? '文件名会保留未公开的标题。' : ''
  return body + filename
}
