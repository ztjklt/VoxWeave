import { isCloud, prefKey, routes, usable } from './ai.js'
import { termBudget, privateHint } from './terms.js'
import { pastedSource } from './launch.js'
import { reportText } from './reportPolicy.js'
import { photoChoice } from './artProvider.js'

// Saved defaults may refer to a key which is no longer available. A fallback
// is just a proposal. It must not redirect a user's next recording by itself.
export function savedRoutes() {
  try {
    const stored = JSON.parse(localStorage.getItem(prefKey))
    return Object.fromEntries(['speech', 'writer', 'art'].flatMap(k =>
      Object.hasOwn(routes[k].options, stored?.[k]) ? [[k, stored[k]]] : []))
  } catch {
    return {}
  }
}

export function launchChanges(status, mode, actual, selected, defaults = savedRoutes()) {
  if (!status || status.waiting) return []
  const expected = {
    speech: mode === 'file' ? selected.fileSpeech : mode === 'text' ? null : selected.speech || defaults.speech,
    writer: selected.writer || defaults.writer,
  }
  return Object.keys(expected).flatMap(task => {
    const before = expected[task], after = actual[task]
    if (!before || before === after || !after) return []
    // A prepared text document is deliberately opened in local excerpts.
    // Show this as a free choice on the form. It cannot acquire a cloud key.
    if (task === 'writer' && !isCloud(after) && !selected.writer && usable(status, before)) return []
    return [{ task, before, after }]
  })
}

// The server limits the context before recognition. Never show a truncated
// name as a different valid hotword at the 600-character boundary.
export function termPreview(hints, exceeded = []) {
  const { terms, hotwords, excluded } = termBudget(hints)
  const instant = new Set(hotwords)
  return {
    terms,
    hotwords,
    textOnly: terms.filter(t => !instant.has(t)),
    excluded: [
      ...excluded.filter(item => !item.textOnly),
      ...exceeded.map(entry => ({
        term: privateHint(entry) ? '已隐藏' : entry.split(/[=＝]/u, 1)[0].trim() || '未命名项',
        reason: '超出 600 字输入范围',
      })),
    ],
  }
}

// The launch sheet is a private view, but even here do not render a hidden
// word, path or image. Reference the speaker's approved material by position.
// Future speech is unknown. Only a pasted transcript has a literal preview.
export function openingFields(art, { speech, writer, explore, mode = 'voice', title = '', text = '' }) {
  const doc = art.prepared ? art.options.desk?.presentation : null
  const { terms, hotwords, excluded } = termPreview(art.hints, art.exceeded)
  const voice = !!speech && speech !== 'local'
  const fields = {
    terms: voice ? terms : [],
    hotwords: speech === 'aliyun' ? hotwords : [],
    keywords: speech === 'openai' ? terms.slice(0, 20) : [],
    omitted: excluded.length + (art.withheld || 0),
    title: reportText(title) ? title : '现场记录',
    topicWords: mode === 'voice' && !!explore && writer === 'deepseek',
    chapters: (doc?.sections || []).flatMap((s, i) => s.share && !s.private && s.text?.trim() ? [i + 1] : []),
    images: (doc?.cards || []).flatMap((c, i) =>
      !c.visibility || c.visibility === 'auto' ? [{ number: i + 1, region: !!c.region }] : []),
    ...photoChoice(art.options.startFill),
    drawing: art.options.startFill?.grant?.provider,
  }
  if (mode === 'text' && isCloud(writer)) {
    try {
      const { publicTitle, material, preview } = pastedSource(text, title)
      fields.title = publicTitle
      fields.text = preview ? '' : material
    } catch {
      fields.text = ''
    }
  }
  return fields
}

// Project only words still explicitly selected. A name removed during a
// recording must not reappear in the UI, the archive or a subsequent session.
export function liveTermState(hints, run, exceeded = []) {
  const budget = termPreview(hints, exceeded)
  const wanted = new Set(budget.terms)
  const current = new Set(run?.connected === true && Array.isArray(run.hotwords) ? run.hotwords : [])
  const context = new Set(Array.isArray(run?.sentTerms) ? run.sentTerms : run?.terms || [])
  return {
    connected: run?.connected === true,
    active: budget.terms.filter(word => current.has(word)),
    textOnly: budget.terms.filter(word => !current.has(word) && context.has(word)),
    pending: budget.hotwords.filter(word => !current.has(word)),
    waiting: budget.terms.filter(word => !context.has(word)),
    removed: [...current].filter(word => !wanted.has(word)).length,
    excluded: budget.excluded,
  }
}
