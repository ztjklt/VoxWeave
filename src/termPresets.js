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
    .split(/[,，、;；\r\n]/)
    .map((s) => s.trim())
    .filter(Boolean)

const keyOf = (entry) => entry.split(/[=＝]/, 2)[0].trim().toLowerCase()

// Merge without dropping explicit "standard=alias" entries or exceeding the
// 600-character limit shared by the UI and the WebSocket first frame.
export function mergeHints(current, addition, max = 600) {
  const seen = new Set()
  const out = []
  for (const entry of splitEntries(current)) {
    const key = keyOf(entry)
    if (!key || seen.has(key)) continue
    seen.add(key)
    if (out.join(',').length + entry.length + 1 > max) continue
    out.push(entry)
  }
  for (const entry of splitEntries(addition)) {
    const key = keyOf(entry)
    if (!key || seen.has(key)) continue
    seen.add(key)
    if (out.join(',').length + entry.length + 1 > max) continue
    out.push(entry)
  }
  return out.join(',')
}

// CSV/TXT: one term per cell or line, optionally "标准名=误听1/误听2".
// A header row containing 术语/term is skipped.
export function parseTermFile(text) {
  const rows = String(text || '')
    .replace(/^\uFEFF/, '')
    .split(/[\r\n]+/)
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
  return mergeHints('', entries.join(','))
}
