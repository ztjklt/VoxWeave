import { inspectingBill, lookupInRecords, receipt } from '../engine/receiptWords.js'
import { artWithheld } from '../pen/intent.js'

// Keep both the operation and its entire object. A named system, another
// search term, a refusal or an additional clause cannot fit this gesture.
const readRecords = /^(?:我们?|咱们)?(?:现在|接着|然后|先|再|一起|来|正在){0,3}((?:查(?:一?查|[看询阅找])?|搜(?:一?搜|索)?|检索|翻查|翻阅)(?:了?一?下|了)?(?:(?:以往|往日|历史|之前|过去|先前)的?)?(?:记录|流水))[。.!]?$/u
const heading = /^(?:搜索|查询|检索|查找)记录[。.!]?$/u

// The public score strips source metadata. Carry only a veto through that
// boundary, never the speaker or the contents of a hidden field.
export function recordGestureBlocked(row, authored) {
  return artWithheld(row) || row.noRecordGesture || row.manual || row.image || row.artSlot || row.hasNotes ||
    (row.role != null && row.role !== 'claim') ||
    row.imported || row.replayed || (authored && (row.live || 'speaker' in row || 'recorded' in row))
}

// Only use complete public utterances, in order. The scope of a failed
// search can be illustrated without writing its outcome to the bill.
export function recordGesture(shot, [origin, prior, row], authored) {
  if (!origin || !prior || !row || shot?.kind !== 'receipt' || shot.action !== 'inspect' ||
      shot.owner !== origin.id || shot.id !== prior.id || !shot.main || shot.lookup ||
      shot.items.length || shot.expected || shot.inspectIndex != null) return
  const text = row.text
  if (heading.test(text)) return
  const focus = authored && lookupInRecords.test(text)
    ? text.match(/(?:在|从)(.+?)(?:里面?|中|内)/u)?.[1]
    : text.match(readRecords)?.[1]
  if (!focus || [origin, prior, row].some(p => recordGestureBlocked(p, authored))) return
  const label = inspectingBill(prior.text)
  if (!label || !shot.label.endsWith(label) ||
      origin.text.match(new RegExp(receipt, 'gu'))?.length !== 1) return
  return { ...shot, id: row.id, accent: focus, lookup: '', inspectIndex: null }
}
