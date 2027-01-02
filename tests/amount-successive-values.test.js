// Synthetic finals through the recorder, projector, private copy and public readers.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stageView } from '../src/editorial.js'
import { createShadow } from '../src/engine/adapters.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { projectStage } from '../src/engine/project.js'
import { pointEvidence } from '../src/engine/evidence.js'
import { snapshotFor, readSnapshot } from '../src/engine/storage.js'
import { restoreValueSources, screenValuePhotos, valueArchiveFields } from '../src/engine/valueRestore.js'
import { canvasData } from '../src/sessions.js'
import { legacyProjection, modelSource } from '../src/legacyPublication.js'
import { publicReport, transcriptTopics } from '../src/publicReport.js'
import { publicMap } from '../src/publicMap.js'
import { publicHistory } from '../src/publicHistory.js'
import { liveMarkdown } from '../src/live.js'
import { reportSource } from '../src/ai.js'
import { contextPayload } from '../src/asrSession.js'

function room(saved) {
  let s = saved ?? { id: 'paired-prices', title: '讨论', theme: 'ink', writer: 'excerpt',
    speech: 'whisper-speakers', records: [], outline: [], sources: {}, autoArt: false }
  const book = createShadow(s.id)
  if (saved) restoreValueSources(s, book)
  let frame
  const show = () => (frame = projectStage(screenValuePhotos(stageView(s)), book, {}, frame))
  function say(line) {
    const r = { recorded: true, speaker: '发言人', ...(typeof line === 'string' ? { text: line } : line) }
    const records = [...s.records, r]
    book.sync(records, s.outline.map(b => ({ label: b.label, id: b.topicId })))
    const { outline, sources, spokenEdits } = recordedExcerpt(s, r, s.records.length, book.rows)
    s = { ...s, records, outline, sources, ...(spokenEdits && { spokenEdits }) }
    show()
    return api
  }
  function save() {
    const data = { ...s, ...valueArchiveFields(s, book.rows) }
    const engineV2 = snapshotFor(data, book, [], [], frame)
    const copy = canvasData(structuredClone({ ...data, engineV2 }))
    assert.ok(readSnapshot(copy, copy.engineV2))
    return copy
  }
  const points = () => show().graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
  const links = text => pointEvidence(show(), book.rows).find(p => p.label === text)?.links.map(l => l.index)
  const api = { say, show, save, points, links, open: () => room(save()), book,
    labels: () => points().map(p => p.text).filter(Boolean), get data() { return s } }
  return api
}

function run(...lines) {
  return lines.reduce((r, text) => r.say(text), room())
}

function hidden(r, pattern, all = false) {
  const s = r.data, frame = r.show()
  const views = { graph: frame.graph, report: publicReport(s), preview: reportSource(s),
    markdown: liveMarkdown(s), topics: transcriptTopics(s), context: contextPayload(s) }
  if (all) views.fallback = frame.fallback
  for (const rows of [undefined, r.book.rows]) {
    const projected = legacyProjection(stageView(s), rows)
    const { photos, cover, outline, records, spokenEdits } = projected.fallback
    views[rows ? 'journal' : 'file'] = { photos, cover, outline, records, spokenEdits,
      model: modelSource(s, rows), map: publicMap(projected.fallback, false), history: publicHistory(projected) }
  }
  for (const [key, value] of Object.entries(views)) assert.doesNotMatch(JSON.stringify(value), pattern, key)
}

const a = '东廊运费为17万元', b = '西廊运费为25万元', x = '东廊运费更正为39万元。'
const y = '西廊运费更正为51万元。', z = '西廊运费更正为72万元。'
const first = a + '。', second = b + '。', cue = '上一笔更正一下。', undo = '撤回上一句。'
const combined = a + '，' + second, dual = x.slice(0, -1) + '，' + y
const after = '东廊运费为39万元', peer = '西廊运费为51万元', latest = '西廊运费为72万元'
const east = /(?:17|39)万元/u
for (const cancel of [undo, '上一句别上屏。']) {
  test('独立两笔 · ' + cancel + '保留另一笔的来源，重开后允许连改', () => {
    const r = run(first, second, x, cancel)
    assert.deepEqual(r.labels(), [b])
    assert.deepEqual(r.links(b), [1])
    hidden(r, east, true)
    const current = r.open()
    assert.deepEqual(current.labels(), [b])
    assert.deepEqual(current.say(y).labels(), [peer])
    assert.deepEqual(current.links(peer), [4, 1])
    const last = current.open().say(z).open()
    assert.deepEqual(last.labels(), [latest])
    assert.deepEqual(last.links(latest), [5, 4, 1])
    assert.deepEqual(last.data.records.map(r => r.text), [first, second, x, cancel, y, z])
    hidden(last, /(?:17|25|39|51)万元/u)
  })
}

test('两笔先后更新，撤回最后一句不能连带撤回先改的另一笔', () => {
  const current = run(first, second, y, x).open().say(undo).open()
  assert.deepEqual(current.labels(), [peer])
  assert.deepEqual(current.links(peer), [2, 1])
  assert.deepEqual(current.say(z).labels(), [latest])
  assert.deepEqual(current.links(latest), [5, 2, 1])
  hidden(current, east, true)
})

test('一条原句或一条指令带两笔，不拆开共享证据', () => {
  for (const r of [run(combined, x, undo), run(first, second, dual, '东廊运费更正为67万元。', undo)])
    for (const s of [r, r.open()]) hidden(s, /(?:17|25|39|51|67)万元/u, true)
})

test('另一笔后来才讲，撤掉它时更正仍回指自己的原话', () => {
  const r = run(first, x, second, undo)
  for (const s of [r, r.open()]) {
    assert.deepEqual(s.labels(), [after])
    assert.deepEqual(s.links(after), [1, 0])
    hidden(s, /25万元/u, true)
  }
})

test('屏幕禁令之后独立的新定稿能改，撤销链不提供授权', () => {
  const r = run(first, x, '上一句别上屏。', '讨论下周交通。', second, y)
  assert.ok(r.labels().includes(peer))
  assert.deepEqual(r.open().links(peer), [5, 4])
  hidden(r.open(), east, true)
})

for (const [name, lines] of Object.entries({
  指错前句: [first, second, '上一句，' + x],
  指错前笔: [first, second, '上一笔，' + x],
  跨句错指: [first, second, '上一句说错了。', x],
  错误续指: [first, second, cue, after + '。'],
  中间换题: [first, '稍后再讨论进场时间。', '上一笔，' + x],
  多项前句: [combined, '上一笔，' + x],
  未来对象: [first, second, '下一笔，' + x],
  指定日期不符: [first, '上个月，' + x],
  提示待核: [first, { text: cue, checking: true }, x],
  无单位的原数: [first, '东廊运费从17改成39万元。'],
  两份同文: [first, first, x],
  两位同文: [first, { text: first, speaker: '嘉宾' }, x],
  另一个来源未核: [first, { text: '东廊运费为25万元。', private: true }, x],
})) test('不指定目标 · ' + name, () => {
  const r = run(...lines)
  for (const s of [r, r.open()]) {
    assert.equal(s.data.spokenEdits?.length || 0, 0)
    hidden(s, /39万元/u)
  }
})

test('上笔是新近的更正，不能跳回更早的同屏对象', () => {
  const bad = run(first, second, x, '上一笔再改一下，' + y)
  assert.deepEqual(bad.labels(), [after, b])
  hidden(bad.open(), /51万元/u)
  const good = run(first, second, x, '上一笔，东廊运费更正为68万元。')
  assert.deepEqual(good.open().links('东廊运费为68万元'), [3, 2, 0])
})

test('同一主体的费用与运费需要区分，完整栏名仍可更正', () => {
  const other = '东廊费用为25万元。'
  const short = run(other, first, '东廊更正为39万元。')
  assert.deepEqual(short.labels(), ['东廊费用为25万元', a])
  hidden(short, /39万元/u)
  assert.deepEqual(run(other, first, x).open().labels(), ['东廊费用为25万元', after])
})

test('独立来源同名异值、同额异期以及正常新句保留', () => {
  const person = run(first, { text: '东廊运费为25万元。', speaker: '嘉宾' }, x)
  assert.deepEqual(person.open().labels(), [after, '东廊运费为25万元'])
  assert.deepEqual(person.links(after), [2, 0])
  assert.deepEqual(run(first, x, '去年' + first).labels(), [after, '去年' + a])
  assert.deepEqual(run(first, cue, '西廊保养费为30万元。').labels(), [a, '西廊保养费为30万元'])
  assert.ok(run(first, '更正一下。', '稍后讨论。', after + '。').labels().includes(after))
})

for (const [lead, reading] of [[cue, after + '。'], ['更正上一句。', after + '。'], ['上一句说错了。', x]])
  test('指向一致 · ' + lead + '原句、提示、新数共同可核', () => {
    const r = run(second, first, lead, reading)
    for (const s of [r, r.open()]) {
      assert.deepEqual(s.labels(), [b, after])
      assert.deepEqual(s.links(after), [3, 2, 1])
      hidden(s, /17万元/u)
    }
    const newer = r.open().say('东廊运费更正为69万元。')
    assert.deepEqual(newer.labels(), [b, '东廊运费为69万元'])
    const final = newer.say(undo).open()
    assert.deepEqual(final.labels(), [b])
    hidden(final, /(?:17|39|69)万元/u, true)
  })

test('保留原始命令，带新旧数的改口不能向公开出口复述历史数', () => {
  const old = '东廊运费从39万元改为63万元。'
  const r = run(first, x, old)
  assert.deepEqual(r.labels(), ['东廊运费为63万元'])
  assert.equal(r.data.records[2].text, old)
  hidden(r, east)
  const newer = r.open().say('东廊运费更正为71万元。')
  assert.deepEqual(newer.labels(), ['东廊运费为71万元'])
  hidden(newer.open(), /(?:17|39|63)万元/u)
  assert.deepEqual(run(first, x, '东廊运费从17万元改为63万元。').labels(), [after])
})

test('重复过期的原话不生成第二次主张，也不阻止后续新指令', () => {
  const r = run(first, x, '刚才说的东廊运费是17万元。', first)
  assert.deepEqual(r.labels(), [after])
  hidden(r, /17万元/u)
  assert.deepEqual(r.say('东廊运费更正为95万元。').labels(), ['东廊运费为95万元'])
  assert.deepEqual(run(first, x, '东廊运费改回17万元。').labels(), [after])
})

test('同一人旧百分比不应从单独的图表分支复活，保留其他人的独立图', () => {
  const text = '东区入场率为17%。', revise = '东区入场率更正为39%。'
  for (const older of [text, '东区入场率是17%。']) {
    const r = run(text, revise, older)
    for (const s of [r, r.open()]) {
      assert.deepEqual(s.labels(), ['东区入场率为39%'])
      assert.deepEqual(s.points().map(p => String(p.mark?.value)), ['39'])
      hidden(s, /17%/u)
    }
  }
  const guest = run(text, revise, { text, speaker: '嘉宾' })
  assert.deepEqual(guest.labels().sort(), ['东区入场率为17%', '东区入场率为39%'])
  assert.ok(run(text, revise, '西区入场率为17%。').labels().includes('西区入场率为17%'))
  for (const n of [17, 39]) hidden(run(text, revise, undo, '东区入场率是' + n + '%。').open(), /(?:17|39)%/u, true)
})

test('撤回后不出现过期插图，未过期的独立锚点在正常更正时保留', () => {
  const src = 'data:image/png;base64,U1RBTEU='
  const set = (s, i) => {
    const t = s.data.outline[0]
    s.data.photos = { [t.label]: { src, anchor: t.points[i] } }
  }
  for (const newer of [false, true]) {
    const r = run(first, second)
    if (newer) r.say(x)
    set(r, 0)
    if (!newer) r.say(x)
    r.say(undo)
    for (const s of [r, r.open()]) {
      assert.deepEqual(s.labels(), [b])
      hidden(s, /17万元|39万元|U1RBTEU=/u, true)
    }
  }
  const ok = run(first, second)
  set(ok, 1)
  assert.match(JSON.stringify(ok.say(x).show().graph), /U1RBTEU=/u)
})

for (const reopened of [false, true]) test((reopened ? '重开后' : '首次保存前') + '替换记录、指代句或更正步骤，另存不能补证', () => {
  for (const key of [0, 1, 2, 'step']) {
    let r = run(first, cue, x)
    if (reopened) r = r.open()
    assert.deepEqual(r.labels(), [after])
    if (key === 'step') r.data.spokenEdits[0] = { ...r.data.spokenEdits[0] }
    else r.data.records[key] = { ...r.data.records[key] }
    hidden(r, east, true)
    hidden(r.open(), east, true)
  }
})

test('撤回一笔后，剩余来源被同文替换不能再借新副本发布', () => {
  const r = run(first, second, x, undo).open()
  assert.deepEqual(r.labels(), [b])
  r.data.records[1] = { ...r.data.records[1] }
  hidden(r, /(?:17|25|39)万元/u, true)
  hidden(r.open(), /(?:17|25|39)万元/u, true)
})

test('金额相同不能补全一个缩写栏名，即使讲话明示了旧数', () => {
  const head = '南楼费用为65元。', next = '南楼快递费为52元。'
  for (const t of ['南楼从65元改为71元。', '南楼的65元改为71元。']) {
    const r = run(head, next, t)
    assert.deepEqual(r.labels(), ['南楼费用为65元', '南楼快递费为52元'])
    hidden(r.open(), /71元/u)
  }
  const good = run(head, next, '南楼费用从65元改为71元。')
  assert.deepEqual(good.open().labels(), ['南楼费用为71元', '南楼快递费为52元'])
})

test('两个完整栏名复用同一费用名词时逐笔保留，缩写、异币和转述不能取得双栏', () => {
  for (const name of ['运费', '票价', '货款']) {
    const one = '南库' + name, two = '北库' + name
    const t = one + '为31元，' + two + '为57元。'
    const r = run(t)
    assert.deepEqual(r.labels(), [one + '为31元', two + '为57元'])
    const newer = r.open().say(two + '更正为64元。')
    assert.deepEqual(newer.labels(), [one + '为31元', two + '为64元'])
    assert.deepEqual(newer.links(two + '为64元'), [1, 0])
    for (const bad of [t.replace(two, '另一笔'), t.replace(two, one), t.replace('57元', '57万元'),
      t.replace('57元', '大约57元'), '同事说' + t]) assert.ok(run(bad).labels().length < 2, bad)
  }
})

test('前后两笔共用一条更正，另一条普通原话不受撤回影响', () => {
  const other = '讲完再布置展厅。'
  const r = run({ text: other, speaker: '甲' }, first, second, dual, undo).open()
  assert.deepEqual(r.labels(), [other.slice(0, -1)])
  hidden(r, /(?:17|25|39|51)万元/u, true)
})

for (const disk of [false, true]) {
  const timing = disk ? '已保存' : '首次保存前'
  test(timing + ' · 丢失跨句步骤不允许把余下记录解释成独立定稿', () => {
    for (const cancelled of [false, true]) {
      let r = run(second, first, cue, after + '。')
      assert.deepEqual(r.links(after), [3, 2, 1])
      if (cancelled) r.say(undo)
      const data = disk ? r.save() : r.data
      delete data.spokenEdits
      if (disk) r = room(data)
      hidden(r, east, true)
      hidden(r.open(), east, true)
    }
  })
  test(timing + ' · 手动缺失首步或中间一步，重排版本号也不允许旧值经副本流出', () => {
    for (const at of [0, 1]) {
      const r = run(second, first, x, '东廊运费更正为63万元。', '东廊运费更正为79万元。', undo)
      const data = disk ? r.save() : r.data
      assert.equal(data.spokenEdits.length, 3)
      data.spokenEdits.splice(at, 1)
      data.spokenEdits.forEach((e, i) => { e.version = i + 1 })
      const current = disk ? room(data) : r
      for (const s of [current, current.open()]) {
        hidden(s, /(?:17|39|63|79)万元/u, true)
        assert.deepEqual(publicReport(s.data).indices, [0])
      }
    }
  })
}

test('撤回后剩余原话在首次保存前被替换，或重开后标题错位，另存继续暂隐', () => {
  for (const mode of ['record', 'label']) {
    let r = run(first, second, x, undo)
    if (mode === 'record') r.data.records[1] = { ...r.data.records[1] }
    else {
      r = r.open()
      r.data.outline[0].label = '另一个主题'
    }
    hidden(r, /(?:17|25|39)万元/u, true)
    hidden(r.open(), /(?:17|25|39)万元/u, true)
  }
})

test('替换提示文本或移除其来源，暂隐新旧两数并保留私有原话', () => {
  for (const mode of ['text', 'group', 'reference']) {
    const r = run(first, cue, after + '。').open()
    if (mode === 'text') r.data.records[1].text = '我们还要确认。'
    if (mode === 'group') delete r.data.sources[r.data.outline[0].label]
    if (mode === 'reference') delete r.data.spokenEdits[0].leadRef
    for (const s of [r, r.open()]) {
      hidden(s, east, true)
      assert.equal(s.data.records[0].text, first)
    }
  }
})

test('同一句前置指向可连续复核三次，每次都重开，撤回后不遗留旧链', () => {
  let r = run(second, first)
  const refs = [1]
  for (const n of [39, 61, 77]) {
    r = r.open().say('上一笔，东廊运费更正为' + n + '万元。')
    refs.unshift(r.data.records.length - 1)
    const current = '东廊运费为' + n + '万元'
    assert.deepEqual(r.labels(), [b, current])
    assert.deepEqual(r.links(current), refs)
  }
  const last = r.open().say(undo).open()
  assert.deepEqual(last.labels(), [b])
  assert.deepEqual(last.links(b), [0])
  hidden(last, /(?:17|39|61|77)万元/u, true)
})

test('同名不同金额时，旧数不能越过明示的前一笔', () => {
  const r = run(first, '东廊运费为25万元。', '上一笔，东廊运费从17万元改为39万元。')
  assert.equal(r.data.spokenEdits?.length || 0, 0)
  assert.deepEqual(r.open().labels(), [a, '东廊运费为25万元'])
  hidden(r, /39万元/u)
})

test('两位发言人同一数值只换了系词，不能一次更正把两份来源一起删除', () => {
  const other = { text: '东廊运费是17万元。', speaker: '嘉宾' }
  for (const r of [run(first, other, x), run(other, first, x)]) {
    assert.equal(r.data.spokenEdits?.length || 0, 0)
    assert.deepEqual(r.open().labels().sort(), [a, other.text.slice(0, -1)].sort())
    hidden(r, /39万元/u)
  }
})

test('分句明确了刚才所指的对象，普通新一项叙述不继承改口', () => {
  for (const intro of ['我说的上一句，', '我指的是前一笔，']) {
    const r = run(first, second, intro + x)
    assert.deepEqual(r.labels(), [a, b])
    hidden(r, /39万元/u)
  }
  const normal = '新的运输费为39万元'
  assert.ok(run(first, second, '下一项，' + normal + '。').labels().includes(normal))
})

test('前句明确要改金额，下一句省略对象或单位、混入量词时不添新数字', () => {
  for (const lead of [cue, '修改上一句。']) {
    for (const part of ['东廊运费为58。', '东廊运费是五十八。', '就是58。', '58万元。', '东廊运费为58件。']) {
      const r = run(first, lead, part)
      for (const s of [r, r.open()]) {
        assert.deepEqual(s.labels(), [a])
        assert.equal(s.data.spokenEdits?.length || 0, 0)
        hidden(s, /58|五十八/u)
      }
    }
    const ordinary = '下周投放设备58件'
    assert.deepEqual(run(first, lead, ordinary + '。').labels(), [a, ordinary])
    assert.deepEqual(run(first, lead, x).open().links(after), [2, 1, 0])
  }
})
