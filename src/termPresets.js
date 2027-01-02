// Domain term sheets are standard spellings only. Misheard forms belong to
// explicit "standard=variant" alias entries, never to the ASR decoding prompt.
export const termPresets = {
  finance: {
    label: '金融经济',
    terms: [
      'CPI',
      'PPI',
      'GDP',
      'PMI',
      'LPR',
      'MLF',
      '逆回购',
      '存款准备金',
      '国债收益率',
      '股指',
      '期货',
      '期权',
      '对价',
      '标的',
      '定金',
      '要约',
      '账目',
      '减值',
      '通胀',
      '通缩',
      '废止',
      '权利',
      '权力',
    ],
  },
  ai: {
    label: '人工智能',
    terms: [
      '大模型',
      'Transformer',
      '注意力机制',
      '微调',
      '对齐',
      '推理',
      '提示词',
      '上下文窗口',
      '向量数据库',
      '检索增强',
      '智能体',
      '多模态',
      '开源权重',
      '蒸馏',
      '量化',
      '参数量',
      '训练数据',
      'DeepSeek',
      'Ollama',
      'Whisper',
    ],
  },
  law: {
    label: '法律合规',
    terms: [
      '废止',
      '权利',
      '权力',
      '定金',
      '要约',
      '承诺',
      '违约',
      '侵权',
      '管辖',
      '仲裁',
      '诉讼',
      '举证',
      '时效',
      '抵押',
      '质押',
      '标的',
      '对价',
      '条例',
      '办法',
      '司法解释',
      '合规',
      '授权',
    ],
  },
  medical: {
    label: '医学健康',
    terms: [
      '适应症',
      '禁忌症',
      '副作用',
      '临床试验',
      '安慰剂',
      '对照组',
      '随访',
      '诊断',
      '鉴别诊断',
      '病理',
      '影像',
      '指标',
      '用药',
      '剂量',
      '疗程',
      '康复',
      '慢性病',
      '疫苗',
      '抗体',
      '基因测序',
    ],
  },
  diplomacy: {
    label: '时政外交',
    terms: [
      '外交部',
      '发言人',
      '郭嘉昆',
      '美方',
      '中方',
      '敦促',
      '磋商',
      '会晤',
      '记者会',
      '声明',
      '申明',
      '白皮书',
      '联合国',
      '安理会',
      '双边',
      '多边',
      '代表团',
      '访问',
      '通话',
      '表态',
      '制裁',
      '共识',
      '分歧',
      '共同声明',
    ],
  },
  event: {
    label: '活动展陈',
    terms: [
      '春日书展',
      '书展',
      '南门',
      '花园小径',
      '惠本区',
      '甲管',
      '乙馆',
      '设备区',
      '可用座位',
      '入场',
      '展区',
      '展台',
      '签售',
      '开幕',
      '闭幕',
      '导览',
      '预约',
      '志愿者',
      '安保',
      '动线',
      '场地',
      '席位',
    ],
  },
}

export const presetCatalog = () =>
  Object.entries(termPresets).map(([id, item]) => ({ id, label: item.label, terms: item.terms }))

export const presetTerms = (id) => (termPresets[id] ? [...termPresets[id].terms] : [])

const splitEntries = (text) =>
  String(text || '')
    .split(/[,，、;；\r\n\u2028\u2029]/u)
    .map((s) => s.trim())
    .filter(Boolean)

const keyOf = entry => entry.split(/[=＝]/u, 1)[0].trim().replace(/[\p{Zs}\t]+/gu, ' ').toLowerCase()

// Merge without dropping explicit "standard=alias" entries or exceeding the
// 600-character limit shared by the UI and the WebSocket first frame.
export function mergeHintReport(current, addition, max = 600) {
  const seen = new Set()
  const out = []
  let length = 0, added = 0, skipped = 0
  for (const [list, incoming] of [[current, false], [addition, true]]) {
    for (const entry of splitEntries(list)) {
      const key = keyOf(entry)
      if (!key) {
        if (incoming) skipped++
        continue
      }
      if (seen.has(key)) continue
      seen.add(key)
      const size = entry.length + (out.length ? 1 : 0)
      if (length + size > max) {
        skipped++
        continue
      }
      out.push(entry)
      length += size
      if (incoming) added++
    }
  }
  return { hints: out.join(','), added, skipped }
}

export function mergeHints(current, addition, max = 600) {
  return mergeHintReport(current, addition, max).hints
}

// Single-line inputs normally remove newlines before React sees them.
// Keep an alias intact, preserve the selection and never leave the first
// half of a name as a valid vocabulary item at a native maxlength cut.
export function pasteHints(value, start, end, raw) {
  const limit = 600
  const left = value.slice(0, start), right = value.slice(end)
  const space = limit - left.length - right.length
  const text = raw.replace(/^\uFEFF/u, '').replace(/(?:\r\n?|\n|\t|\u2028|\u2029)+/gu, ',')
  const inserted = part => ({ hints: left + part + right, cursor: left.length + part.length })
  if (!text.trim()) return { hints: value }
  if (text.length <= space) return inserted(text)
  const unchanged = { hints: value, warning: '词表最多 600 字，粘贴内容放不下，原词表未变。' }
  if ((left && !/[,，、;；]$/u.test(left)) || (right && !/^[,，、;；]/u.test(right))) return unchanged
  const complete = []
  let used = 0
  const words = splitEntries(text)
  for (const word of words) {
    const count = word.length + (complete.length ? 1 : 0)
    if (used + count > space) break
    used += count
    complete.push(word)
  }
  if (!complete.length) return unchanged
  const missed = words.length - complete.length
  return { ...inserted(complete.join(',')),
    ...(missed && { warning: '已保留 ' + complete.length + ' 项，末尾 ' + missed + ' 项超出 600 字，未加入。' }) }
}

// CSV/TXT: one term per cell or line, optionally "标准名=误听1/误听2".
// A header row containing 术语/term is skipped.
export function importHintReport(current, text) {
  const rows = String(text || '')
    .replace(/^\uFEFF/, '')
    .split(/[\r\n\u2028\u2029]+/u)
    .map((line) => line.trim())
    .filter(Boolean)
  const entries = []
  for (const row of rows) {
    const first = row.split(/[,，;；]/)[0].trim()
    if (entries.length === 0 && /^(术语|专有名词|term|terms?)$/i.test(first)) continue
    for (const part of row.split(/[,，、;；]/)) {
      const entry = part.trim()
      if (entry) entries.push(entry)
    }
  }
  return mergeHintReport(current, entries.join(','))
}

export function parseTermFile(text) {
  return importHintReport('', text).hints
}
