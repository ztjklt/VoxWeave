import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage, screenSources } from '../src/engine/project.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { resolveSpokenChoice } from '../src/engine/spokenEdits.js'
import { snapshotFor } from '../src/engine/storage.js'
import { publicSession, legacyProjection, modelSource } from '../src/legacyPublication.js'
import { contextPayload } from '../src/asrSession.js'
import { stageView } from '../src/editorial.js'
import { drafts } from '../src/listen.js'
import { publicReport } from '../src/publicReport.js'
import { canvasData } from '../src/sessions.js'

// Drive the real append, journal, projection and publication paths. An
// on-device transcript, a title and the model context have different rights.
function recording(speech = 'aliyun', writer = 'excerpt') {
  const live = { id: 'renovation', title: '施工', theme: 'ink', speech, writer, records: [], outline: [], sources: {} }
  const journal = createShadow(live.id)
  const sent = []
  const captions = drafts({ clear() {}, text: text => sent.push(text) }, () => live)
  const projected = s => projectStage(stageView(s), journal)
  const visible = s => projected(s).graph.branches.flatMap(b =>
    b.groups.flatMap(g => g.items.map(item => item.text)))
  function say(text, flags) {
    const at = live.records.length
    const record = { speaker: speech === 'whisper' ? '' : '甲', text, recorded: true, ...flags }
    const records = [...live.records, record]
    sent.length = 0
    captions({ id: String(at), final: text, speaker: record.speaker })
    journal.sync(records)
    const patch = recordedExcerpt(writer === 'excerpt' ? live : { ...live, records }, record, at, journal.rows)
    live.records = records
    for (const k of ['outline', 'sources', 'spokenEdits', 'active']) if (k in patch) live[k] = patch[k]
    return patch
  }
  function withheld(value) {
    const at = live.records.length - 1
    assert.equal(sent.join('').includes(value), false)
    assert.equal(visible(live).some(t => t.includes(value)), false)
    const reopened = canvasData(structuredClone({
      ...live, engineV2: snapshotFor(live, journal, [], [], projected(live)),
    }))
    for (const source of [live, structuredClone(live), reopened]) {
      assert.equal(modelSource(source).available(at), false)
      assert.equal(legacyProjection(source).available(at), false)
      for (const output of [publicReport(source), modelSource(source), contextPayload(source)])
        assert.equal(JSON.stringify(output).includes(value), false, live.records[at].text)
    }
  }
  return { live, journal, sent, say, visible, withheld }
}

test('未建词表的属性只提供可核对的本机选择，选中后上屏，原指令和补全的数值都不发给模型', () => {
  for (const speech of ['whisper', 'whisper-speakers', 'aliyun']) for (const writer of ['excerpt', 'deepseek']) {
    for (const [name, unit] of [['灭火器', '台'], ['航标灯', '盏'], ['电导值', 'mS']]) {
      const { live, journal, say, visible, withheld } = recording(speech, writer)
      say('南岸' + name + '有23' + unit + '。')
      say('北岸' + name + '共有51' + unit + '。')
      say('请更正一下。')
      const result = say(name + '36' + unit + '。')
      assert.equal(result.choices?.length, 2)
      withheld('36' + unit)
      const change = resolveSpokenChoice(live, 3, journal.rows, result.choices[1].token)
      assert.ok(change?.spokenEdits.at(-1).manual)
      const chosen = { ...live, ...change }
      assert.ok(visible(chosen).includes('北岸' + name + '共有36' + unit))
      assert.ok(!visible(chosen).includes('北岸' + name + '共有51' + unit))
      for (const source of [chosen, structuredClone(chosen)]) {
        assert.equal(modelSource(source).available(3), false)
        for (const out of [modelSource(source), contextPayload(source), publicReport(source)])
          assert.equal(JSON.stringify(out).includes('36' + unit), false)
      }
      assert.equal(live.records[1].text, '北岸' + name + '共有51' + unit + '。')
    }
  }
})

test('换成、明确旧量和同一句的提示都只列出单位、时段、原量吻合的候选', () => {
  for (const [command, count] of [
    ['更正一下，指示灯29盏。', 2], ['指示灯换成29盏。', 2],
    ['指示灯由19盏改到29盏。', 1], ['把指示灯调整至29盏。', 2],
  ]) {
    const { say, withheld } = recording()
    say('前厅指示灯有19盏。')
    say('后台指示灯有28盏。')
    const result = say(command)
    assert.equal(result.choices?.length, count, command)
    withheld('29盏')
  }
})

test('没有可靠选项时只给讲者一条待核原因，否定、转述、撤销和错误单位均不放行', () => {
  for (const lines of [
    ['喷头改为29米。'], ['喷头从15个改为29个。'], ['上季度喷头改为29个。'],
    ['未登记物件改为29个。'], ['请勿把喷头改成29个。'], ['如果喷头换成29个。'],
    ['喷头改成29个吗？'], ['喷头改为29个，我看不行。'], ['喷头改为29个，算了。'], ['喷头改为29个。撤回。'],
    ['喷头改为29个，这是别人说的。'], ['有人提到。', '喷头改为29个。'],
    ['我没有要更正。', '喷头改为29个。'], ['更正一下。', '喷头29个，先别动。'],
  ]) {
    const { say, withheld } = recording()
    say('塔顶喷头有18个。')
    say('侧门喷头有25个。')
    const result = lines.map(line => say(line)).at(-1)
    assert.ok(result.reviewOnly && result.reason && !result.choices && !result.spokenEdits, lines.join(''))
    withheld('29')
  }
})

test('已经被撤回的候选不能触发旧点击，重算后须明确选择余下项目', () => {
  const { live, journal, say, visible, withheld } = recording()
  say('东站检票机共18台。')
  say('北站检票机共26台。')
  const first = say('检票机改成32台。')
  assert.equal(first.choices.length, 2)
  live.records[1] = { ...live.records[1], withdrawn: true }
  journal.sync(live.records)
  assert.equal(resolveSpokenChoice(live, 2, journal.rows, first.choices[0].token), undefined)
  withheld('32台')
  const fresh = recording()
  fresh.say('东站检票机共18台。')
  fresh.say('北站检票机共26台。')
  fresh.say('上一句我收回。')
  const second = fresh.say('检票机改成32台。')
  assert.equal(second.choices.length, 1)
  fresh.withheld('32台')
  const change = resolveSpokenChoice(fresh.live, 3, fresh.journal.rows, second.choices[0].token)
  const shown = fresh.visible({ ...fresh.live, ...change })
  assert.ok(shown.includes('东站检票机共32台'))
  assert.ok(!shown.some(t => t.includes('北站检票机')))
  assert.ok(!visible(live).some(t => t.includes('32台')))
})

test('完整主体和唯一出处清楚时仍可在提纲落地前公开，不能凭旧日志放行改写过的命令', () => {
  const { live, journal, say } = recording()
  say('云台库存38件。')
  say('云台售出23件。', { private: true })
  const command = '云台库存从38件改为51件。'
  const next = { ...live, records: [...live.records, { text: command, speaker: '甲', recorded: true }] }
  assert.ok(modelSource(next).available(2))
  const change = say(command)
  assert.equal(change.spokenEdits?.at(-1).after, '云台库存51件')
  const copy = structuredClone(live)
  copy.records[2].text = '未确认物品改为51件。'
  copy.spokenEdits[0].quote = '未确认物品改为51件'
  assert.equal(modelSource(copy).available(2), false)
  live.records[2] = { ...live.records[2], text: '未确认物品改为72件。' }
  journal.sync(live.records)
  assert.ok(screenSources(live, journal.rows).blocked.has(2))
  assert.equal(modelSource(live).available(2), false)
})

test('变更日期、语言、版式和下一句的无关人数可以照常展示和使用', () => {
  for (const lines of [
    ['讲座改到星期二，明天安排18人接待。'], ['公告改为中英双语，请交给23位代表。'],
    ['问答改成一对一。'], ['图示换成一张图。'], ['把第三段改成大标题。'],
    ['更正一下，改为分组练习。', '今天报名有31人。'],
    ['按要求修改一下安排，上午发放23份材料。'],
  ]) {
    const { live, say, sent } = recording()
    say('库房用品一共23件。')
    const result = lines.map(line => say(line)).at(-1)
    assert.ok(!result.reason && !result.spokenEdits, lines.join(''))
    assert.ok(modelSource(live).available(live.records.length - 1))
    assert.ok(sent.includes(lines.at(-1)))
  }
})

test('同讲者要求上一句保密时，已公开的紧邻原话从后续画面和所有模型上下文退出', () => {
  for (const text of ['刚才那句不要公开。', '这条数据先别给大家看。', '请不要展示刚才那句话。']) {
    for (const flags of [{}, { private: true }]) {
      const { live, journal, say, sent, visible } = recording()
      const note = '存水池压力已达标'
      say(note + '。')
      assert.ok(visible(live).includes(note))
      say(text, flags)
      assert.deepEqual(sent, [])
      assert.ok(!visible(live).includes(note))
      for (const source of [publicSession(live), publicSession(live, journal.rows), modelSource(live)]) {
        assert.ok(!source.available(0) && !source.available(1))
      }
      for (const out of [publicReport(live), contextPayload(live), modelSource(live)])
        assert.equal(JSON.stringify(out).includes(note), false)
    }
  }
  for (const [text, flags] of [
    ['他举例说刚才那句不要公开。'], ['刚才那句不要公开吗？'], ['明天的数据不要公开。'],
    ['刚才那句不要公开。', { speaker: '乙' }], ['刚才那句不要公开。', { draft: true }],
  ]) {
    const { live, say } = recording()
    say('西边工区的设备已运达。')
    say(text, flags)
    assert.ok(publicSession(live).available(0), text)
  }
})

test('单句禁记也覆盖英文大小写和被转写插入的空格，不会连带撤回前一句', () => {
  for (const text of [
    '请 勿 记 录 临时编号。', '不 要 记 录 临时编号。', '别 记 录 临时编号。',
    'Off the record, 临时编号。', 'DO NOT RECORD 临时编号。', 'Don’t record 临时编号。',
  ]) {
    const { live, say, sent, visible } = recording()
    say('北门已经开通。')
    say(text)
    assert.deepEqual(sent, [])
    assert.ok(!visible(live).some(t => t.includes('临时编号')))
    assert.ok(publicSession(live).available(0))
    assert.ok(!modelSource(live).available(1))
    for (const out of [publicReport(live), contextPayload(live), modelSource(live)])
      assert.equal(JSON.stringify(out).includes('临时编号'), false)
  }
})

test('中文数量和陌生量词只做原单位的本机候选，分成两句也不会从字幕漏出', () => {
  const { live, journal, say, withheld, visible } = recording()
  say('前厅壁灯共有十二盏。')
  say('长廊壁灯有二十盏。')
  say('我来更正一下。')
  const result = say('壁灯二十七盏。')
  assert.equal(result.choices?.length, 2)
  withheld('二十七盏')
  const action = resolveSpokenChoice(live, 3, journal.rows, result.choices[1].token)
  const chosen = { ...live, ...action }
  assert.ok(visible(chosen).includes('长廊壁灯有27盏'))
  assert.ok(!modelSource(chosen).available(3))
})

test('负面语境不能把提示后一小句里的数值当成新事实，同一条后半句也可以明确叫停', () => {
  for (const text of [
    '请更正一下，库存42件，先别动。', '“更正一下，库存42件。”只是个例子。',
    '假如我说更正一下，库存42件。', '我来更正一下，库存42件吗？',
    '库存改为42件。先不要调整。', '库存改为42件。不对，我说反了。',
    '库存改为42件。等一下，还没确定。', '库存改为42件。那只是个假设。',
  ]) {
    const { say, withheld } = recording()
    say('前厅库存14件。')
    const result = say(text)
    assert.ok(result.reviewOnly && !result.spokenEdits && !result.choices, text)
    withheld('42件')
  }
})

test('讲者下一句明示取消时，直改和手选都从后续公开历史消失，未处理的旧选项也失效', () => {
  for (const mode of ['direct', 'pending', 'picked']) {
    const { live, journal, say, visible } = recording()
    say('南岸库存有16件。')
    say('北部库存有23件。')
    const result = say(mode === 'direct' ? '南岸库存改为42件。' : '库存改为42件。')
    const pick = () => resolveSpokenChoice(live, 2, journal.rows, result.choices[0].token)
    if (mode === 'picked') Object.assign(live, pick())
    if (mode !== 'pending') assert.ok(visible(live).some(text => text.includes('42件')))
    say('取消这次修改。')
    const view = screenSources(live, journal.rows)
    assert.ok(view.withdrawn.has(2))
    if (mode !== 'direct') assert.equal(pick(), undefined)
    for (const output of [visible(live), view.fallback, legacyProjection(live, journal.rows).fallback,
      modelSource(live), publicReport(live), contextPayload(live)]) {
      assert.ok(!JSON.stringify(output).includes('42件'))
    }
    assert.ok(live.records[2].text.includes('42件'))
  }
})
