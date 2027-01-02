import { pagePhrases, cueScope } from './pagePhrases.js'
import { hiddenSpeech } from './speechRelations.js'
import { isPlaceholder, matchPresentation } from './presentationMatch.js'
import { printRestriction } from './materialPrivacy.js'

// Local suggestions only. A suggestion never changes the document or the
// presenter's permissions. Check all other cards, including locked originals,
// before adding spoken cues that could otherwise claim someone else's picture.
const clean = (value) =>
  String(value ?? '')
    .normalize('NFKC')
    .trim()
const folded = (value) =>
  clean(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
const separate = /[,，、;；\r\n]+/u
const sensitive =
  /私人|私密|隐私|仅自己|仅讲者|仅本人|备注|草稿|内部(?!结构|构造|空间|剖面|布局|视图)|涉密|未公开|不得公开|不宜公开|禁止|不要放|别放|勿放|不展示|不投屏|不分享|不上屏|不上传|不外发|仅供参考|备选|备用|备份|候补|未授权|未脱敏|不得展示|非公开|客户名单|客户名录|人员名单|敏感信息|个人信息|收入明细|登录|收款码|支付码|工资|住院|病人|患者|未成年人|护照|银行卡|开户行|住址|病历|薪资|工号|学号|手机号|电话|邮箱|联系人|联系方式|账户|账号|帐号|通讯录|二维码|验证码|口令|令牌|凭证|私钥|访问码|confidential|private|do not (?:share|show|display)|internal only|secret|password|passcode|api[ _-]?key|access[ _-]?key|token|bearer\s|\b(?:sk|pk)-[a-z0-9_-]{10,}|@|https?:\/\/|(?:\d[ .-]?){9}/iu
const restricted = (s) => hiddenSpeech(s) || sensitive.test(clean(s)) || printRestriction(s)
const vague =
  /^(?:正文|首页|封面|封底|结尾|目录|前言|引言|总结|开场|结束语|谢谢大家|背景|附件|示意图|效果图|原图|海报|截图|素材|对比图|展示|演示|参考资料|其他|我们的|这个|那个|项目|方案|名字|问题|数据|开始|大家|今天|分享|主要内容|使用方法|下一步|第一部分|下一页|[这那上下一][张幅页]图?|(?:产品|团队|内容|项目|方案|部分|功能|系统|案例)(?:概览|简介|背景|介绍|展示|分析|详情|演示)|summary|overview|introduction|appendix|sample|test|demo|example)$/iu

function distinct(s) {
  const phrase = clean(s)
  if (!phrase || isPlaceholder(phrase) || vague.test(folded(phrase)) || restricted(phrase)) return false
  if (/[。!?！？；;\n\/\\@<>=]/u.test(phrase) || phrase.length > 48) return false
  const letters = phrase.match(/\p{L}/gu) || []
  if (letters.length < (/\p{Script=Han}/u.test(phrase) ? 3 : 4)) return false
  return !!matchPresentation(phrase, [{ title: phrase }])
}

function heading(value) {
  return clean(value)
    .replace(/^#+\s*/u, '')
    .replace(
      /^(?:第[一二三四五六七八九十百零〇\d]+(?:章|页|节|部分|篇)|\d{1,3}(?=[._、\s-]))[.、:_\s-]*/u,
      '',
    )
}

// A caption on its own line has a useful relationship with the immediately
// preceding introduction. Never use the following line or a neighbouring page.
function introducedAs(lines, title) {
  const index = lines.indexOf(title)
  if (index < 1 || index !== lines.lastIndexOf(title)) return ''
  return introduction(lines[index - 1])
}

// The importer checks this same rule before a restricted image caption
// can be mistaken for an introduction to its neighbour.
export function introduction(line) {
  if (/[?？]|假如|如果|不要|别看|不看|稍后|待会|例如|比如|先不|暂不|以后|预告|[“「]/u.test(line)) return ''
  const explicit = line.match(
    /(?:请|大家|一起|现在|可以)(?:来)?(?:看一下|看一眼|看看|看|展示|打开)([^。，、！,.]{3,20})[。！.]?$/u,
  )
  if (explicit) return explicit[1]
  return (
    line.match(
      /(?:准备|选|带来|找|收集|拿出|展示|展示给大家|拍摄|拍下|使用|分享)了?一[段张幅个份]([\p{L}]{2,10}(?:稿件|原文|材料|图纸|海报|图片|照片|截图|插图|图表|地图|示意图|作品|画作))(?=[，。,.]|$)/u,
    )?.[1] || ''
  )
}

export function individualCues(card, section) {
  const hints = [heading(card.title)]
  if (!section) return hints
  const lines = (section.text || '').split(/\n+/u).map(clean).filter(Boolean)
  hints.push(introducedAs(lines, clean(card.title)))
  return hints
}

function localCues(doc, card, section, bodies) {
  const hints = individualCues(card, section)
  if (!section || doc.cards.filter((c) => c.sectionId === section.id).length !== 1) return hints
  const name = heading(section.title)
  // Avoid turning a full sentence, generic heading or repeated chapter into a cue.
  if (
    name.length <= 28 &&
    !/[，,:：]/u.test(name) &&
    !doc.sections.some((s) => s !== section && folded(heading(s.title)) === folded(name))
  )
    hints.push(name)
  const passage = bodies.get(section)
  const specific = (doc.terms || []).filter(
    (t) =>
      !t.excluded && !t.private &&
      (t.selected || ['外文名', '名称', '原文标注', '专业术语', '产品', '机构', '地名'].includes(t.kind)) &&
      distinct(t.name) &&
      passage.includes(folded(t.name)) &&
      !doc.sections.some((s) => s !== section && bodies.get(s).includes(folded(t.name))),
  )
  const quotation = /(?:说[了过道]?|回答|写道|转述|提到|原话[是为]?|举例|例句|引[用述]|摘录(?:如下)?)\s*[：:]?\s*[“「『"]/u
  if (specific.length === 1 && !quotation.test(section.text)) hints.push(specific[0].name)
  // Only enrich an independently eligible, already named original. An
  // opted-out term must not re-enter the trigger list inside a passage.
  if (distinct(card.title)) hints.push(...pagePhrases(section, card))
  return hints
}

export function recommendedCards(doc) {
  const cards = doc?.cards || []
  if (!cards.length) return new Map()
  const { bodies, available } = cueScope(doc)
  const cropped = new Set()
  for (const [i, c] of cards.entries()) {
    if (!c.region) continue
    // Older saves kept the cropped selection immediately after the original.
    if (i) cropped.add(cards[i - 1])
    for (const other of cards) {
      if (other.title && clean(c.title).startsWith(clean(other.title).slice(0, 74) + ' · 局部'))
        cropped.add(other)
    }
  }
  const suggestions = new Map()
  const owners = new Map()
  for (const card of cards) {
    if (card.reviewReason || card.visibility !== 'private' || card.excluded || card.region || cropped.has(card)) continue
    const section = card.sectionId ? doc.sections?.find((s) => s.id === card.sectionId) : null
    // A name read from the picture cannot authorize that same picture.
    if (card.sectionId && (!section || section.private || section.manualOnly || section.ocrConfidence !== undefined)) continue
    if (
      [card.title, card.keywords, card.credit, section?.title, section?.text].some((v) => v && restricted(v))
    )
      continue
    if (card.src && cards.some((c) => c !== card && c.src === card.src)) continue
    const title = clean(card.title)
    const words = (card.keywords || '').split(separate).map(clean).filter(Boolean)
    const own = [title, ...words].filter(Boolean)
    if (own.some((cue) => matchPresentation(cue, cards) !== card && matchPresentation(cue, [card]) === card))
      continue
    // A real name should work on its own. A filename like IMG_012 can only
    // be recommended when the document supplies an independent, unique cue.
    if (words.some((word) => !distinct(word))) continue
    if (title && !distinct(title) && !isPlaceholder(title)) continue
    const hints = new Map()
    for (const hint of localCues(doc, card, section, bodies)) {
      if (!distinct(hint) || own.some((s) => folded(s) === folded(hint))) continue
      const keyword = clean(hint)
      // Checking each card separately also catches collisions where two
      // locked cards would otherwise cancel each other out in the matcher.
      if (separate.test(keyword) || matchPresentation(keyword, [card]) ||
          !available(section, keyword, card)) continue
      const key = folded(keyword)
      hints.set(key, keyword)
      owners.set(key, (owners.get(key) || new Set()).add(card))
    }
    suggestions.set(card, hints)
  }
  const result = new Map()
  for (const [card, hints] of suggestions) {
    const additions = []
    for (const [key, hint] of hints) {
      if (owners.get(key).size !== 1) continue
      if ([card.keywords, ...additions, hint].filter(Boolean).join('，').length <= 300) additions.push(hint)
    }
    if (distinct(card.title) || card.keywords?.trim() || additions.length)
      result.set(card, additions.join('，'))
  }
  return result
}
