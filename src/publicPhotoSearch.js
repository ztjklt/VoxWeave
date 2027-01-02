import { commonsAccess } from './photoAvailability.js'
// Only a public keyword crosses this boundary. Commons HTML is never rendered.
const plain = (v, max = 250) =>
  typeof v === 'string'
    ? v
        .replace(/<[^>]*>/gu, ' ')
        .replace(/&\w+;/gu, ' ')
        .replace(/\s+/gu, ' ')
        .trim()
        .slice(0, max)
    : ''
const fold = v => v.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
// P275 CC0 or P6216 public domain. This reduces the proportion of results
// we must discard, but does not replace the license on the actual file.
const openPhotos = 'haswbstatement:P275=Q6938433|P6216=Q19652'
const proofLimit = 4096
export function candidates(data, intent, limit = 8, depicts = false, automatic = false) {
  const words = intent && fold(depicts && intent.gallery || intent.query)
    .split(/[ '-]+/u)
    .filter(
      (w) =>
        w.length >= 3 &&
        !/^(?:the|and|photo|photograph|view|city|picture|object|landmark|building)$/u.test(w),
    )
  return Object.values(data.query?.pages || {})
    .sort((a, b) => a.index - b.index)
    .flatMap((p) => {
      const info = p.imageinfo?.[0],
        meta = info?.extmetadata
      const title = plain(p.title).replace(/^File:/u, ''),
        source = info?.descriptionurl
      const license = plain(meta?.LicenseShortName?.value),
        author = plain(meta?.Artist?.value)
      // The old prefix can support a match. The whole caption can veto it.
      const description = plain(meta?.ImageDescription?.value, automatic ? proofLimit + 1 : 250)
      if (automatic && description.length > proofLimit) return []
      const preview = info?.thumburl
      if (
        !/^https:\/\/(upload|thumb)\.wikimedia\.org\//u.test(preview) ||
        !/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/u.test(source) ||
        !/^(CC0( 1.0)?|Public domain)$/iu.test(license)
      )
        return []
      if (intent) {
        // Invalid thumbnails cannot survive decoding. Do not let them fill
        // a limited download slot. Missing dimensions are checked on decode.
        if ((Number.isFinite(info.thumbwidth) && (info.thumbwidth < 540 || info.thumbwidth > 1280)) ||
            (Number.isFinite(info.thumbheight) && (info.thumbheight < 320 || info.thumbheight > 1920)))
          return []
        const label = fold((title + ' ' + description).replace(/_/gu, ' '))
        const match = description.length <= 250 ? label : fold((title + ' ' + description.slice(0, 250)).replace(/_/gu, ' '))
        if (
          !author ||
          !title ||
          !/^image\/(jpeg|png|webp)$/u.test(info.mime) ||
          !(info.width >= 540 && info.height >= 320) ||
          !words.length ||
          !words.every((w) => match.includes(w)) ||
          intent.exclude.some((x) => label.includes(fold(x))) ||
          /\b(?:map|logo|drawing|illustration|statue of|diagram|rendering|nude|graphic|screenshot)\b/iu.test(
            label,
          )
        )
          return []
      }
      return [
        { title, source, license, author, description, preview, width: info.width, height: info.height },
      ]
    })
    .slice(0, limit)
}

// Only send the already-approved English gallery title. An alias has to
// belong to that exact non-disambiguation page, not to another search hit.
async function albumIdentity(gallery, query) {
  const data = await query(new URLSearchParams({
    action: 'query', format: 'json', origin: '*',
    titles: gallery + '|Category:' + gallery,
    prop: 'pageprops|langlinks|pageterms', ppprop: 'wikibase_item|disambiguation',
    uselang: 'zh-cn', wbptterms: 'label|alias',
    lllang: 'zh', lllimit: '10', redirects: '1',
  }))
  const labels = new Set(), fallback = new Set()
  let id, ambiguous = false
  // A category is often a separate item from the subject it groups.
  // Follow only explicit gallery redirects, never arbitrary search hits.
  const canonical = title => {
    for (let i = 0; i < 5; i++) {
      const next = data.query?.redirects?.find(r => r.from === title)
      if (!next) return title
      if ('tofragment' in next || typeof next.to !== 'string') return ''
      title = next.to
    }
    return ''
  }
  const page = canonical(gallery), category = canonical('Category:' + gallery)
  for (const p of Object.values(data.query?.pages || {})) {
    const exact = p.ns === 0 && p.title === page
    if (!p.pageid || (!exact && !(p.ns === 14 && p.title === category))) continue
    if (p.pageprops && 'disambiguation' in p.pageprops) {
      ambiguous = true
      continue
    }
    if (!/^Q[1-9]\d{0,14}$/u.test(p.pageprops?.wikibase_item)) continue
    if (exact) {
      id = p.pageprops.wikibase_item
      for (const key of ['label', 'alias']) {
        const names = p.terms?.[key]
        if (Array.isArray(names)) for (const name of names.slice(0, 30))
          if (typeof name === 'string' && name.length <= 48 && /\p{Script=Han}/u.test(name))
            labels.add(name)
      }
    }
    for (const l of p.langlinks || [])
      if (l.lang === 'zh' && typeof l['*'] === 'string') (exact ? labels : fallback).add(l['*'])
  }
  // Only a resolved main-namespace identity can vouch for a local title.
  // It never becomes a search term. Do not use categories, subpages or fragments.
  const localTitle = !ambiguous && id && page !== gallery && page.length <= 64 &&
    /^\p{L}[\p{L}\p{M}'’-]+(?: [\p{L}\p{M}'’-]+){1,6}$/u.test(page) ? page : ''
  return { labels: [...(id ? labels : fallback)], id, ambiguous, localTitle }
}

export async function searchPublicImages(term, fetcher = fetch, intent, review) {
  if (commonsAccess.remaining()) throw Error('公共图库暂时限流，可继续演讲或改用本地原图')
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    origin: '*',
    generator: 'search',
    gsrsearch: term.trim() + ' haswbstatement:P275=Q6938433',
    gsrnamespace: '6',
    gsrlimit: review ? '50' : '20',
    prop: 'imageinfo',
    iiprop: 'url|mime|size|extmetadata',
    iiextmetadatafilter: 'LicenseShortName|Artist|ImageDescription',
    iiurlwidth: '960',
  })
  const deadline = AbortSignal.timeout(review?.withPixels ? 27000 : review ? 20500 : 12000)
  let busySearch
  const query = async (params) => {
    // Don't issue three more variants against an overloaded text index.
    // The Commons gallery and files already identified are separate.
    if (busySearch && params.get('generator') === 'search') return busySearch
    const res = await fetcher('https://commons.wikimedia.org/w/api.php?' + params, {
      signal: deadline,
      referrerPolicy: 'no-referrer',
      credentials: 'omit',
      redirect: 'error',
    })
    commonsAccess.observe(res)
    if (commonsAccess.remaining()) throw Error('公共图库暂时限流，可继续演讲或改用本地原图')
    if (!res.ok) throw Error('图片服务暂不可用，可继续演讲或选择本地图片')
    const data = await res.json()
    // MediaWiki can also report a rate limit inside a successful HTTP response.
    if (['ratelimited', 'maxlag'].includes(data?.error?.code)) {
      commonsAccess.observe({ status: 429, headers: res.headers })
      throw Error('公共图库暂时限流，可继续演讲或改用本地原图')
    }
    if (data?.error?.code === 'cirrussearch-too-busy-error') {
      busySearch = { error: { code: data.error.code } }
      return busySearch
    }
    if (review?.automatic && (!data || data.error || data.errors)) throw Error('图片信息不完整')
    return data
  }
  const gallery = intent?.gallery || term.trim()
  let identity
  async function approved(data, album = false, depicts = false) {
    if (!review) return candidates(data, intent)
    if (identity?.ambiguous) return []
    const photos = candidates(data, intent, 50, depicts, review.automatic)
    const local = review.withPixels && identity?.localTitle
    // Only a resolved subject page with an independent full spoken name
    // can separate an approved gallery name from a translated description.
    // The name still needs to be present in both the file title and caption.
    const exactName = !!(review.withPixels && review.translated && identity?.id &&
      intent?.gallery && gallery !== intent.query &&
      review.confirmsName?.(identity.labels))
    if (exactName) {
      const seen = new Set(photos.map(p => p.source))
      for (const item of candidates(data, { ...intent, query: gallery }, 50, false, review.automatic)) {
        if (!seen.has(item.source)) photos.push(item)
      }
    }
    if (local) {
      const seen = new Set(photos.map(p => p.source))
      for (const item of candidates(data, { ...intent, query: local }, 50, false, review.automatic)) {
        if (!seen.has(item.source)) photos.push(item)
      }
    }
    if (!photos.length) return []
    const filter = () => photos.filter(item =>
      review.accept(item, identity?.labels || [], album, depicts, local, exactName))
    const exact = filter()
    if (exact.length || !review.translated || identity) return exact
    identity = await albumIdentity(gallery, query)
    return identity.ambiguous ? [] : filter()
  }
  // If the verifier can compare pixels, collect several *different*
  // files. An exact name on a damaged sign is not evidence of a good photo.
  const pool = new Map()
  const collect = photos => {
    for (const photo of photos) if (!pool.has(photo.source)) pool.set(photo.source, photo)
    return pool.size >= 3
  }
  const result = () => [...pool.values()]
  async function extra(params) {
    try {
      return await query(params)
    } catch (error) {
      // Keep a previously verified result only when the optional comparison
      // was interrupted by the network. Back-off and abort still apply.
      if (pool.size && !commonsAccess.remaining() &&
          (error?.name === 'TimeoutError' || error instanceof TypeError)) return null
      throw error
    }
  }
  if ((review?.withPixels || review?.primaryOnly) && intent) {
    identity = await albumIdentity(gallery, query)
    if (identity.ambiguous) return []
    if (identity.id) {
      // P180 depicts. Do not infer a subject from category membership.
      const structured = new URLSearchParams(params)
      structured.set('gsrsearch', 'haswbstatement:P180=' + identity.id + ' ' + openPhotos)
      if (collect(await approved(await query(structured), false, true))) return result()
    }
    if (review.primaryOnly) return result()
    // Title index searches still go through exactly the same author and
    // CC0/public domain checks as the other results, before any download.
    const named = new URLSearchParams(params)
    const title = 'intitle:"' + gallery + '" filetype:bitmap'
    named.set('gsrsearch', title + ' ' + openPhotos)
    const direct = await extra(named)
    if (!direct || collect(await approved(direct))) return result()
    // Older files can have valid license metadata without a structured
    // statement. Never infer a license from either index or from the model.
    if (!direct.error) {
      named.set('gsrsearch', title)
      const more = await extra(named)
      if (!more || collect(await approved(more))) return result()
    }
    params.set('gsrsearch', gallery + ' haswbstatement:P275=Q6938433')
  }
  const data = await extra(params)
  if (!data) return result()
  const matches = await approved(data)
  if (matches.length && !review?.withPixels) return matches
  collect(matches)
  if (pool.size) return result()
  if (intent) {
    // A category lookup can work when the Commons full-text index is busy.
    for (const k of ['gsrsearch', 'gsrnamespace', 'gsrlimit']) params.delete(k)
    const albums = new URLSearchParams(params)
    albums.set('generator', 'images')
    albums.set('titles', gallery)
    albums.set('gimlimit', '50')
    albums.set('redirects', '1')
    const album = await query(albums)
    const photos = await approved(album, true)
    if (photos.length) return photos
    params.set('generator', 'categorymembers')
    params.set('gcmtitle', 'Category:' + gallery)
    params.set('gcmtype', 'file')
    params.set('gcmlimit', '40')
    const fallback = await query(params)
    if (!fallback.error && fallback.query) return approved(fallback)
  }
  if (data.error) throw Error('公共图库繁忙，请使用本地原件或稍后再试')
  return []
}
