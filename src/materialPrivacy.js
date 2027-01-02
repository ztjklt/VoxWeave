import { displayContext } from './displayAdverb.js'

// A local warning is only a reason to hold a picture back, never proof that
// every pixel is safe. Never persist the private matches or send them to ASR.
export const reviewLabels = {
  conflict: '同一张图也出现在限用章节',
  sensitive: '原图、来源或说明疑似含私人信息或限用提示',
  unclear: '图片文字把握不足',
  unavailable: '尚未核对图片文字',
  skipped: '已跳过本机识字',
  animated: '动态图需确认每一帧',
  masked: '已遮盖，请预览后再选用',
}

// A failed or partial reading is weaker evidence than an existing
// restriction in the file name, caption or another copy of the same image.
export const inconclusiveScan = reason => ['unclear', 'unavailable', 'skipped'].includes(reason)

// Keep an explicit manual choice, including a refusal. A bulk grant or an
// old implicit default is not consent to ignore a newly discovered conflict.
export function holdDuplicate(card) {
  const { quickGranted, cueHints, ...rest } = card
  return {
    ...rest,
    visibility: !card.visibility || quickGranted ? 'private' : card.visibility,
    reviewReason: !card.reviewReason || inconclusiveScan(card.reviewReason) ? 'conflict' : card.reviewReason,
  }
}

const compactPrint = text => String(text ?? '').normalize('NFKC').replace(/[\s\p{Cf}]/gu, '')

// A printed instruction can be split across rows or separated from its
// destination. Require an actual restriction and a display or sharing verb.
// In particular the 别 in 分别展示 or 特别展示 is not a prohibition.
const restriction = /(?:不(?:得|许|准|可(?:以)?|能|宜|要|再|允许)?|严禁|禁止|切?勿|谢绝|(?<!分|特|识|辨|区|级|类|个|鉴|差|判|性)别)/u
const destination = /(?:(?:对|向|给|面向)(?:外(?:部(?:人员)?)?|公众|他人|观众|听众|第三方|大家)|在(?:投影幕?|屏幕|大屏幕?|画布|投屏)(?:上|中|端)?)?/u
const exposure = /(?:公开|展示|显示|播出|播放|发布|上(?:大屏幕?|屏)|投屏|投影(?!仪)|外发|外传|外泄|泄露|转载|转发|分享|共享|传播|披露|传阅|上传|发送|公布|放映|外借|翻拍|复印|复制|(?:放|投|贴)(?:到|在)(?:大屏|屏幕|画布|投影))/u
const priorPermission = /(?:(?:未经|未获|未得|非经?)(?:允许|授权|同意|许可)请?)?/u
const printOrder = new RegExp(priorPermission.source + restriction.source +
  '(?:再|继续|直接)?(?:把|将)?(?:本|该|此|这)?(?:图片?|张图|文件|资料|内容|页面|页)?' +
  '(?:用于|用来|拿去)?' + destination.source + exposure.source, 'u')
const limited = /(?:仅限|仅供|限于)(?:本人|讲者|本组|(?:评审(?:组|人员)?|评委|参会人员|与会人员|会务组|项目组|团队|本部门)(?:使用|查阅|阅览|审阅|传阅|参考|(?=$|[\p{P}]))|(?:本?(?:小组|团队|项目组|公司|部门|机构|单位|学校))?内部(?:使用|传阅|参考)?)|(?:本人|讲者|评审|评委)专用|内部(?:专用|使用|传阅)|非公开|未公开|不得外泄|(?:donot|don['’]?t)(?:share|display|show|publish|post|distribute|forward|project)|notfor(?:publication|distribution|sharing|release)|internaluseonly/iu

export function printRestriction(text) {
  const normalized = compactPrint(text)
  return printOrder.test(normalized) || limited.test(normalized) ||
    (/[分特类]别展示/u.test(normalized) && /[分特类]别展示/u.test(displayContext(normalized)))
}

// A marginal note may be the beginning or the end of an instruction.
// A recipient, a condition or a sharing verb alone cannot clear an
// existing warning. Never classify the rest of a document from this.
export function uncertainPrintScope(text) {
  const label = compactPrint(text)
  return restriction.test(label) || exposure.test(label) || sensitivePrint(label) ||
    /禁|仅|限|只供|专用|内部|对外|授权|许可|同意|批准|请|须|需经/u.test(label)
}

// A source can withhold, never approve. Use explicit scope labels here, not
// broad OCR signals such as long numbers (camera timestamps) or e-mail glyphs.
export function restrictedSource(value) {
  if (!value) return false
  const label = value.normalize('NFKC').replace(/[_-]+/gu, ' ')
  return printRestriction(label) || /内部资料|仅自己|私密|涉密|机密|保密|未授权|未脱敏|未获许可/u.test(compactPrint(label)) ||
    /\b(?:private|confidential|secret)\b/iu.test(label)
}

// Broad scope requires a standalone instruction naming the whole file or
// the next image. Incidental mentions and quoted examples cannot inherit.
const notice = new RegExp('^请?(?:' + printOrder.source + '|' + limited.source + '|保密|内部资料)$', 'iu')
const references = [
  ['file', /^(?:本(?:文档|文件|材料|资料|篇|报告|手册|讲义|稿件)|整(?:份(?:文档|文件|材料|资料|报告)|篇(?:文档|报告)?)|全文)/u],
  ['next', /^(?:下图|下一?[张幅](?:图片?|插图|照片|图表))/u],
].map(([scope, start]) => [scope, start, new RegExp(start.source.slice(1) + '$', 'u')])
export function printNotice(line) {
  if (!/[本整全下]/u.test(line)) return
  const text = compactPrint(line).replace(/^#{1,6}/u, '').replace(/[。.!！]+$/u, '')
  for (const [scope, start, end] of references) {
    const ref = start.exec(text)
    if (ref && notice.test(text.slice(ref[0].length).replace(/^[:,，]/u, ''))) return scope
    const suffix = end.exec(text)
    if (suffix && notice.test(text.slice(0, suffix.index))) return scope
  }
}

// A narrow stem can disappear or be confused with a similar stroke in a
// low-confidence pass. Compare whole words only. Do not correct the text
// or label it sensitive on this evidence alone.
export function uncertainLabel(text, confidence) {
  if (!(confidence >= 0 && confidence < 80)) return false
  const words = String(text).normalize('NFKC').toLowerCase().match(/[a-z0-9|]+/gu) || []
  return words.some(word => {
    if (word.length < 6 || word.length > 12) return false
    for (const label of ['private', 'confidential', 'internalonly']) {
      if (word === label || (word.length !== label.length && word.length + 1 !== label.length)) continue
      for (let i = 0; i < label.length; i++) {
        if (!/[il]/u.test(label[i])) continue
        const missing = word.length < label.length
        if (!missing && !/[il1|]/u.test(word[i])) continue
        if (word.slice(0, i) === label.slice(0, i) &&
          word.slice(missing ? i : i + 1) === label.slice(i + 1)) return true
      }
    }
    return false
  })
}

export function sensitivePrint(text) {
  const normalized = compactPrint(text)
  if (printRestriction(normalized)) return true
  return /(?:\d[-().·]?){7}|电话|手机号码?|联系方式|仅自己|仅(?:供)?(?:内部|本人|讲者)|内参|内部资料|私[人密有]|保密|隐私|涉密|机密|禁[止]?外传|不可外发|不外传|勿投屏|不投屏|未脱敏|敏感信息|保護資料|僅供內部|隱私|機密|密碼|电话簿|通讯录|联系人|银行卡|护照|账号|帐号|账户|电子邮件|密码|验证码|身份证|住址|地址[:：]|卡号|密钥|令牌|二维码|电子邮箱|病历|患者|工号|学号|账号|私钥|请勿外传|不可(?:公开|展示)|[@＠]|private|confidential|internalonly|donot(?:share|display|publish|show)|secret|pass(?:word|code)|api[_-]?key|access[_-]?key|token|bearer/iu.test(normalized)
}

// Sparse OCR sometimes turns a circular graphic into a standalone @.
// Only discount an isolated margin glyph when the entire remaining block
// agrees with a confident paragraph read. Keep addresses split across
// lines, extra words in a corner, and every other privacy signal.
export function sparseSensitive(text, paragraphs) {
  if (!sensitivePrint(text)) return false
  const body = text.trim().normalize('NFKC')
  const withoutMark = body.replace(/^@(?:[ \t]*\r?\n){2,}|(?:\r?\n[ \t]*){2,}@$/u, '').trim()
  if (!withoutMark || body === withoutMark || sensitivePrint(withoutMark)) return true
  return !paragraphs.some(({ text: other, confidence }) =>
    confidence >= 90 && other.trim().normalize('NFKC') === withoutMark)
}

export function scanReview(result) {
  if (result?.sensitive || sensitivePrint(result?.text)) return 'sensitive'
  if (result?.unclear) return 'unclear'
  if (result?.empty && !result.text) return ''
  if (!result || !Number.isInteger(result.confidence)) return 'unavailable'
  if (result.confidence < 80 || result.confidence > 100) return 'unclear'
  return ''
}
