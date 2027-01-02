// Spoken measures can be mis-segmented as an unrelated noun. Keep the
// original utterance, punctuation and token offsets. Only let an ordinary
// text panel underline a complete action if the old accent fell inside it.
const breath = /(?:(?:喝|饮|抿|尝|啜)(?:了|上|过)?(?:一|两|几)?(?:口|杯|碗)(?:[冷热温冰白淡浓清凉]?水|[浓淡热凉冰]?茶|牛奶|咖啡|汤)|(?:吃|扒|尝)(?:了|过)?(?:一|两|几)?(?:口|碗)(?:饭|粥|面)|(?:喘|叹|松|吸|呼)(?:了|过)?(?:一|几)?口气|(?:开了(?:一|两)次会|刷了(?:一|两)次卡|请了(?:一|两)次假))(?=$|[。，！!、,；;：:…]|以后|之后|再|才|接着|然后|就)/gu
const lightCount = /^(?:有|还剩|剩|共|来了|又有|大概有|还有|也有|需要|带了|买了|看到|拿出|送来|找到|收到)[一两几]$/u
const unit = /^[个件名张辆只份块些把支台条位场间套副本封瓶杯种对架盏棵扇双次层座口门顿]/u
// In a short separable verb the aspect marker alone is never the point.
// Leave a longer object such as a song title or a measured duration alone.
const action = /(?:下(?:起了?|着|了)[雨雪]|刮(?:起了?|着|了)风|起了[风雾]|唱起了?歌|跳起了?舞|弹起了?琴|敲起了?鼓|吹起了?笛|鼓起了?掌|响起了?铃|生起了?火|点起了?灯|升起了?帆|散了步|开了灯|关了灯|开了门|关了门|熄了灯|关了窗|翻了页|签了字|拍了手|点了点头|摇了摇头)(?=$|[。，！!、,；;：:…]|以后|之后|再|才|接着|然后|就)/gu

export function lightCountLead(token, next) {
  return lightCount.test(token) && unit.test(next || '')
}

export function breathAccent(text, parts, index) {
  if (index < 0 || text.length > 100) return index
  const at = parts.slice(0, index).join('').length
  for (const pattern of [breath, action]) for (const m of text.matchAll(pattern)) {
    const end = m.index + m[0].length
    if (at < m.index || at >= end) continue
    if (pattern === action && /[还没不未别无]$/u.test(text.slice(0,m.index))) return -1
    if (m[0].length > 6) return -1
    let cursor = 0, start = -1
    for (let i = 0; i < parts.length; i++) {
      if (cursor === m.index) start = i
      cursor += parts[i].length
      if (cursor < end) continue
      if (start < 0 || cursor !== end) return -1
      parts.splice(start, i - start + 1, m[0])
      return start
    }
  }
  return index
}
