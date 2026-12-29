// A local warning is only a reason to hold a picture back, never proof that
// every pixel is safe. Never persist the private matches or send them to ASR.
export const reviewLabels = {
  sensitive: '图内疑似有私人信息',
  unclear: '图片文字把握不足',
  unavailable: '尚未核对图片文字',
  skipped: '已跳过本机识字',
  animated: '动态图需确认每一帧',
  masked: '已遮盖，请预览后再选用',
}

export function sensitivePrint(text) {
  const normalized = String(text ?? '').normalize('NFKC').replace(/[\s\u200b-\u200f]/gu, '')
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
  if (result?.empty && !result.text) return ''
  if (!result || !Number.isInteger(result.confidence)) return 'unavailable'
  if (result.confidence < 80 || result.confidence > 100) return 'unclear'
  return ''
}
