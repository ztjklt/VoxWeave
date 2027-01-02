import { privatePhotoTerm } from './terms.js'

// Only the automatic candidate path asks for these fields, within the
// existing imageinfo request. No link in the reply is ever followed.
const fields = ['License', 'LicenseUrl', 'AttributionRequired', 'Copyrighted', 'Restrictions']
export function fileEvidenceURL(url) {
  if (!url.startsWith('https://commons.wikimedia.org/w/api.php?')) return
  const request = new URL(url)
  const params = request.searchParams
  if (params.get('prop') !== 'imageinfo' || !params.has('iiextmetadatafilter')) return
  const current = params.get('iiextmetadatafilter').split('|')
  params.set('iiextmetadatafilter', [...new Set([...current, ...fields])].join('|'))
  return request.href
}

function compatibleLicense(meta) {
  const short = meta?.LicenseShortName?.value
  if (typeof short !== 'string' || !/^(?:CC0(?: 1\.0)?|Public domain)$/iu.test(short.trim())) return false
  const zero = /^CC0/iu.test(short.trim())
  for (const field of fields) {
    if (!Object.hasOwn(meta, field)) continue
    const value = meta[field]?.value
    if (field === 'Copyrighted' || field === 'AttributionRequired') {
      if (value !== false && !(typeof value === 'string' && /^false$/iu.test(value.trim()))) return false
    } else if (typeof value !== 'string') return false
    else if (field === 'License') {
      const known = zero ? /^(?:cc-zero|cc0(?:[- ]1\.0)?)$/iu : /^(?:pd|public domain)$/iu
      if (!known.test(value.trim())) return false
    } else if (field === 'LicenseUrl') {
      const link = /^https?:\/\/creativecommons\.org\/publicdomain\/(zero|mark)\/1\.0(?:\/(?:deed(?:\.[a-z-]+)?)?)?$/iu.exec(value.trim())
      if (link?.[1]?.toLowerCase() !== (zero ? 'zero' : 'mark')) return false
    } else if (value.trim()) return false
  }
  return true
}

// Preserve MediaWiki errors and rate-limit headers. Check contradictions
// before the shared manual picker flattens the metadata to a short label.
// Older records can lack optional flags, never the actual file licence.
export function fileChecks() {
  const claims = new Map(), disputed = new Set()
  function check(page) {
    const info = page?.imageinfo?.[0]
    const source = info?.descriptionurl
    if (typeof source !== 'string' || disputed.has(source)) return false
    const meta = info.extmetadata
    const author = meta?.Artist?.value
    if (!compatibleLicense(meta) || typeof author !== 'string' || !author.trim()) {
      disputed.add(source)
      return false
    }
    const claim = JSON.stringify([page.title, author.trim(), meta.LicenseShortName.value.trim().toLowerCase()])
    if (claims.has(source) && claims.get(source) !== claim) {
      disputed.add(source)
      return false
    }
    claims.set(source, claim)
    return true
  }
  return {
    // The same file can appear in several indexes. A later conflict
    // invalidates the earlier hit, even if the picker deduplicates it.
    eligible: item => claims.has(item.source) && !disputed.has(item.source),
    response(response) {
      return {
        ok: response.ok, status: response.status, headers: response.headers,
        async json() {
          const data = await response.json()
          if (!data?.query?.pages) return data
          const pages = Object.values(data.query.pages).filter(check)
          return { ...data, query: { ...data.query, pages } }
        },
      }
    },
  }
}

export function identifiedAuthor(author) {
  if (typeof author !== 'string' || !/^[\p{L}\p{N} .,’'()\/_-]{2,54}$/u.test(author) ||
      !/\p{L}/u.test(author) || privatePhotoTerm(author)) return false
  const text = author.normalize('NFKC').replace(/[._/ -]+/gu, ' ').trim()
  return !/unknown|anonymous|佚名|匿名|未署名|不详|未知|无署名|https?|www\.|\.com\b|\.net\b|\.org\b/iu.test(author) &&
    !/^(?:n a|na|none|null|not (?:known|available|provided|recorded|specified|credited)|unavailable|uncredited|unspecified|own work|public domain|cc0|no (?:author|credit)|作者不明|无名氏)$/iu.test(text)
}
