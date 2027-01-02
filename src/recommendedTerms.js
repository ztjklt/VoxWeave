import { presentationHintList, presentationTerms } from './presentationMaterials.js'
import { termBudget } from './terms.js'
import { hiddenSpeech } from './speechRelations.js'
import { foreignNames, foreignSpelling, namedPhrases, quotedVersion } from './namedPhrases.js'
import { disputedName, readingKey, retractsName } from './nameReading.js'
import { printRestriction } from './materialPrivacy.js'

const fold = (s) =>
  String(s || '')
    .normalize('NFKC')
    .trim()
    .replace(/\s+/gu, ' ')
    .toLowerCase()
const sensitive =
  /个人信息|仅自己|仅限内部|内部(?:资料|使用|专用|项目|会议|文档)|不(?:可|得|能|要)(?:上传|分享|公开)|隐私|私人|私密|口令|验证码|令牌|密钥|秘钥|密码|手机号|电话|邮箱|地址|证件|身份证|账户|账号|住址|联系方式|银行卡|病历|保密|机密|凭证|access[ _-]?key|api[ _-]?key|secret|token|bearer|password|passcode|credential|e-?mail|phone number|bank account|private|confidential|internal only|sk[-_]|-----BEGIN/iu
const unsafeName =
  /[，,、;；\r\n=＝@:\/\\]|\d{4}|[._]|(?:^|\s)(?:key|api|token|file|https?|www|com|zip|png|jpe?g|gif|webp|docx?|pptx?|xlsx?|txt|pdf|csv|md|json|mp[34])$|^[a-f0-9]{8,}$/iu
const unsafeLine =
  /@|[~/\\]|[a-z]:[\\/]|https?:|(?:^|[^a-z])(?:[a-z0-9_-]+\.)+(?:com|org|cn|net|io|edu|ai|dev|pdf|zip|png|jpe?g|gif|docx?|pptx?|xlsx?|txt|md)\b|[a-f\d]{24,}|\d{7}|(?:点击|单击|勾选|选中|菜单|按钮|设置项|权限|请打开|粘贴到|文件名|文件夹|压缩包|目录|路径|误写|口误|说错|拼错|写错|读错|更正|别念|不要念|不要读|不要说|不要发送|不做热词|排除|ignore (?:the|all|previous)|do not (?:read|send|use))/iu
const generic =
  /^(?:演讲|文档|工具|产品|名字|项目|软件|平台|公司|团队|内容|名称|文件|介绍|使用|添加|导入|记录|设置|识别|图片|重点词|原图|大家|自己|什么|问题|时间|测试|资料|会议|语音|功能|第一|第二|第三|登录|打开|关闭|清空|返回|保存|取消|删除|确认|点击|显示|继续|演示|demo|hello|thank you|chapter|page|slide|the|and|for|to|this|we|today|welcome|yes|no|ok|pdf|ppt|ai|url|http|html|sha[- ]?\d+)$/iu
const sentence =
  /^(?:我们|你们|他们|这个|那个|一个|一种|我是|我们是|正在|大家|已经|实际|所以|可以|需要|今天|比如|关于|接下来|第一|第二|第三|什么|怎么|为什么|这里|自己|请|我|你|他|在|要|是|有|把|让|不|第|这|那|将|做|看|用|the |a |an |it |we |you |i |our |this |please )|(?:应该|不会|可以|希望|一个|什么|的时候|的|吗|了|呢|吧|或者|以及|问题|有意思|同意|不同意|然后|怎么样)$/iu
const namedSuffix =
  /(?:研究所|研究院|博物馆|图书馆|实验室|工作室|大学|学院|科技|公园|保护区|科学院|出版社|大桥|山脉|湿地|水库|古城|海峡|星系|综合征|定律|算法|望远镜|探测器|计划|工程|项目)$/u

const restricted = /仅(?:供|限)?(?:讲者|本人|内部)|(?:非|未)公开|(?:不(?:可|得)?|禁止?|勿)(?:外发|外传|对外)|未授权/u
const deniedName = /(?:不(?:要|是|再|该|能|应|可(?:以)?|得)?|别|并非|未|没有)(?:叫|命名为|名为|简称|使用|选用|采用|用|把|将|开启|授权|识别)|私下|未(?:命名|设定|确[定认])|(?:单位|机构|方|全称)(?:不是|并非)|(?:不是|并非)\s*[「“『《"]|\bnot\s+(?:named|called)\b/iu

const unsafeSpelling = s => unsafeName.test(foreignSpelling(s) ? s.replace(/(?<=\d)\.(?=\d)/gu, '-') : s)
const credibleName = (s) => {
  if (!s || unsafeSpelling(s) || sensitive.test(s) || generic.test(s) || hiddenSpeech(s)) return false
  const normal = s.normalize('NFKC').trim()
  if (unsafeSpelling(normal) || sensitive.test(normal) || !termBudget(normal).terms.includes(normal))
    return false
  // Opaque identifiers, key fragments and obviously sentence-like entries are
  // inappropriate to submit even if extracted in a phrase marked with quotes.
  if (/^[\da-zA-Z+-]{14,}$/u.test(normal) && /\d|[a-z][A-Z].*[a-z][A-Z]/u.test(normal)) return false
  return !sentence.test(normal)
}

function source(section) {
  if (section.private || section.manualOnly || (section.ocrConfidence !== undefined && section.ocrConfidence < 80)) return
  const text = [section.title, section.text].join('\n').normalize('NFKC')
  if (sensitive.test(text) || restricted.test(text) || hiddenSpeech(text)) return
  // A manifest can contain capitalised tool and platform names that have
  // nothing to do with what is being presented.
  if ((text.match(/^\s*[0-9a-f]{24,}\b/gimu) || []).length >= 2) return
  const kept = [], denied = []
  for (const line of section.text.split(/\r?\n/u)) {
    if (!line.trim()) continue
    // A denial can follow its antecedent on the next line of a slide.
    if (retractsName(line)) kept.pop()
    if (deniedName.test(line) || disputedName(line)) denied.push(fold(line))
    else if (!unsafeLine.test(line.normalize('NFKC')) && !quotedVersion.test(line)) kept.push(line)
  }
  const body = kept.join('\n')
  if (!body.trim()) return
  const tagged = new Set(
    [...body.matchAll(/[「《“『"]([^」》”』"。！？\n]{2,18})[」》”』"]/gu)].map((m) => fold(m[1])),
  )
  return { body: fold(body), named: namedPhrases(body), foreign: new Set(foreignNames(body)),
    tagged, denied: denied.join('\n'), title: fold(section.title) }
}

// Index all eligible sections once. A scan must still have its own
// independent typed witness, and a quick grant must still match its origin.
function evidence(sections) {
  const sources = new Map(), owners = new Map()
  for (const section of sections) {
    const origin = source(section)
    if (!origin) continue
    sources.set(section.id, origin)
    for (const name of [...origin.named, ...origin.foreign]) {
      const key = readingKey(name)
      owners.set(key, owners.has(key) && owners.get(key) !== name ? null : name)
    }
  }
  const all = [...sources.values()].map(s => s.body).join('\n')
  return { sources, all, owners }
}

function rank(t, { sources, all, owners }) {
  const name = t.name.trim(),
    key = fold(name)
  const origin = sources.get(t.sectionId)
  const explicit = t.custom || t.kind === '手填'
  if (!credibleName(name) || (t.reading && !credibleName(t.reading))) return 0
  if (explicit) return 10
  if (owners.get(readingKey(name)) === null) return 0
  if (!origin || !origin.body.includes(key) || origin.denied.includes(key) ||
      t.kind === '图注' || t.kind === '触发语') return 0
  if (/^[A-Za-z]/u.test(name) && !origin.foreign.has(name)) return 0
  if (origin.named.has(name)) return 9
  const repeated = all.indexOf(key) !== all.lastIndexOf(key)
  if (
    origin.tagged.has(key) &&
    (name.length <= 6 || namedSuffix.test(name)) &&
    !/(?:的|需要|自动|显示|权限|设置|同意|切换|使用|添加|确认|导入|打开|修改)/u.test(name)
  )
    return 8
  if (/^[A-Za-z]/u.test(name)) {
    if (!foreignSpelling(name)) return 0
    return /[a-z][A-Z]| [A-Z]/u.test(name) ? 8 : 7
  }
  if (!/^[\p{Script=Han}]{3,12}$/u.test(name) || name.includes('的')) return 0
  // A short chapter title alone may trigger its illustration, but is not a proper name.
  // A file heading can itself be an introduction. Its named object competes
  // for a slot, not the whole clause containing it.
  if (namedSuffix.test(name) && (origin.title === key || repeated) && !namedPhrases(name).size) return 5
  return 0
}

// A high OCR score alone cannot verify a spelling. The first occurrence
// owns the term even if a typed passage was appended later. Re-extract
// names from eligible non-scan text so a prefix, a filename or a second
// reading of the same scan cannot count as an independent source.
export function scanApproval(doc) {
  const sections = doc?.sections || []
  const blocked = new Set((doc?.terms || []).filter(t => t.excluded || t.private).map(t => fold(t.name)))
  // A caption may be edited after indexing or restored from an older file.
  // Check the current content again before carrying a quick grant forward.
  const usable = new Set(sections.filter(s => !s.private && !s.manualOnly &&
    !printRestriction(s.title) && !printRestriction(s.text)).map(s => s.id))
  const scans = new Map(sections.filter(s => s.ocrConfidence !== undefined).map(s => [s.id, s]))
  const checked = new Map()
  let indexed, supported
  function allowTerm(term) {
    if (term.private || term.excluded || (term.sectionId && !usable.has(term.sectionId)) ||
        blocked.has(fold(term.name)) || (term.reading && blocked.has(fold(term.reading)))) return false
    const scan = scans.get(term.sectionId)
    // An import/reopen may carry an old quick selection after its evidence
    // changed. Never reattach it to a substring, a new version or a denial.
    if ((term.quickGranted || (!term.selected && term.reading)) && !term.custom && term.kind !== '手填') {
      if (!term.sectionId) return false
      indexed ??= evidence(sections)
      if (!rank(term, indexed)) return false
      // Extracted names have no inferred reading. A modified snapshot may
      // not silently append a second term under the original approval.
      if (term.reading && !rank({ ...term, name:term.reading, reading:'' }, indexed)) return false
    }
    if (!scan) return true
    if (!checked.has(scan))
      checked.set(scan, Number.isInteger(scan.ocrConfidence) && scan.ocrConfidence <= 100 && !!source(scan))
    if (!checked.get(scan) || term.reading) return false
    if (!supported) {
      const independent = sections.filter(s => !scans.has(s.id))
      const typed = evidence(independent)
      supported = new Set(presentationTerms(independent.filter(s => typed.sources.has(s.id)), [])
        .filter(t => rank(t, typed))
        .map(t => t.name.normalize('NFKC')))
    }
    return supported.has(term.name.normalize('NFKC'))
  }
  return { allowTerm, allowCard: card =>
    ![card.title, card.keywords, card.credit].some(printRestriction) &&
    (!card.sectionId || (usable.has(card.sectionId) && !scans.has(card.sectionId))) }
}

// Return identities from doc.terms. Applying the grant is the caller's action.
// Budget in the exact order in which the final hints will be built: inserting
// inferred names must never evict an already accepted manual term or reading.
export function recommendedTerms(doc, manualHints = '') {
  const terms = doc?.terms || []
  const chosen = new Set()
  if (!terms.length) return chosen
  const index = evidence(doc.sections || [])
  const { allowTerm } = scanApproval(doc)
  const plan = (extra) => {
    const picked = terms.filter((t) => t.selected || chosen.has(t) || t === extra)
    const { hints } = presentationHintList(
      { terms: picked.map((t) => (t.selected ? t : { ...t, selected: true, quickGranted: true })) },
      manualHints,
    )
    return {
      hints: new Set(hints.split(',').map(fold)),
      accepted: new Set(termBudget(hints).terms.map(fold)),
    }
  }
  let baseline = plan()
  const candidates = []
  for (const term of terms) {
    if (
      term.selected ||
      !allowTerm(term) ||
      (term.sectionId && !index.sources.has(term.sectionId))
    )
      continue
    const score = rank(term, index)
    if (score) candidates.push({ term, score })
  }
  candidates.sort((a, b) => b.score - a.score)
  for (const { term } of candidates) {
    if (baseline.accepted.size >= 24) break
    if (baseline.accepted.has(fold(term.name))) continue
    const next = plan(term)
    if (!next.accepted.has(fold(term.name)) || (term.reading && !next.accepted.has(fold(term.reading))))
      continue
    if (
      [...baseline.accepted].some((name) => !next.accepted.has(name)) ||
      [...baseline.hints].some((name) => name && !next.hints.has(name))
    )
      continue
    chosen.add(term)
    baseline = next
  }
  return chosen
}
