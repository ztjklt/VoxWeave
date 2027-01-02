import { protectedWording } from './stageRelations.js'

export const adviceHold = '这句可能接着转述他人意见，已保留原话，请先核对来源。'

// These labels are local to a specific transcript row. Never display
// arbitrary provider messages, queued decisions or a copy of the source.
export function presenterHold(row, note, writer) {
  if (!row) return
  if (note?.denial) return '前后有否定，暂不上屏。可在「现场记录」核对。'
  if (!row.recorded || row.partial || row.draft || row.final === false || row.imported ||
      row.captionCheck || row.gapReview || row.speakerReview || row.replayed ||
      note?.choices || note?.verifiedConversion || note?.localChoice) return
  if (row.withdrawn) return '已撤回 · 不上屏'
  if (row.private) return '隐私保护 · 原句不上屏'
  if ((note?.reason ?? note) === adviceHold) return '可能是转述 · 核对来源前暂不上屏'
  if (note || writer !== 'excerpt' || !row.text || row.repair) return
  if (protectedWording(row.text)) return '隐私保护 · 原句不上屏'
}
