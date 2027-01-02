import { reviewCue, rememberComparison } from './photoComparison.js'
import { choosePhoto } from './photoReview.js'

export const clean = value => value.normalize('NFKD').replace(/\p{M}/gu, '')
  .toLowerCase().replace(/[’‘]/gu, "'").replace(/[_. ,()–—-]+/gu, ' ').trim()
export const contains = (label, name) => (' ' + clean(label) + ' ').includes(' ' + clean(name) + ' ')

// A camera position is not the subject. "View of X seen from Y" can
// corroborate X. "Y seen from X" cannot, even with a depicts statement.
const viewPrefix =
  /^(?:(?:(?:an?|the) )?(?:(?:aerial|scenic|panoramic|street|wide|general|full|front|exterior) )?(?:view|overview|photo|photograph) of (?:the )?|the )/u
export function viewHeading(value) {
  return clean(value).replace(viewPrefix, '')
}
export function pointsAway(value, name) {
  const text = clean(value)
  if (contains(text, 'from ' + name) || contains(text, 'from the ' + name)) return true
  if (!/\bseen from\b/u.test(text)) return false
  return !viewHeading(value).startsWith(clean(name) + ' seen from ') ||
    contains(text.split(' seen from ').slice(1).join(' '), name)
}

// A numbered suffix can indicate a file series. It is not enough to
// conclude that the subject fills the photograph (see contextRisk).
const cameraSuffix =
  /^(?:(?:[a-z]{0,9}\d{2,9}|\d{1,4}|[a-z]{2,4}(?= (?:\d|january|february|march|april|may|june|july|august|september|october|november|december))|january|february|march|april|may|june|july|august|september|october|november|december|at (?:night|dawn|sunset|sunrise)|by night|in (?:spring|summer|autumn|winter)|panorama|aerial view)(?: |$))+$/u

export function matchesTitle(stem, name) {
  const title = viewHeading(stem)
  const label = clean(name)
  if (title.replace(/\d+$/u, '').replaceAll(' ', '') === label.replaceAll(' ', '')) return true
  if (!title.startsWith(label + ' ')) return false
  const tail = title.slice(label.length + 1)
  return cameraSuffix.test(tail) || /^seen from (?:the )?[a-z]+(?: [a-z]+){0,5}$/u.test(tail)
}

const surroundings =
  /\b(?:parking|highway|traffic|car park|bus stop|scenic drive|pavement|access road|entryway|stair(?:case|way)s?|steps|railings?|handrails?|turnstiles?|single segment|one section|parts? of|details?|components?|fragments?|background of|in the (?:far )?background|far away|away from|far off|in the distance|on the horizon|partially (?:obscured|hidden)|obscured by|out of focus|barely (?:seen|visible))\b|远景中|远方|一角|局部|遮挡|栏杆|台阶|零部件|远眺/u

// "Name Panel12" may describe a numbered part. Distinguish known camera
// tags, the name's own final word and compact repetitions of title words.
function numberedPart(stem, name) {
  const tag = /[ _-]([a-z]{2,})\d+$/iu.exec(stem)
  if (!tag || /^(?:img|image|pict|photo|frame|dsc[fn]?|dji|pxl)$/iu.test(tag[1])) return false
  if (name && clean(stem).replace(/\d+$/u, '').endsWith(' ' + clean(name).split(' ').at(-1))) return false
  const parts = tag[1].match(/[A-Z][a-z]+/gu)
  const words = clean(stem.slice(0, tag.index)).split(' ')
  return !parts || parts.length < 2 || parts.join('') !== tag[1] ||
    !parts.every((part, i) => words[words.length - parts.length + i]?.startsWith(part.toLowerCase()))
}

// Soft evidence only. A centred crop can recognise the object but says
// little about its size or whether a different foreground object dominates.
export function contextRisk(item, name) {
  if (reviewCue(item) || surroundings.test(clean(item.title + ' ' + (item.description || '')))) return true
  const stem = item.title.replace(/\.[^.]+$/u, '')
  if (numberedPart(stem, name)) return true
  if (!name) return false
  const heading = viewHeading(stem)
  const label = clean(name)
  if (!contains(stem, name) || matchesTitle(stem, name)) return false
  // The scenery is itself a valid subject for a named landscape. This
  // cannot turn the surrounding scenery into evidence for a structure.
  if (/\b(?:park|canyon|glacier|valley|range|reserve|islands?|desert|forest)$/u.test(label) &&
      /\b(?:landscapes?|seascapes?|scenery|panorama)$/u.test(heading) &&
      !/\b(?:at|near|beside|outside|from|behind|around)\b/u.test(heading)) return false
  if (!heading.startsWith(label + ' ')) return true
  const tail = heading.slice(label.length + 1)
  return !/^(?:from|at|in|view|on|by|over|during|looking|seen|aerial|sunrise|sunset|night|panorama|north|south|east|west|upper|lower)\b/u.test(tail) &&
    !/^[a-z]{2,6} (?:[a-z]+ )?\d{1,4}\b/u.test(tail)
}

export function sortSubjects(list, profiles) {
  // Diversity only breaks ties within the same subject tier.
  list.sort((a, b) => profiles.get(b).rank - profiles.get(a).rank)
  const seen = new Set(), repeats = new Set()
  for (const item of list) {
    const key = profiles.get(item).tier + ' ' + item.author.toLowerCase()
    if (seen.has(key)) repeats.add(item)
    seen.add(key)
  }
  list.sort((a, b) => profiles.get(b).tier - profiles.get(a).tier ||
    Number(repeats.has(a)) - Number(repeats.has(b)))
}

// Never manufacture scores or turn a failed check into a pass. Keep the
// presenter's unscored fallback, and use the existing visual margins within
// a tier. Downrank a non-focal subject even when the crop scored highly.
export function chooseSubject(options, scores) {
  const base = choosePhoto(scores, options.length)
  if (!base || !Array.isArray(scores) || scores.length !== options.length ||
      !options.every((_, i) => [scores[i]?.photo, scores[i]?.other]
        .every(n => Number.isFinite(n) && Math.abs(n) <= 100))) return base
  const viable = options.map(({ profile }, i) => ({
    index: i, tier: profile.tier, check: choosePhoto([scores[i]], 1),
  })).filter(r => r.check)
  const clear = viable.filter(r => r.tier && r.check.clear)
  const whole = viable.filter(r => r.tier)
  const pool = clear.length ? clear : whole.length ? whole : viable
  if (!pool.length) return null
  const tier = Math.max(...pool.map(r => r.tier))
  const group = pool.filter(r => r.tier === tier)
  const best = choosePhoto(group.map(r => scores[r.index]), group.length)
  return { index: group[best.index].index, clear: tier > 0 && best.clear }
}

export function compareSubjects(selected, options, scores, choice) {
  // The existing comparison store rechecks the second image independently.
  // Do not let it label a high-scoring, non-focal alternate as fully checked.
  if (Array.isArray(scores) && scores.length === options.length) {
    const keep = options.map((_, i) => i).filter(i => i === choice.index ||
      options[i].profile.tier || !choosePhoto([scores[i]], 1)?.clear)
    if (keep.length < options.length)
      return rememberComparison(selected, keep.map(i => options[i]), keep.map(i => scores[i]),
        { ...choice, index: keep.indexOf(choice.index) })
  }
  return rememberComparison(selected, options, scores, choice)
}
