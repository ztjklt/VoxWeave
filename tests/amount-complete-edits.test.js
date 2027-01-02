import test from 'node:test'
import assert from 'node:assert/strict'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { resolveSpokenChoice } from '../src/engine/spokenEdits.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'
import { modelSource } from '../src/legacyPublication.js'
import { publicReport } from '../src/publicReport.js'
import { snapshotFor } from '../src/engine/storage.js'
import { canvasData } from '../src/sessions.js'
import { streamProjector } from '../scripts/motion/live/projector.js'

function fixture(speech = 'whisper-speakers', writer = 'excerpt') {
  let live = { id: 'studio', title: '现场', theme: 'ink', speech, writer,
    outline: [], records: [], sources: {} }
  const journal = createShadow(live.id)
  let frame
  function read(current = live, book = journal) {
    const next = projectStage(stageView(current), book, {}, current === live ? frame : undefined)
    if (current === live) frame = next
    return next.graph.branches.flatMap(b => b.groups.flatMap(g => g.items.map(item => item.text)))
  }
  function say(text, extra = {}) {
    const row = { text, recorded: true, speaker: '甲', ...extra }
    const records = [...live.records, row]
    journal.sync(records)
    const next = recordedExcerpt(live, row, records.length - 1, journal.rows)
    live = { ...live, records, outline: next.outline, sources: next.sources,
      ...(next.spokenEdits && { spokenEdits: next.spokenEdits }) }
    return { ...next, shown: read() }
  }
  function reopen() {
    const data = canvasData(structuredClone({ ...live, engineV2: snapshotFor(live, journal, [], [], frame) }))
    const shadow = createShadow(data.id)
    shadow.sync(data.records)
    return read(data, shadow)
  }
  return { say, read, reopen, journal, state: () => live }
}

const measures = [
  ['温度', '-2.2℃', '-3.3℃', '+0.5℃'], ['温度', '−4.2°C', '+1.0°C', '−0.4°C'],
  ['温度', '21°F', '17°F', '18°F'], ['分值变动', '+3分', '-2分', '+5分'],
  ['包装费', '24块钱', '26块钱', '21块钱'], ['费用', '￥23.10', '￥22.60', '￥27.30'],
  ['收费', '$20', '$21', '$23'], ['标价', '€4.20', '€5.30', '€6.40'],
  ['尺寸', '二点五米', '二点六米', '三点二米'], ['容量', '零点八升', '零点五升', '零点九升'],
  ['重量', '零点零三千克', '零点零七千克', '零点零六千克'],
  ['时段', '12:00至13:10', '13:10至14:20', '14:20至15:30'],
  ['场次时间', '6点到9点', '9点到12点', '12点到15点'],
]
test('explicit corrections preserve the speaker’s whole measurement and leave the equal-valued peer alone', () => {
  for (const [noun, old, value] of measures) {
    for (const lead of [false, true]) {
      const t = fixture()
      const first = '东厅' + noun, peer = '西厅' + noun + '为' + old
      const prior = first + '为' + old + '。'
      t.say(prior)
      t.say(peer + '。')
      if (lead) t.say('现在更正一下。')
      const result = t.say(first + (lead ? '' : '更正为') + value + '。')
      const wanted = [first + '为' + value, peer]
      assert.deepEqual(result.shown, wanted, prior + ' → ' + value + ' ' + lead)
      assert.equal(result.spokenEdits[0].priorRef, 0)
      assert.equal(result.spokenEdits[0].at, lead ? 3 : 2)
      assert.equal(t.state().records[0].text, prior)
      assert.deepEqual(t.reopen(), wanted, prior)
    }
  }
})

test('a pair of independent edits matches the named subjects, even in reverse order', () => {
  for (const [name, old, x, y] of measures) {
    const t = fixture()
    t.say('北园' + name + '是' + old + '。')
    t.say('南园' + name + '是' + old + '。')
    const next = t.say('南园' + name + '改为' + x + '，北园' + name + '改为' + y + '。')
    assert.deepEqual(next.shown, ['北园' + name + '是' + y, '南园' + name + '是' + x], name)
    assert.deepEqual(next.spokenEdits.map(e => e.priorRef), [1, 0])
    assert.deepEqual(publicReport(t.state()).indices, [2])
  }
})

test('an exact time window can identify the period of a separate scalar', () => {
  for (const [a, b] of [['2至4月','5至8月'], ['08:15至11:30','11:30至15:45']]) {
    const t = fixture()
    t.say(a + '北门客流为68人。')
    t.say(b + '北门客流为68人。')
    assert.ok(!t.say('北门客流改为87人。').spokenEdits)
    const result = t.say(b + '北门客流改为89人。')
    assert.deepEqual(result.shown, [a + '北门客流为68人', b + '北门客流为89人'])
    assert.equal(result.spokenEdits[0].priorRef, 1)
  }
})

test('wrong dimensions, orphan endpoints, uncertain counters and cross-person edits stay uncommitted', () => {
  for (const [old, next] of [
    ['￥12.50', '$14.50'], ['€15', '15元'], ['20元', '￥26'], ['€16', '17'], ['€16', '1,600'],
    ['12°C', '17°F'], ['7℃', '5°C'], ['+5分', '4分钟'], ['12块钱', '19元'],
    ['18件','三点零件'], ['4米','三点一升'], ['零点二米','约零点四米'],
    ['07:20至09:40','8:30'], ['8点至11点','8点至'], ['12元','7点到9点'],
    ['13:00至18:00','15:00至25:30'], ['11次','2,300次'],
  ]) {
    const t = fixture()
    const original = '图文记录是' + old
    t.say(original + '。')
    const after = t.say('图文记录更正为' + next + '。')
    assert.ok(!after.spokenEdits, old + ' → ' + next)
    assert.ok(!after.choices, old + ' → ' + next)
    assert.deepEqual(after.shown, [original])
    assert.equal(modelSource(t.state()).available(1), false, next)
  }
  for (const extra of [{ speaker: '乙' }, { speakerReview: 'uncertain' }, { private: true }, { withdrawn: true }]) {
    const t = fixture()
    t.say('台灯价格为€6。')
    const after = t.say('台灯价格改成€8。', extra)
    assert.ok(!after.spokenEdits && !after.choices)
    assert.ok(!after.shown.some(s => s.includes('€8')))
  }
})

test('three confirmed measurements leave only the latest value on the same physical point', () => {
  for (const [name, old, mid, last] of measures) {
    const flow = streamProjector('whisper-speakers')
    let id
    for (const [i, value] of [old, mid, old, last].entries()) {
      const final = '东线' + name + (i ? '更正为' : '是') + value + '。'
      const { graph } = flow.advance({ speaker: 1, at: i * 2, to: i * 2 + 1.9, time: i * 2000 + 2000, final })
      const cards = graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
      assert.equal(cards.length, 1, final)
      id ??= cards[0].id
      assert.equal(cards[0].id, id)
      assert.equal(cards[0].text, '东线' + name + '是' + value)
    }
    assert.deepEqual(flow.session().spokenEdits.map(e => e.priorRef), [0,1,2])
  }
})

test('a complete clock does not make a neighbouring numeric fragment safe', () => {
  for (const [old, next] of [
    ['15元', '3,9:00至11:00'], ['15元', '3,9点到11点'],
    ['11:10到14:30', '08:20到11:15,25'], ['6点到9点', '10点到12点，20元'],
    ['零下3℃','+4℃'],
  ]) {
    const t = fixture()
    t.say('站点实测为' + old + '。')
    const r = t.say('站点实测改为' + next + '。')
    assert.ok(!r.spokenEdits && !r.choices, next)
    assert.ok(!modelSource(t.state()).available(1), next)
  }
})

test('signed or symbolic values require local, same-person verified speech', () => {
  for (const [source, speaker, writer, expected] of [
    ['whisper-speakers', '乙', 'excerpt', true], ['whisper', '', 'excerpt', true],
    ['whisper-speakers', '', 'excerpt', false], ['whisper-speakers', '  ', 'excerpt', false],
    ['aliyun', '乙', 'excerpt', false], ['whisper-speakers', '乙', 'local', false],
  ]) {
    const t = fixture(source, writer)
    t.say('晚餐收费为€13。', { speaker })
    const next = t.say('晚餐收费改为€17。', { speaker })
    assert.equal(!!next.spokenEdits, expected, source + ' / ' + speaker + ' / ' + writer)
    if (expected) assert.deepEqual(next.shown, ['晚餐收费为€17'])
    else assert.ok(!next.shown.some(v => v.includes('17')))
  }
})

test('an omitted aspect particle is a presenter choice, not an automatic change of subject', () => {
  for (const [title, peer, unit] of [
    ['北站运', '南站运', '箱'], ['West Bay借', 'East Bay借', '本'], ['修车花', '寄件花', '块钱'],
  ]) {
    const t = fixture()
    const old = title + '了19' + unit, keep = peer + '了19' + unit
    t.say(old + '。')
    t.say(keep + '。')
    const r = t.say(title + '改成26' + unit + '。')
    assert.ok(!r.spokenEdits)
    assert.deepEqual(r.shown, [old, keep])
    assert.equal(r.choices?.length, 1, title)
    assert.equal(r.choices[0].label, old + ' → 26' + unit)
    assert.ok(!modelSource(t.state()).available(2))
    const token = r.choices[0].token, state = t.state()
    const withdrawn = { ...state, records: state.records.map((r,i) => i ? r : { ...r, withdrawn: true }) }
    assert.ok(!resolveSpokenChoice(withdrawn, 2, t.journal.rows, token))
    assert.ok(!resolveSpokenChoice({ ...state, id: 'another' }, 2, t.journal.rows, token))
    const picked = resolveSpokenChoice(state, 2, t.journal.rows, token)
    assert.equal(picked?.spokenEdits[0].manual, true)
    const current = { ...state, ...picked }
    assert.deepEqual(t.read(current), [title + '了26' + unit, keep])
    assert.ok(!resolveSpokenChoice(current, 2, t.journal.rows, token))
    assert.ok(!modelSource(current).available(2))
  }
})

test('a partial subject, a different unit or an unverified original does not create a new choice', () => {
  for (const [name, next, extra] of [
    ['南路送', '25箱', { withdrawn: true }], ['南路送', '25箱', { speaker: '乙' }],
    ['南路送', '25箱', { imported: true }], ['南路送', '25箱', { speakerReview: 'unknown' }],
    ['南路', '25箱'], ['南路送', '25元'], ['南路送', '25'], ['南路送', '大概25箱'],
    ['今天南路送', '25箱'], ['南路送从18箱', '25箱'],
  ]) {
    const t = fixture()
    t.say('南路送了19箱。', extra)
    t.say('西路送了19箱。')
    const nextState = t.say(name + '改为' + next + '。')
    assert.ok(!nextState.spokenEdits && !nextState.choices, name + next)
  }
})
