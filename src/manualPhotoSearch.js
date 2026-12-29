import { searchPublicImages } from './publicPhotoSearch.js'
import { publicImageTerm } from './legacyPublication.js'

// A manual Commons search may use the user's own words. For assisted
// search, never fall back to sending those words when the intent is missing.
export function publicPhotoIntent(view, term, intent) {
  const english = s => typeof s === 'string' && s.length <= 64 &&
    /^[A-Za-z][A-Za-z0-9 '-]+$/u.test(s) && publicImageTerm(view, s)
  return !!intent && !intent.skip && ['place', 'object'].includes(intent.kind) &&
    Array.isArray(intent.exclude) && publicImageTerm(view, intent.subject) &&
    term.includes(intent.subject) && english(intent.query) &&
    (!intent.gallery || (english(intent.gallery) &&
      intent.query.toLowerCase().includes(intent.gallery.toLowerCase())))
}

export async function manualPhotoSearch(
  { term, sessionId, assisted, signal, approval, photoLimit }, request, fetcher = fetch,
) {
  const active = () => !signal.aborted && publicImageTerm(approval(), term)
  if (!active()) return
  try {
    const intent = assisted
      ? await request('photo-intent', {
          sessionId, term: term.trim(), approved: true, ...(photoLimit !== undefined && { photoLimit }),
        }, signal)
      : undefined
    if (!active()) return
    if (assisted && (!intent || intent.skip))
      throw Error('没有明确的公共实景或物件，请用原件或保留文字。')
    const current = () => active() && (!assisted || publicPhotoIntent(approval(), term, intent))
    if (!current()) throw Error('检索词不适合公开，未发送到公共图库。')
    const list = await searchPublicImages(assisted ? intent.query : term, (url, options) => {
      if (!current()) throw Error('目标内容已变更，已停止检索')
      return fetcher(url, { ...options, signal: AbortSignal.any([signal, options.signal]) })
    }, intent)
    if (current()) return { intent, list }
  } catch (error) {
    if (active()) throw error
  }
}
