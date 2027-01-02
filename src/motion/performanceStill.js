import { isSubject, partRows, printStatus, projectedSubject, receiptReadout } from './partScore.js'
import { receiptFace } from './receipt.js'
import { onPosterFailure, pngOf } from '../artFallback.js'

// Only this public revision. Keep zero, the unit, disclosure and the same
// selected page as the live drawing. Never use source, preview or priorMain.
export function performanceText(shot, label) {
  const structured = isSubject(shot)
  const disclosure = shot.kind === 'receipt' && receiptReadout(shot)
  const face = disclosure && receiptFace(shot)
  if (face) return {
    heading: [shot.label || '账单', face.status].filter(Boolean).join('　'),
    main: String(shot.main) + (shot.unit ?? '元'),
    phrase: face.note || null,
    rows: [],
  }
  const title = structured ? disclosure?.title || shot.label : shot.phrase
  const heading = title || label || shot.label || shot.phrase || ''
  const status = printStatus(shot)
  const rows = structured ? partRows(shot) : []
  const main = disclosure && shot.main != null && shot.main !== ''
    ? disclosure.label + '　' + shot.main + (shot.unit ?? '') : null
  const single = disclosure?.subtotal != null && rows.length === 1
  const tally = disclosure?.warning ? '' : disclosure?.count
  return {
    heading: [heading, status, tally].filter(Boolean).join('　'),
    phrase: !rows.length && shot.phrase && shot.phrase !== heading ? shot.phrase : null,
    main: disclosure?.subtotal != null && !single ? main + '　已列小计　' + disclosure.subtotal + shot.unit : main,
    rows: rows.map(({ id, index, item, selected }) => ({
      id, selected, amount: !!disclosure,
      name: (single ? '已列小计　' : (index + 1) + '　') + (item.label || item.role || ''),
      value: item.value == null ? null : String(item.value) + (item.unit ?? ''),
    })),
  }
}

function textElement(doc, shot, label) {
  const { heading, main, phrase, rows } = performanceText(shot, label)
  const root = doc.createElement('span')
  root.className = 'motion-fallback'
  function append(parent, tag, text) {
    const child = doc.createElement(tag)
    child.textContent = text
    parent.appendChild(child)
    return child
  }
  append(root, 'b', heading)
  if (main !== null) append(root, 'span', main)
  if (phrase) append(root, 'span', phrase)
  for (const row of rows) {
    const line = append(root, 'span', '')
    if (row.selected) line.dataset.selected = 'true'
    append(line, 'span', row.name)
    if (row.value !== null) {
      const value = append(line, 'span', row.value)
      if (row.amount) value.dataset.amount = 'true'
    }
  }
  return root
}

export function drawingContext(canvas, options) {
  try {
    const ctx = canvas.getContext('2d', options)
    return ctx && !ctx.isContextLost?.() ? ctx : null
  } catch {
    return null
  }
}

// The caller supplies a detached canvas. One failed object must not cancel
// later objects or leave a half-drawn bitmap in an otherwise valid export.
export function freezeObject(el, node, width, height, draw) {
  const sibling = el.nextElementSibling
  const caption = sibling?.classList.contains('motion-fallback')
  if (!node?.performance || caption) {
    if (!node?.performance && caption) sibling.remove()
    el.remove()
    return
  }
  let shot = node.performance
  if (el.dataset.lookup) {
    try {
      shot = projectedSubject(shot, JSON.parse(el.dataset.lookup))
    } catch {
      // An invalid view cannot supply public text or replace this shot.
    }
  }
  const label = node.label
  const restore = target => target.replaceWith(textElement(target.ownerDocument, shot, label))
  try {
    el.width = width * 2
    el.height = height * 2
    const ctx = drawingContext(el, { willReadFrequently: true })
    if (!ctx) return restore(el)
    ctx.scale(2, 2)
    draw(ctx, shot)
    if (ctx.isContextLost?.()) return restore(el)
    const png = pngOf(el)
    const poster = el.ownerDocument.createElement('img')
    poster.className = el.className
    poster.alt = ''
    onPosterFailure(poster, () => restore(poster))
    poster.src = png
    el.replaceWith(poster)
  } catch {
    restore(el)
  }
}
