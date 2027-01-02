// Synthetic finals and ordinary published points. No media, clock or service.
import { createShadow } from '../../src/engine/adapters.js'

const zones = '东岸 西岸 南谷 北坡 高地 林场 平原 码头 桥头 前厅 后院 机房 工棚 海港 园区 河畔 山脚 广场 会场 站台 地库 新馆 老街 堤坝'.split(' ')
const tools = '表盘 焊点 梯架 仪器 装置 阀门 箱体 边框 底座 灯具 支架 水管 线缆 电机 铰链 开关 扶手 台面 导轨 滑轮 风机'.split(' ')

export function graphStream(count = 504, kind = 'meeting') {
  const session = {
    id: 'synthetic-' + kind, title: '工作日志', writer: 'excerpt', speech: 'whisper-speakers',
    records: [], outline: [], sources: {}, photos: {},
    ...(kind === 'route' && { routeBook: {} }),
  }
  const shadow = createShadow(session.id, () => 0)

  function append() {
    const i = session.records.length
    const label = kind === 'grounded' ? zones[i % zones.length] + tools[Math.floor(i / zones.length)]
      : kind === 'topics' ? '单元' + String.fromCodePoint(0x4e00 + i) + '工区' : '片段 ' + (i + 1)
    const speaker = '讲者' + (i % 4 + 1)
    const item = kind === 'grounded' ? label : '第' + (i + 1) + '区的' + tools[i % 6]
    const text = item +
      ['已完成校准', '已通过测试', '正在检查接缝', '检修后运转正常', '完成例行巡检'][i % 5]
    session.records.push({ recorded: true, text: text + '。', speaker, begin: i * 4, end: i * 4 + 3 })
    session.outline.push({ label, topicId: 't' + (i + 1), points: [text], pointSources: [i],
      ...(kind === 'meeting' && { from: speaker }) })
    session.sources[label] = [i]
  }
  for (let i = 0; i < count; i++) append()
  shadow.sync(session.records)
  return {
    session, shadow,
    next() {
      append()
      shadow.sync(session.records)
    },
    revise(i, text) {
      session.records[i] = { ...session.records[i], text: text + '。' }
      session.outline[i] = { ...session.outline[i], points: [text] }
      shadow.sync(session.records)
    },
    withdraw(i) {
      session.records[i] = { ...session.records[i], withdrawn: true }
      shadow.sync(session.records)
    },
  }
}

export function atlasInput({ session, shadow }, projection, sections, wanted = projection.graph.activeId) {
  const { graph } = projection, rows = shadow.rows
  const index = sections.sectionIndex(graph, projection, rows)
  const page = index.byId.get(wanted)
  return { graph, projection, rows, session,
    section: { index: page, latest: index.latest, total: index.pages.length, pages: index.overview },
    visible: sections.sectionGraph(graph, index, page),
    view: wanted === graph.activeId ? null : { focusId: wanted },
  }
}
