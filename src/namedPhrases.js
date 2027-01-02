import { personalName } from './nameReading.js'

// Supplement segmentation with names explicitly identified in the material.
// Don't infer product names from arbitrary noun phrases or whole sentences.
const named = /(?:名称(?:为|是)|名字是|命名为|名为|叫[做作]?|简称(?:为|是)?|(?:项目|产品|软件|工具|设备|系统|平台|品牌|团队)(?:是|的?(?:全称|代号|中文名)(?:为|是)))/u
const mixed = /([\p{Script=Han}]{2,8}[A-Z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)?)/u
const attachedName = new RegExp('(?:' + named.source + '\\s*|[「“『《"])[\\p{Script=Han}]{2,10}[ \\t]*$', 'u')
const introductions = [
  new RegExp(named.source + '\\s*[「“『《"]?([\\p{Script=Han}]{2,10}?)(?=[」”』》"的，。、；：！？\\s]|$)', 'gu'),
  new RegExp(named.source + '\\s*' + mixed.source + '(?=[，。、；：！？,;!\\n]|\\.?[ \\t]*$)', 'gu'),
  new RegExp('[「“『《"]' + mixed.source + '[」”』》"]', 'gu'),
  /(?:(?:主办|承办|协办|合作)(?:单位|机构|方)|(?:团队|机构|公司|组织)的?全称)(?:是|为|[：:])\s*([\p{Script=Han}]{2,8}(?:研究所|研究院|实验室|工作室|学院|大学|协会|出版社|公司|集团))(?=[，。、；：！？\s]|$)/gu,
  /(?:产品|平台|软件|工具|服务|品牌|模型|系统|应用)(?:，|,|、)?\s*(?:比如|例如|包括|如)\s*([\p{Script=Han}]{2,10})(?=[，。、；：！？\s]|$)/gu,
  /(?:使用|采用|选用|接入|调用|集成)(?:了|的是)?([\p{Script=Han}]{2,10})的[\p{Script=Han}]{0,8}(?:服务|接口|工具|模型|平台|引擎|技术)/gu,
]
const phrase =
  /^(?:我们|这个|那个|一个|一种|大家|所有|用户|每个|自己|今天|主要|不是|需要|已经|可以|能够|什么|怎么|这里|为了|因为|使用|采用|支持|用于|进行|在|的|了|是|有|不|把|去|将|做|看|让)|(?:一个|时候|什么|这样|那样|的是|的|了|吗|吧|呢|然后|我们|大家|可以|已经)$/u

const words = typeof Intl.Segmenter === 'function' && new Intl.Segmenter('zh', { granularity: 'word' })

export function namedPhrases(text) {
  const found = new Set()
  for (const rule of introductions) {
    for (const hit of text.matchAll(rule)) {
      const [match, name] = hit
      const at = hit.index + match.lastIndexOf(name)
      if (personalName(text.slice(0, at), text.slice(at + name.length))) continue
      if (/^[ \t]+[A-Za-z\p{N}]/u.test(text.slice(hit.index + match.length))) continue
      // In 叫作…, 作 can also begin the noun. Leave ambiguous unquoted
      // readings for review instead of suggesting a truncated name.
      if (match === '叫作' + name && (!words || words.segment('作' + name).containing(0).segment !== '作')) continue
      if (!phrase.test(name) && !name.includes('的')) found.add(name)
    }
  }
  return found
}

// Also consider short numbered spellings as possible conflicts with
// a supplied glossary. This does not add automatic name suggestions.
const numbered = new RegExp('(?:' + named.source + '\\s*[「“『《"]?|[「“『《"])' +
  '([\\p{Script=Han}]{2,15}\\d{1,3}[号型代版]?)(?=[」”』》"的，。、；：！？\\s]|$)', 'gu')
export function* numberedReferences(text) {
  for (const hit of text.matchAll(numbered)) yield hit[1]
}

// A capitalized run beside a Han noun may be only a product suffix.
// Keep an independent occurrence, including ordinary Chinese verbs and
// connectors. An ambiguous boundary needs the presenter's manual choice.
const leftBoundary = /(?:名为|叫[做作]?|简称|称为|名称为|代号为|接入|调用|集成|介绍|提到|包括|例如|比如|来自|用|是|和|与|或|在|看|由|对|给|从)(?:了|过)?$/u
const rightBoundary = /^(?:的|是|和|与|或|有|在|能|可以|用于|提供|支持|中|里|上)/u
// Dots are supported only within a complete, short numeric version.
// This grammar never joins an arbitrary lower-case sentence or a URL.
export function foreignSpelling(name) {
  return /[A-Z]/u.test(name) &&
    /^[A-Za-z][A-Za-z\d+-]*(?: (?:[A-Z][A-Za-z\d+-]*|of|and|the)){0,4}(?: [vV]?\d{1,3}(?:[A-Z]{1,2}|(?:\.\d{1,3}){0,2})(?:-[A-Za-z]\w*)?(?: [A-Z][A-Za-z\d+-]*)?)?$/u.test(name)
}

// An edition outside the closing quote is still part of the identifier.
// Neither quoted text alone nor the bare number can stand for the whole.
export const quotedVersion = /[」”』》"]\s*(?:[vV]?\p{N}|第?[零〇一二两三四五六七八九十百]+[号型代版])/u

export function* foreignNames(text) {
  // Consume the whole run even when it will be rejected for length or
  // format. A version or an edition must not leave a shorter suggestion.
  for (const hit of text.matchAll(/[A-Za-z][A-Za-z0-9._+-]*(?:[ \t]+(?:of\b|the\b|and\b|[A-Z][A-Za-z0-9._+-]*|[vV]?[0-9][A-Za-z0-9._+-]*|(?:alpha|beta|rc)\d*\b))*/gu)) {
    const left = text.slice(Math.max(0, hit.index - 36), hit.index)
    const right = text.slice(hit.index + hit[0].length)
    if (attachedName.test(left) || /[\p{N}\p{Cf}_+./-]$/u.test(left) ||
        /^[ \t]*(?:\p{N}|[vV]\s*\p{N}|[-‐‑−+/])/u.test(right) ||
        (/\p{Script=Han}$/u.test(left) && !leftBoundary.test(left)) ||
        (/^\p{Script=Han}/u.test(right) && !rightBoundary.test(right))) continue
    const raw = hit[0].replace(/\.$/u, '').replace(/[ \t]+/gu, ' ')
    yield /\b(?:is|are|was|were)[ \t]+$/iu.test(left)
      ? raw.replace(/^(?:named|called)[ \t]+(?=[A-Z])/u, '') : raw
  }
}
