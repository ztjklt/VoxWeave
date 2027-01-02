// These are views of the *same* verified subject, not another search.
// Keep the second copy out of returned JSON, public slots and session state.
import { choosePhoto } from './photoReview.js'

const previews = new WeakMap()
const maxPreview = 2 * 1024 * 1024

export function reviewCue(item) {
  if (typeof item?.title !== 'string') return ''
  const text = (item.title.slice(0, 250) + ' ' + (typeof item.description === 'string' ? item.description.slice(0, 250) : ''))
    .normalize('NFKC').replace(/[_-]+/gu, ' ')
  // Caption clues can be wrong. They may prompt a closer look, never
  // approve, veto, or rename a photograph.
  if (/\b(?:detail|part|inside|fragment|interior|section|close up|component|replica|exhibit)\b|局部|细节|部件|内景|特写/iu.test(text))
    return 'detail'
  if (/\b(?:distant|in the (?:far )?(?:distance|background)|barely visible|hidden behind)\b|隐约可见|远处|背景中/iu.test(text))
    return 'distance'
  if (/\b(?:entrance|in front of|beside|near|outside|next to|view from)\b|入口|附近|周边|旁边/iu.test(text))
    return 'nearby'
  return ''
}

export function rememberComparison(result, options, scores, choice) {
  const first = options[choice.index]
  const cue = reviewCue(first.item)
  let next
  // choosePhoto can suggest a single unscored primary for manual review.
  // A second view always needs complete, independent local scores.
  if (Array.isArray(scores) && scores.length === options.length && options.length <= 3 &&
      options.every((_, i) => [scores[i]?.photo, scores[i]?.other].every(n => Number.isFinite(n) && Math.abs(n) <= 100))) {
    for (const [index, option] of options.entries()) {
      const { src, item } = option
      if (index === choice.index || src === first.src || item.source === first.item.source ||
          typeof src !== 'string' || src.length > maxPreview) continue
      const check = choosePhoto([scores[index]], 1)
      // A photographic score by itself does not prove the subject. A
      // small positive margin can offer a second opinion only, clearly
      // labelled for the speaker, never for automatic display.
      if (!check || scores[index].photo < 25 || scores[index].photo <= scores[index].other) continue
      const warning = reviewCue(item)
      const score = scores[index].photo
      if (!next || (!warning && next.warning) ||
          (!!warning === !!next.warning && score > next.score)) {
        next = { option, warning, score, clear: check.clear }
      }
    }
  }
  const state = { cue }
  if (next) {
    const { item: { title, author, license, source }, src } = next.option
    state.other = Object.freeze({
      src, title, author, license, source,
      credit: 'Wikimedia Commons · ' + author + ' · ' + license,
    })
    state.otherCue = next.warning
    state.otherChecked = next.clear
  }
  if (cue || next) previews.set(result, state)
  return result
}

// Only the job that settled this request receives the comparison.
export function takeComparison(result) {
  const preview = previews.get(result)
  previews.delete(result)
  return preview
}
