import test from 'node:test'
import assert from 'node:assert/strict'
import { directSpeech } from '../src/motion/director.js'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { performanceText } from '../src/motion/performanceStill.js'
import { paintPerformance } from '../src/motion/painting.js'
import { projectedSubject, subjectView } from '../src/motion/partScore.js'
import { createShadow } from '../src/engine/adapters.js'
import { stageView } from '../src/editorial.js'
import { projectStage } from '../src/engine/project.js'

const header = '这张收据合计86.50元。'
const first = '查到两笔交易，第一笔23.40元。'
const second = '第二笔63.10元。'
const receipts = graph => graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
  .map(n => n.performance).filter(s => s?.kind === 'receipt')
function speak(lines, flags = {}) {
  const stream = streamProjector('whisper-speakers')
  const frames = lines.map((final, i) => {
    const at = i * 2
    const { graph } = stream.advance({ id: 'r' + i, final, speaker: 4, at, to: at + 1.5,
      time: at * 1000 + 1650, ...flags[i] })
    return { graph, bills: receipts(graph), session: stream.session() }
  })
  return { frames, bills: frames.at(-1).bills, session: stream.session() }
}

function draw(shot, frame = {}) {
  const words = [], alpha = []
  const ctx = new Proxy({
    globalAlpha: 1, save() { alpha.push(this.globalAlpha) }, restore() { this.globalAlpha = alpha.pop() },
    measureText(t) { return { width: String(t).length * 22, actualBoundingBoxAscent: 40 } },
    createRadialGradient() { return { addColorStop() {} } },
    createLinearGradient() { return { addColorStop() {} } },
    fillText(s) { if (this.globalAlpha > 0) words.push(s) },
  }, { get: (target, key) => target[key] ?? (() => {}) })
  paintPerformance(ctx, shot, { age: 12, still: true, landscape: true, lightweight: true, ...frame })
  assert.equal(alpha.length, 0)
  return words.join('')
}

test('总额和首笔已说出，等候或临时稿不产生第二笔，下一笔落定才更新小计', () => {
  const { frames } = speak([header, first, second], { 2: { at: 18, to: 19, time: 19500 } })
  const [intro, partial, full] = frames.map(f => f.bills[0])
  assert.doesNotMatch(draw(intro), /小计/)
  const before = structuredClone(partial)
  for (const opts of [{}, { age: 16, still: false, preview: 'expand' }, { landscape: false }]) {
    const words = draw(partial, opts)
    assert.match(words, /口述总额/)
    assert.match(words, /明细未齐/)
    assert.match(words, /已列小计/)
    assert.equal(words.match(/23\.40/g)?.length, 1)
    assert.doesNotMatch(words, /63\.10/)
  }
  assert.deepEqual(partial, before)
  const text = performanceText(partial)
  assert.equal(text.main, '口述总额　86.50元')
  assert.match(text.rows[0].name, /已列小计/)
  assert.equal(text.rows[0].value, '23.40元')
  assert.equal(JSON.stringify(text).match(/23\.40元/g)?.length, 1)
  // At the start of a new row, the left total remains but the new sum waits.
  const arrival = draw(full, { still: false, age: 0, time: 1 })
  assert.doesNotMatch(arrival, /63\.10/)
  assert.equal(arrival.match(/86\.50/g)?.length, 1)
  assert.match(draw(full), /交易明细/)
  assert.match(performanceText(full).main, /已列小计.*86\.50元/)
  assert.equal(full.owner, partial.owner)
  assert.deepEqual(full.items.map(x => x.value), ['23.40', '63.10'])
})

test('已列小计跟随同一单据的有效行，跨页不漏算，未说笔数不暗示报完', () => {
  const { bills } = speak(['这张账单合计50元。','第一笔0.10元。','第二笔0.20元。','第三笔6元。','第四笔7元。',
    '另一张发票合计19元。','第一笔7元。'])
  assert.equal(bills.length, 2)
  for (const partIndex of [0, 3]) {
    const s = projectedSubject(bills[0], subjectView(bills[0], { partIndex }))
    assert.match(performanceText(s).main, /已列小计.*13\.30元/)
    assert.match(draw(s), /13\.30/)
    assert.doesNotMatch(draw(s), /交易明细|已齐|明细未齐/)
  }
  assert.equal(performanceText(bills[1]).rows[0].value, '7元')
  assert.doesNotMatch(draw(bills[1]), /13\.30/)
})

const bill = '这张收据合计79元。'
const timed = '第一笔是27.00元，时间是上午九点。'
const gift = '一个27块的风铃。'
const named = '这一笔买的是一个27块的风铃。'

test('同一单上明示回指前一笔才可补名，原价精度和行号保留，下一笔按自己的原话入账', () => {
  for (const text of [named, '第一笔就是一个27块的风铃。']) {
    const { frames } = speak([bill, timed, text, '第二笔是一个52块的笔筒。'])
    const [, initial, labelled, next] = frames.map(f => f.bills[0])
    assert.equal(labelled.owner, initial.owner)
    assert.deepEqual(labelled.items, [{ value: '27.00', unit: '元', label: '风铃' }])
    assert.deepEqual(labelled.relabelled, [0])
    assert.deepEqual(labelled.changed, [])
    assert.equal(draw(labelled).match(/27\.00/g)?.length, 1)
    assert.deepEqual(next.items.map(x => [x.label, x.value]), [['风铃','27.00'],['笔筒','52']])
  }
})

test('仅有同价、另一物、否定、转述、不同人或不连续证据，不补名也不增加一笔', () => {
  for (const [opening, text, flags] of [
    [timed, '一个27元的2号工具。'], [timed, '一个27块的。'], [timed, '一张27元的3D电影票。'],
    [timed, gift], ['第一笔27元，交易时间是上午九点。', gift],
    [timed, '这一笔是一个27块的风铃吧。'], [timed, '这一笔是一个27块的风铃呢。'],
    [timed, '另一个27块的风铃。'], [timed, '这一笔不是一个27块的风铃。'],
    [timed, '她说这一笔买的是一个27块的风铃。'], [timed, '这一笔买的是一个24块的风铃。'],
    ...[{ speaker: 5 }, { speaker: null }, { speakerReview: 'uncertain' }, { at: 10, to: 11, time: 11200 },
      { draft: true }, { private: true }, { withdrawn: true }].map(p => [timed, named, { 2: p }]),
    [timed, named, { 0: { speaker: 1 } }],
  ]) {
    const { frames, session } = speak([bill, opening, text], flags)
    const before = frames[1].bills[0]
    assert.deepEqual(frames[2].bills[0]?.items, before.items, JSON.stringify([text, flags]))
    assert.equal(session.records[2].text, text)
  }
  for (const speaker of [null, 2]) {
    const switched = speak([bill, '第一笔是27元的风铃。'], { 1: { speaker } })
    assert.deepEqual(switched.bills[0].items, [])
  }
  const unassigned = speak([bill, timed, gift, '一个52块的笔筒。'])
  assert.deepEqual(unassigned.bills[0].items, [{ value: '27.00', unit: '元' }])
  const words = unassigned.frames.at(-1).graph.branches.flatMap(b => b.groups.flatMap(g => g.items.map(x => x.text)))
  assert.ok(words.some(s => s.includes('风铃')) && words.some(s => s.includes('笔筒')))
  const equal = speak([bill,'第一笔27元。','第二笔27元。',gift]).bills[0]
  assert.deepEqual(equal.items.map(x => [x.value,x.label]), [['27',undefined],['27',undefined]])
  const separate = speak([bill,'第一笔是27元的风铃。','第二笔是27元的笔筒。']).bills[0]
  assert.deepEqual(separate.items.map(x => x.label), ['风铃','笔筒'])
})

test('两张单据不互借名称，当前单据上明确的新行仍可列出，未指名的同价列表不重排', () => {
  const a = speak([bill, timed, '另一张发票合计12元。', '第一笔是5元的手套。','第二笔是7元的礼盒。'])
  assert.deepEqual(a.bills[1].items.map(x => x.label), ['手套','礼盒'])
  assert.equal(a.bills[0].items[0].label, undefined)
  const order = speak([bill,'第一笔27元。','第二笔52元。','一个52元的花瓶，一个27元的茶杯。'])
  assert.deepEqual(order.bills[0].items.map(x=>x.label), [undefined,undefined])
  const unknown = speak([bill, timed,'查到两笔交易。', named])
  assert.equal(unknown.bills[0].items[0].label, undefined)
})

test('口述更正和删除按当前公开版本重算，不能用临时稿、旧金额或错误差额填空', () => {
  const open = [bill, '查到两笔交易。', '第一笔27元。', '第二笔52元。']
  const { frames, session } = speak([...open,'第二笔更正为51元。'])
  const corrected = frames.at(-1).bills[0]
  assert.equal(corrected.action, 'revise')
  assert.deepEqual(corrected.items.map(n=>n.value), ['27','51'])
  assert.match(draw(corrected), /明细待核对/)
  assert.doesNotMatch(draw(corrected), /小计|78元|52元/)
  const reproject = (source, previous) => {
    const shadow = createShadow(source.id, () => 0)
    shadow.sync(source.records)
    return projectStage(stageView(source, true), shadow, {}, previous)
  }
  const prev = reproject(session)
  for (const key of ['withdrawn','private','draft']) {
    const records = session.records.map((r, i) => i === 3 ? { ...r, [key]: true } : r)
    const next = receipts(reproject({ ...session, records }, prev).graph)
    for (const shot of next) {
      assert.deepEqual(shot.items.map(n => n.value), ['27'], key)
      assert.doesNotMatch(draw(shot), /51元|52元/)
    }
  }
  const back = speak([...open,'第二笔金额读反了。']).bills[0]
  assert.deepEqual(back.items.map(x=>x.value), ['27'])
  assert.match(draw(back), /明细未齐/)
  const partial = speak(open, { 3:{draft:true} }).bills[0]
  assert.deepEqual(partial.items.map(x=>x.value), ['27'])
})

test('同一次定稿中的独立物价不接借第一笔序号，明示的第二笔即使同价仍然保留', () => {
  for (const suffix of ['一个27块的风铃。', '一个19块的笔筒。', '一个27元的2号工具。']) {
    const s = speak([bill, '第一笔27.00元，时间是上午九点，' + suffix]).bills[0]
    assert.deepEqual(s.items.map(x => [x.value, x.label]), [['27.00', undefined]])
    assert.doesNotMatch(draw(s), /54\.00|46\.00/)
  }
  const next = speak([bill,'第一笔27元，时间上午九点，第二笔是27元的笔筒。']).bills[0]
  assert.deepEqual(next.items.map(x => x.value), ['27','27'])
})

test('换人、撤销或屏蔽一条已补名的发言，旧商品名随证据退出', () => {
  const { session } = speak([bill, timed, named])
  const project = (s, previous) => {
    const shadow = createShadow(s.id, () => 0)
    shadow.sync(s.records)
    return projectStage(stageView(s, true), shadow, {}, previous)
  }
  const before = project(session)
  assert.equal(receipts(before.graph)[0].items[0].label, '风铃')
  for (const change of [{speaker:'另一个人'}, {speaker:''}, {private:true}, {withdrawn:true}, {draft:true}]) {
    const records = session.records.map((r,i) => i===2 ? {...r,...change} : r)
    const { graph } = project({ ...session, records }, before)
    assert.ok(!receipts(graph).some(s => s.items.some(x => x.label)), JSON.stringify(change))
  }
})

test('仅有交易金额时不升级为总额，已说明笔数时即使相等也不推断列齐', () => {
  const prior = speak(['这张账单上有一笔79元的交易。',timed]).bills[0]
  assert.match(draw(prior), /先前金额/)
  assert.doesNotMatch(draw(prior), /口述总额|小计/)
  const zero = speak(['这张收据合计0元。', '查到两笔交易，第一笔0元。']).bills[0]
  assert.match(draw(zero), /明细未齐/)
  assert.match(draw(zero), /已列小计/)
  assert.doesNotMatch(draw(zero), /交易明细/)
  for (const item of [{ value:'2',unit:'美元' }, { value:'0.001',unit:'元' }, { value:'0',unit:'元',owner:'other' }]) {
    const mixed = { ...zero, items:[...zero.items,item] }
    assert.doesNotMatch(draw(mixed), /已列小计/)
    assert.match(draw(mixed), /明细待核对/)
  }
})

test('合计词必须指向金额，不能从笔数或两张单据借来总额', () => {
  const corrected = directSpeech([bill, timed, '总计更正为72元。'].map((text, id) => ({ text, id }))).at(-1)
  assert.equal(corrected.main, '72')
  assert.equal(corrected.items[0].value, '27.00')
  const [s] = speak(['这张账单总计40元，第一笔10元。']).bills
  assert.equal(s.main, '40')
  assert.match(draw(s), /口述总额/)
  assert.match(draw(s), /已列小计/)
  for (const text of ['这张发票上有笔40元的支付，一共两笔。','两张收据合计40元。','这张发票和另一个账单合计40元。']) {
    const { bills } = speak([text,'第一笔10元。'])
    for(const item of bills) assert.doesNotMatch(draw(item), /口述总额|已列小计/, text)
  }
})
