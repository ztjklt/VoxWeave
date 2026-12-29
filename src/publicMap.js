import { stageMode } from './stageScenes.js'
import { isImageProvider } from './artProvider.js'
import { reportPending, reportText } from './reportPolicy.js'

// Stored maps can predate the in-memory image loader. Never ask a viewer to
// load an arbitrary URL or serialize a path from the presenter's computer.
export function bundledArtwork(src) {
  return typeof src === 'string' && /^\/(?:art|relay)\/[\w-]+\.(?:png|jpe?g|webp|gif|avif)$/i.test(src)
}
export function publicImageSource(src) {
  return typeof src === 'string' &&
    (/^data:image\/(?:svg\+xml|png|jpeg|webp|gif|avif);base64,[a-z\d+/]+={0,2}$/i.test(src) ||
      bundledArtwork(src))
}

// Only a Commons file page identifies a retrieved image. upload/thumb are
// download hosts. A local file, a private page or a temporary download URL
// cannot establish an image's licence, including on restored older boards.
function commonsFile(source) {
  if (typeof source !== 'string' || source.length > 1024) return
  const path = /^https:\/\/commons\.wikimedia\.org\/wiki\/File:([^?#\s/]+)$/iu.exec(source)
  if (!path) return
  try {
    const name = decodeURIComponent(path[1]).replaceAll('_', ' ')
    if (/[\\/:#?%<>\p{Cc}\p{Cf}]|\.\./u.test(name) || !reportText(name)) return
    return name
  } catch {}
}

// Some old text outlines had a website credit but no image. Preserve that
// citation alone. A site root never authorizes the use of image pixels.
const siteRoot = /^https:\/\/(?:[a-z0-9][a-z0-9-]*\.)+[a-z]{2,24}\/?$/iu
function retrieved(photo, src = photo?.src) {
  if (photo?.license || photo?.author || photo?.credit) return true
  if (!photo?.source) return false
  // Legacy built-in art could have a short editor's note instead of a
  // source URL. It is never a licence and is never copied to the viewer.
  // A downloaded bitmap, link or named work still requires its credit.
  return !(bundledArtwork(src) && !photo.title && !photo.preview && !photo.url &&
    !photo.provider && reportText(photo.source) && /^[\p{L} ]{1,36}$/u.test(photo.source))
}

export function publicImageCredit(photo, allowed = reportText, textOnly = false) {
  if (reportPending(photo) || isImageProvider(photo.generatedBy)) return
  const { source, license, author, credit } = photo
  if (typeof license !== 'string' || !/^(?:CC0(?: 1\.0)?|Public domain)$/iu.test(license)) return
  const file = commonsFile(source)
  if (!file && !(textOnly && !photo.src && typeof source === 'string' &&
      siteRoot.test(source) && !/\.(?:local|internal|localhost|lan|home)\/?$/iu.test(source))) return
  if (credit && (typeof credit !== 'string' || credit.length > 120 ||
      !/^(?:Wikimedia )?Commons · [^<>\r\n\\]{1,100}$/u.test(credit))) return
  const title = photo.title || (credit && file)
  const safe = value => allowed(value) &&
    !/[\\\r\n]|(?:^|[\s:])(?:~|\.{1,2})?\/\S|\/[^/\s]+\.(?:png|jpe?g|gif|webp|avif|heic|pdf)$/iu.test(value)
  if (!safe(title) || !safe(license) || (author && !safe(author)) || (credit && !safe(credit))) return
  return { title, source, license, ...(author && { author }) }
}

export function unsupportedPhoto(pic) {
  return !!pic?.src && retrieved(pic) && !publicImageCredit(pic)
}

export function missingImageCredit(live) {
  return !!(live && ((live.cover && unsupportedPhoto({ ...live.coverSource, src: live.cover })) ||
    live.outline?.some(b => unsupportedPhoto(live.photos?.[b.label])) ||
    live.photoJobs?.some(job => job?.src && !job.candidate && !publicImageCredit(job))))
}

export function publicCover({ cover, coverSource }) {
  return cover == null || (publicImageSource(cover) && (!coverSource ||
    (!reportPending(coverSource) && (!retrieved(coverSource, cover) || publicImageCredit(coverSource)))))
    ? cover : null
}

// A photo entry may include a local filename, private search tags, an OCR
// transcript or an editor's original. Send only the actual chosen picture,
// its placement and the credit for a verified public source.
export function publicPhoto(photo, points) {
  if (reportPending(photo) || !publicImageSource(photo.src)) return null
  const { src, anchor, caption, generatedBy, automatic } = photo
  const credit = publicImageCredit(photo)
  if (retrieved(photo) && !credit) return null
  return {
    src,
    ...(automatic && { automatic: true }),
    ...(anchor && points.includes(anchor) && { anchor }),
    ...(isImageProvider(generatedBy) && { generatedBy }),
    ...(typeof src === 'string' && src.startsWith('/art/') && reportText(caption) && { caption }),
    ...credit,
  }
}

// Labels in local excerpts used to carry a shortened speaker followed by a
// middle dot and a serial. A legacy replay may only have the rendered label.
export function excerptNumber(label) {
  return Number(label?.match(/^.{1,4}·([1-9]\d{0,8})$/u)?.[1]) || undefined
}
// Positions change when an earlier contribution is withheld or regrouped.
// Use only the session's numeric topic identity, never a speaker's label.
export function excerptOffset(outline) {
  // Older zero-based topic sequences otherwise give both t0 and t1 the
  // fallback label 1. Derive the convention before withholding any rows.
  return outline?.some((topic) => topic.topicId === 't0') ? 1 : 0
}
export function excerptHeading(topic, position, offset = 0) {
  const stable = /^t(0|[1-9]\d{0,8})$/u.exec(topic.topicId)?.[1]
  return '片段 ' + ((stable == null ? 0 : Number(stable) + offset) || position + 1)
}
export function publicMap(live, hidden, offset = excerptOffset(live?.outline)) {
  if (!live) return null
  const { title, subtitle, page } = live
  const result = {
    title,
    subtitle,
    cover: publicCover(live),
    page,
    sceneMode: stageMode(live.sceneMode),
    showReactions: live.showReactions !== false && !live.needsReview,
    outline: [],
    photos: {},
    citations: {},
    reactions: {},
    emphasis: {},
  }
  for (const [i, b] of live.outline.entries()) {
    const key = b.label
    const byline = hidden && (b.from || excerptNumber(key))
    const label = byline ? excerptHeading(b, i, offset) : key
    result.outline.push({
      label,
      points: b.points,
      ...(/^t\d{1,9}$/.test(b.topicId) ? { topicId: b.topicId } : {}),
    })
    for (const field of ['photos', 'citations', 'reactions', 'emphasis']) {
      if (!Object.hasOwn(live[field] || {}, key)) continue
      let value = live[field][key]
      if (field === 'photos') value = publicPhoto(value, b.points)
      if (hidden && field === 'citations') value = { point: value.point, name: '发言', time: value.time }
      if (byline && field === 'emphasis' && (value.term === key || b.from?.includes(value.term)))
        value = { ...value, term: label }
      Object.defineProperty(result[field], label, { value, enumerable: true, configurable: true })
    }
  }
  const visible = (i) => result.outline[i]?.label === live.outline[i]?.label
  if (live.structure?.decisions?.length) result.decisions = live.structure.decisions.filter(visible)
  if (live.overview && live.structure) {
    result.overview = true
    // No source indices, speaker-side controls or report text on the wire.
    const { groups, focus, revisit, spotlight } = live.structure
    result.structure = {
      groups: groups
        .filter((g) => (g.head < 0 || visible(g.head)) && g.children.every(visible))
        .map(({ head, children, label, count }) => ({ head, children: [...children], label, count })),
      ...(focus ? { focus: { label: focus.label, count: focus.count } } : {}),
      ...(spotlight &&
      (spotlight.index < 0 || visible(spotlight.index)) &&
      spotlight.children.every(visible) &&
      (!hidden || !live.records?.some((r) => r.speaker && spotlight.label.includes(r.speaker)))
        ? {
            spotlight: {
              label: spotlight.label,
              index: spotlight.index,
              children: [...spotlight.children],
              explicit: spotlight.explicit,
              count: spotlight.count,
              relation: spotlight.relation,
            },
          }
        : {}),
      ...(revisit && visible(revisit.topic)
        ? { revisit: { topic: revisit.topic, point: revisit.point } }
        : {}),
    }
  }
  return result
}
