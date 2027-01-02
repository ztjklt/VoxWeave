// Read only the local inline-image syntax used by the importer. A ')' inside
// a filename or a quoted title must not end the link: that would detach the
// original and discard the rest of its restriction. No URL is dereferenced.
const unescapeLabel = value => value.replace(/\\([()[\]<>"'\\])/gu, '$1')

function destination(text, start) {
  let depth = 0, quote = '', title = -1
  let angle = text[start] === '<'
  for (let i = start; i < text.length; i++) {
    const c = text[i]
    if (c === '!' && text[i + 1] === '[') return
    if (c === '\\' && /[()[\]<>"'\\]/u.test(text[i + 1])) {
      i++
      continue
    }
    if (angle) {
      if (c === '>') angle = false
      else if (c === '\n') return
    } else if (quote) {
      if (c === quote) quote = ''
    } else if (!depth && /\s/u.test(text[i - 1]) && (c === '"' || c === "'")) {
      title = i
      quote = c
    } else if (c === '(') {
      if (!depth && /\s/u.test(text[i - 1])) title = i
      depth++
    } else if (c === ')' && !depth) {
      let local = text.slice(start, i).trim()
      let tooltip = ''
      // Keep unquoted names with spaces, including "floor (2).png".
      if (title > start && (text[title] === '(' ? local.endsWith(')') : local.endsWith(text[title]))) {
        tooltip = unescapeLabel(text.slice(title, i).trim().slice(1, -1))
        local = text.slice(start, title).trim()
      }
      if (local.startsWith('<') && local.endsWith('>')) local = local.slice(1, -1)
      return { end: i + 1, local: unescapeLabel(local), tooltip }
    } else if (c === ')') depth--
  }
}

export function replaceMaterialImages(text, visit) {
  const start = /!\[((?:[^\[\]\\]|\\[\s\S]|\[[^\[\]]*\])*)\]\(\s*/gu
  const blocks = []
  let offset = 0, match
  while ((match = start.exec(text))) {
    const target = destination(text, start.lastIndex)
    if (!target) continue
    const alt = unescapeLabel(match[1]).replace(/[\r\n]+/gu, ' ')
    blocks.push(text.slice(offset, match.index), visit(alt, target.local, target.tooltip))
    offset = start.lastIndex = target.end
  }
  blocks.push(text.slice(offset))
  return blocks.join('')
}
