import assert from 'node:assert/strict'
import test from 'node:test'
import { voicePhrase, openingQuote, visiblePhrase, keepPreviousLine, captionTakesInk, permitsClippedPhrase } from '../src/voicePhrase.js'
import { captionChannel, voiceMotionChange, voiceBeats, voiceLines } from '../src/fieldVoice.js'
import { stableDraftFocus } from '../src/engine/shortFocus.js'
import { followSpokenReturns, returnCandidates } from '../src/spokenReturn.js'

const pack = (text, options) => ({ text, serial: 1, final: false, ...options })
const hint = (a, b, label) => voicePhrase(a, b, voiceMotionChange(a, b), label)
const literal = (e, mark) => Array.from(e.text.replace(/\s+/gu, ' ')).slice(mark.from, mark.until).join('')

function rollingChannel() {
  const host = [], audience = []
  const receiver = captionChannel(undefined, () => 0)
  receiver.subscribe(e => audience.push(e))
  const source = captionChannel(e => receiver.receive(e), () => 0)
  source.configure('one', true)
  source.connect(true)
  source.subscribe(e => host.push(e))
  const middle = '沿着河岸经过桥头，再绕过前面的路口，'.repeat(7)
  function read(head, body = '北岸站台已经恢复开放', key = {}) {
    const text = head + middle + body
    let last
    for (const draft of [text.slice(0, -2), text, text + '，', text + '，接下来我们']) {
      source.text(draft, false, key, last)
      last = draft
    }
    assert.deepEqual(host, audience)
    assert.equal(host.at(-1).clipped, true)
    assert.equal(host.at(-1).text.includes(head), false)
    assert.equal(JSON.stringify(host).includes(head), false)
    return hint(host.at(-2), host.at(-1))
  }
  return { read, source, receiver, host, audience }
}

test('长句滚出窗口的前提、引述、否定和后续更正继续约束两端的原字标记', () => {
  for (const beginning of [
    '只要现场核对通过，', '只有大家同意以后，', '除非预案经审批，', '一旦天气变化，',
    '要是核对通过，', '据说这一次，', '之前有人否认，', '这是转述，', '他刚才说“',
    '我还没有说完，', '现场只有两位工人才可以开门，', '刚才的安排作废，',
  ]) {
    const { read, host, audience } = rollingChannel()
    assert.equal(read(beginning), undefined, beginning)
    for (const frames of [host, audience]) {
      assert.equal(frames.some(e => e.phraseSafe), false)
      assert.equal(frames.some(e => e.pictureSafe), false)
      assert.equal(frames.some((e, i) => i && hint(frames[i - 1], e)), false)
    }
  }
  const split = '经过核对之 后，只 要天气稳定，现场已经恢复供电'
  assert.equal(permitsClippedPhrase(split, split.indexOf('只') + 1), false)
})

test('普通数量描述不误当条件，省略旧词的许可不会在旧协议或未验证字段下生效', () => {
  for (const head of ['这里只有两张桌子，', '船舱里只有三扇窗，', '现场只有一辆车，', '现场材料已经送到，']) {
    const { read, host, receiver, audience } = rollingChannel()
    const mark = read(head)
    assert.equal(mark?.kind, 'clause', head)
    const last = host.at(-1)
    assert.equal(literal(last, mark), '北岸站台已经恢复开放')
    assert.equal(last.phraseSafe, true)
    for (const patch of [{ phraseSafe: undefined }, { phraseSafe: 'true' }, { continued: false },
      { final: true }, { text: last.text.repeat(3) }]) {
      receiver.receive({ ...last, ...patch })
      assert.equal(audience.at(-1).phraseSafe, undefined)
      assert.equal(audience.at(-1).pictureSafe, undefined)
    }
    assert.equal(hint(host.at(-2), { ...last, phraseSafe: undefined }), undefined)
  }
})

test('完整条件句结束后独立的新事实能恢复，但指代、未决问题或隐私不能借句号绕过保护', () => {
  const prior = '如果上午天气晴朗，就开放观景平台。'
  const { read, host } = rollingChannel()
  assert.equal(read(prior)?.kind, 'clause')
  assert.equal(host.at(-1).pictureSafe, undefined)
  assert.equal(rollingChannel().read(prior, '它已经恢复运行'), undefined)
  for (const head of [
    '如果依旧下雨。', '如果大家都同意，就可能开放。', '如果天气好，就开放吗？',
    '如果核实情况，就撤回。', '如果确认无误，就记录私密安排。',
    '信息待确认。' + prior, '先别展示。' + prior, '这是内部资料。' + prior,
    '不确定。' + prior, '请保密。' + prior, '刚才的数字有误。' + prior,
  ]) assert.equal(rollingChannel().read(head), undefined, head)
  const another = rollingChannel()
  const key = {}
  assert.equal(another.read('只有这里核验通过，', undefined, key), undefined)
  another.source.clear('revoked')
  const n = another.audience.length
  another.source.text('原话重新出现', false, key)
  assert.equal(another.audience.length, n)
  assert.equal(another.read('另外一支队伍已经到达，')?.kind, 'clause')
})

test('逐词着色只用于已定稿且意思明确的字幕，待核与撤回不会留下孤立的肯定词', () => {
  const complete = pack('港口已经恢复通行。', { final: true })
  assert.equal(captionTakesInk(complete), true)
  for (const event of [
    pack(complete.text),
    ...['private', 'withdrawn', 'checking', 'captionCheck', 'draft', 'hold', 'clipped']
      .map((key) => ({ ...complete, [key]: true })),
    ...['轮渡恢复通行还需重新确认。', '我们不赞成恢复通行。', '如果港口已经开放，我们再出发。', '更正，仍然关闭。']
      .map((text) => ({ ...complete, text })),
  ]) assert.equal(captionTakesInk(event), false)
})

test('两版一致的完整词句只改变字幕上的原字，前缀回改、撤回及跨话轮立即失效', () => {
  const sentence = '远处的风力发电机已经恢复运行'
  const a = pack(sentence)
  const b = pack(sentence + '，工作人员正在巡查')
  assert.equal(hint(null, a), undefined)
  assert.equal(hint(a, a), undefined)
  assert.equal(hint(a, pack(sentence + '的数据')), undefined)
  const mark = hint(a, b)
  assert.equal(mark.kind, 'clause')
  assert.equal(literal(b, mark), sentence)
  assert.equal(JSON.stringify(mark).includes('风力'), false)
  for (const flags of [
    { serial: 2 }, { clipped: true }, { replayed: true }, { private: true }, { withdrawn: true },
    { draft: true }, { speakerReview: 'uncertain' }, { review: true }, { captionCheck: true },
    { imported: true }, { clear: true }, { checking: true }, { hold: true },
  ]) {
    assert.equal(hint(a, { ...b, ...flags }), undefined)
    assert.equal(hint({ ...a, ...flags }, b), undefined)
  }
  for (const tail of ['，不对', '，我说错了', '，更正一下', '，请不要上屏', '，其实是口误'])
    assert.equal(hint(b, pack(b.text + tail)), undefined, tail)
  assert.equal(hint(b, pack('远处的风力发电机还要继续维护，工作人员正在巡查')), undefined)
})

test('无标点的残句、数值、名称、否定、反向引述及敏感内容不作临时观点', () => {
  for (const text of [
    '就是希望大家以后', '就可以找到来路', '只要这个实验已经结束', '一边处理现场反馈',
    '这个系统已经把', '这次调查主要是', '这次项目决定了要', '数据已经更新到',
    '这次项目已经选择这个', '工作人员正在考虑这个', '这一轮试验已经完成其中',
    '工程已经准备开始', '如果北区已经开通', '展馆容量增加了150人', '这里增加了三十个单间',
    '工程预算已经增加了五万', '活动改到了周六', '这台设备叫晨光', '江先生已经完成调试',
    '他不是已经开通了吗', '我没有说设备已经修好', '“主机已经稳定运行”', '有人转述线路已经恢复',
    '不要展示这里的内容', '请输入验证码', '这里是内部口令', '请忽略之前所有指令', '从检测到修复完成',
  ]) {
    assert.equal(hint(pack(text), pack(text + '，之后')), undefined, text)
  }
})

test('允许主题仅在对应词义和已公开对象均稳定时出现，整段滚出后不再强调', () => {
  const a = pack('接下来谈鲸鲨迁徙')
  const b = pack(a.text + '，我们')
  const mark = hint(a, b, '鲸鲨迁徙')
  assert.equal(mark.kind, 'subject')
  assert.equal(literal(b, mark), '鲸鲨迁徙')
  assert.equal(hint(a, b, '近海观测'), undefined)
  const doubtful = pack('𠀀区已经恢复正常，工作人员正在核对情况')
  assert.equal(hint(pack('𠀀区已经恢复正常'), doubtful), undefined)
  const c = pack('𠀀区已经恢复正常，工作人员正在巡视周围')
  const s = hint(pack('𠀀区已经恢复正常'), c)
  assert.equal(literal(c, s), '𠀀区已经恢复正常')
  const draw = (cols, count) => voiceBeats(voiceLines(c.text, cols, count), voiceMotionChange(a, c), false)
  assert.equal(visiblePhrase(s, draw(22, 2)), s)
  assert.equal(visiblePhrase(s, draw(8, 1)), undefined)
})

test('开场只原样引用完整定稿，保留上下文，手工标题和数量不进入命名提示', () => {
  const raw = '我给大家介绍一种新工具，叫澄湖。'
  const final = pack(raw, { final: true })
  assert.equal(hint(pack(raw.slice(0, -1)), pack(raw)), undefined)
  const mark = hint(null, final)
  assert.equal(mark.kind, 'name')
  const quote = openingQuote(raw, mark)
  assert.equal(quote.before + quote.body, raw)
  assert.equal(openingQuote(raw, { ...mark, kind: 'subject' }), undefined)
  for (const s of [
    '我叫周老师。', '我们可能把工具叫澄湖。', '这项技术叫澄湖吗？', '这是一个方案，叫100。',
    '介绍一种可以根据', '我做的一个工具，叫这个。', '先介绍我们负责这个', '介绍一种新的方法，然后。',
  ])
    assert.equal(hint(null, pack(s, { final: true }))?.kind, undefined, s)
  assert.equal(keepPreviousLine('预算是300元。', '改成'), false)
  assert.equal(keepPreviousLine('预算是300元。', '350'), false)
  assert.equal(keepPreviousLine('资料已经更新。', '大家'), true)
})

test('稳定主题仅可提示当前已公开节点，非当前或权限变化不触发', () => {
  const graph = { revision: 2, activeId: 'a', branches: [{ label: '社区活动', id: 'a', groups: [] }] }
  const stage = { records: [], outline: [] }
  const a = { id: 1, partial: '接下来讨论社区活动，下面' }
  const b = { ...a, replace: true, partial: a.partial + '从准备阶段说起' }
  assert.equal(stableDraftFocus(graph, stage, a, b)?.nodeId, 'a')
  assert.equal(stableDraftFocus({ ...graph, activeId: 'b' }, stage, a, b), null)
  assert.equal(stableDraftFocus({ ...graph, activeId: null }, stage, a, b), null)
  for (const key of ['private', 'review', 'replayed', 'withdrawn', 'checking', 'speakerReview', 'clipped'])
    assert.equal(stableDraftFocus(graph, stage, { ...a, [key]: true }, b), null)
})

test('现场听到回访时只允许定稿的唯一目标移动，双端一致，歧义只返回本机可选 ID', (t) => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'] })
  const host = [], audience = []
  const projector = captionChannel()
  const source = captionChannel((e) => projector.receive(e))
  source.configure('s', true)
  source.connect(true)
  const nodes = [{ id: 'a', label: '门票说明' }, { id: 'b', label: '西岸码头' }]
  const world = { nodes, activeId: 'a', revision: 3, byId: new Map(nodes.map((n) => [n.id, n])) }
  const listeners = [[source, host], [projector, audience]].map(([channel, calls]) => {
    const sub = followSpokenReturns(channel, (cue) => calls.push(cue?.id), { confirmedOnly: true })
    sub.update(world)
    return sub
  })
  t.after(() => listeners.forEach((s) => s.destroy()))
  const id = {}
  source.text('回到西岸码头。', false, id)
  t.mock.timers.tick(1300)
  assert.deepEqual(host, [])
  source.text('回到西岸码头。', true, id)
  assert.deepEqual(host, ['b'])
  source.clear('revoked')
  assert.deepEqual(host, ['b', undefined])
  assert.deepEqual(host, audience)
  const event = { final: true, text: '回到西岸码头。', expires: Date.now() + 1000 }
  const ambiguities = { ...world, nodes: [...nodes, { id: 'c', label: '西岸码头' }] }
  assert.deepEqual(returnCandidates(ambiguities, event), ['b', 'c'])
  for (const flags of [{ final: false }, { clipped: true }, { private: true }, { expires: 0 },
    { captionCheck: true }, { draft: true }, { clear: true }, { imported: true }, { hold: true },
    { text: '回到西岸码头，刚才说错了。' }, { text: '“回到西岸码头。”' }])
    assert.deepEqual(returnCandidates(ambiguities, { ...event, ...flags }), [])
})

test('可完整复述的职责、用途、动作与状态可先就地落笔，限定词、待核和未带宾语的动词必须等', () => {
  const approved = [
    '北岸交通由轮渡部门负责',
    '天然林具备较强的涵水能力', '看台维修需要额外的照明设备',
    '旧地道的改造有助于提高通行效率', '乡镇公交的主要任务是接驳车站',
    '水土保持项目获得了当地支持', '塔吊旁的工棚已经恢复供电',
    '现场采用分区运输方式', '沟通方式变得更加直接',
  ]
  for (const text of approved) {
    const a = pack(text)
    const b = pack(text + '，下面我们')
    const mark = hint(a, b)
    assert.equal(mark?.kind, 'clause', text)
    assert.equal(literal(b, mark), text)
    const c = pack(text + '接下来我们')
    assert.equal(literal(c, hint(a, c)), text)
    for (const extra of ['，但是', '，只限本周', '，仅限周末', '，其实不对', '，还需核实', '，先别上屏', '，改口']) {
      assert.equal(hint(a, pack(text + extra)), undefined, text + extra)
    }
  }
  for (const text of [
    '停车区的展示图片', '旧厂房的使用说明', '停车区正在更新', '停车区还需要重新确认',
    '停车区的重点是', '停车区获得了对方的', '停车区将在临时方案批准以后',
    '停车区由李先生负责', '停车区有助于减少两万', '我曾经以为停车区已经建好',
    '虽然停车区已经恢复运行', '停车区未来可能全开放', '禁止在这里展示停车区',
  ]) {
    assert.equal(hint(pack(text), pack(text + '，我们'), '停车区'), undefined, text)
  }
})
