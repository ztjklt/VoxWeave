import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import '../scripts/blind-study/core.js'
import '../scripts/blind-study-29/rules.js'
import '../scripts/blind-study-29/condition.js'
import '../scripts/blind-study-29/report.js'
import { formalEntry } from '../scripts/blind-study-29/formal.mjs'
import { starterPack } from '../scripts/blind-study-29/kit.mjs'
import { indexMaterials, appendMaterials } from '../src/presentationImport.js'
import { recommendedCards } from '../src/recommendedCards.js'

const { FieldStudy: F, StudyConditions: C, StudyReport: R } = globalThis
// Test metadata only. No participant response is populated or exported.
function config(group) {
  const m = F.blank(group)
  Object.assign(m, {
    frozenAt: '2025-11-10T09:00:00+08:00',
    candidate: 'NEW-PRIVATE',
    baseline: 'OLD-PRIVATE',
    device: '固定屏幕',
    method: '匿名分组',
    keepStill: '空白段不演',
    budget: '离线预检',
    accountReady: true,
  })
  m.roster = m.roster.map((_, i) => 'PERSON' + i)
  for (const key of Object.keys(m.permissions)) m.permissions[key] = true
  for (const [i, row] of m.media.entries()) {
    for (const key of Object.keys(row)) if (!row[key]) row[key] = 'PRIVATE-' + key + '-' + i
    if (group === 'room') {
      row.material = '场所'
      row.target = [0.31, 0.4, 0.65, 0.6]
    }
    if (row.topic === '长讲') row.approxTenMinutes = true
  }
  m.rounds?.forEach((r, i) =>
    Object.assign(r, {
      lighting: '情境' + i,
      seat: '后排' + i,
      aspect: '16∶9',
      distanceM: 9,
      screenWidthCm: 380,
      screenHeightCm: 210,
      lux: 80 + 60 * i,
    }),
  )
  return m
}
function plan(m) {
  return F.freeze(m, Object.fromEntries(F.paths(m).map((v, i) => [v, i.toString(16).padStart(64, '0')])))
}
test('五组空白文件、登记空表及演练标记均不能变成真实得分', () => {
  for (const g of Object.keys(F.groups)) {
    assert.throws(() => F.validate(F.blank(g)))
    assert.throws(() => F.validate({ ...config(g), simulation: true }))
    assert.throws(() => F.verifyAnswers(plan(config(g)), []))
  }
  assert.throws(() => C.verify(C.blank(), []))
  assert.throws(() => R.crossReview({ type: 'director', simulation: true }, []))
})
test('任务仅带匿名材料指纹和必需问题，隐藏版本、题名、人员、坐标、顺序键和答案', () => {
  for (const group of Object.keys(F.groups)) {
    const m = config(group)
    for (const r of m.media)
      if (r.returnPrompt || r.prompt) {
        r.prompt = '请找回位置'
        r.returnPrompt = '请找回位置'
      }
    const h = plan(m)
    assert.equal(h.schedule.length, group === 'intro' ? 10 : 5)
    for (const s of h.schedule) {
      const t = F.task(h, s)
      assert.doesNotMatch(
        JSON.stringify(t),
        /PRIVATE|PERSON|rubric|target|reverse|index|material|automatic|score|grade|讲者|题名|人工参照|登记|新版本|旧版本/u,
      )
      assert.equal(t.trials.length, m.media.length * (m.rounds?.length || 1))
      assert.ok(F.unique(t.trials.map((t) => t.ticket)))
    }
  }
})
test('偏好随机分配，同一人两段先后平衡，四种题材与长讲均独立均衡', () => {
  for (const n of [5, 6, 9, 12]) {
    const m = config('preference')
    m.roster = Array.from({ length: n }, (_, i) => 'REG' + i)
    const h = plan(m)
    F.verifyHost(h)
    for (const s of h.schedule) assert.equal(s.trials.filter((t) => t.index < 4 && t.reverse).length, 2)
    for (const i of m.media.keys()) {
      const nFirst = h.schedule.filter((s) => s.trials.find((t) => t.index === i).reverse).length
      assert.ok(Math.abs(n - 2 * nFirst) <= 1)
    }
    h.schedule[0].trials[0].reverse = !h.schedule[0].trials[0].reverse
    assert.throws(() => F.verifyHost(h))
  }
})
test('未授权、重复登记、过少人数、机位资料缺失和双版本同文件拒收', () => {
  const m = config('preference')
  m.permissions.playback = false
  assert.throws(() => plan(m))
  m.permissions.playback = true
  m.roster[1] = m.roster[0]
  assert.throws(() => plan(m))
  const novice = config('intro')
  novice.roster.pop()
  assert.throws(() => plan(novice))
  const room = config('room')
  room.rounds[0].lux = null
  assert.throws(() => plan(room))
  room.rounds[0].lux = 90
  room.media[1].target = [0, 0.3, 0.4, 0.1]
  assert.throws(() => plan(room))
  const ready = config('preference')
  assert.throws(() => F.freeze(ready, Object.fromEntries(F.paths(ready).map((p) => [p, 'a'.repeat(64)]))))
})
test('误认历史数或旧截图不能判过，旧版满分必须显式保留增量冲突', () => {
  const old = { main: 10, evidence: 9, attribution: 0 }
  const next = { main: 12, evidence: 11, topic: 11, correction: 11, attribution: 0 }
  assert.equal(R.crossGate(old, next, 1)['12c'], '未达到')
  assert.equal(R.crossGate(old, next, 0)['12c'], '达到理想')
  const impossible = R.crossGate({ ...old, main: 12, evidence: 12 }, next, 0)
  assert.ok(impossible.conflict)
  assert.equal(impossible['12c'], '未达到')
  assert.equal(R.crossGate(old, { ...next, topic: 9 }, 0)['12b'], '未达到')
})
test('偏好分母包括平局，缺答单列，未满规模不判通过', () => {
  const stats = R.preferenceStats([{ choice: 'tie' }, { choice: 'skip' }, { choice: 'next' }], [], 1, false)
  assert.equal(stats.n, 2)
  assert.equal(stats.rate, 0.5)
  assert.equal(stats.ties, 1)
  assert.equal(stats.skipped, 1)
  assert.match(stats.status, /未测/u)
  assert.equal(R.preferenceStats([], [], 0, false).rate, null)
})
test('空答、超时伪正常、越序、未确认和跨轮均拒收', () => {
  const h = plan(config('change')),
    t = F.task(h, h.schedule[0])
  assert.throws(() => F.verifyAnswers(h, [F.packet(t, 'answer', { token: t.token, rows: [] })], false))
  for (const g of Object.keys(F.groups))
    assert.throws(() => F.validRecord(g, { ticket: 'x' }, { ticket: 'x' }))
  assert.throws(() => F.validRecord('change', { ticket: 'X' }, { ticket: 'Y' }))
  assert.throws(() =>
    F.validRecord('room', { ticket: 'X', observed: true, observedMs: 13000 }, { ticket: 'X' }),
  )
  assert.throws(() => R.marks({ group: 'change', study: 'A', items: [] }, { study: 'B', marks: [] }))
})
test('正式入口不带旧演练、模拟答案及可见试次码', () => {
  const source = readFileSync(new URL('../scripts/blind-study/app.js', import.meta.url), 'utf8')
  const official = formalEntry(source)
  assert.doesNotMatch(
    official,
    /book\.mp3|market\.mp3|开始合成演练|夜市散场|demoReview|合成演练已完成|试次 ' \+ t\.id/u,
  )
  assert.match(official, /task\.simulation === false/u)
  assert.match(official, /不适中止/u)
})
test('统一操作小包经产品导入、图注关联与建议授权，保持待确认', async () => {
  const original = new File([starterPack()], '统一操作包.zip', { type: 'application/zip' })
  const index = await indexMaterials([original])
  try {
    assert.equal(index.sections.length, 1)
    assert.deepEqual(index.warnings, [])
    const { doc, warnings } = await appendMaterials(
      { outline: '', cards: [] },
      index.sections,
      async (f) => 'data:' + f.type + ';base64,' + Buffer.from(await f.arrayBuffer()).toString('base64'),
    )
    assert.deepEqual(warnings, [])
    assert.equal(doc.cards.length, 1)
    assert.equal(doc.cards[0].visibility, 'private')
    assert.equal(doc.cards[0].sectionId, doc.sections[0].id)
    assert.equal(recommendedCards(doc).size, 1)
  } finally {
    index.dispose?.()
  }
})
