// Independent made-up lines. No audio, browser, display, timers or recorded input.
import assert from 'node:assert/strict'
import test from 'node:test'
import { mapTextPanel, motionPoint, textQuotation } from '../src/motionScore.js'
import { layoutField } from '../src/fieldLayout.js'
import { stagePerformances } from '../src/motion/score.js'
import { captionChannel, voiceLines, voiceBeats, voiceMotionChange } from '../src/fieldVoice.js'
import { accentByVoice } from '../src/motion/cadence.js'
import { captionTakesInk, voicePhrase, visiblePhrase } from '../src/voicePhrase.js'

const groups = {
  polar: ['庭院有没有遮挡', '出口有 没 有台阶？', '旁门能不能通过', '我们会不会延期', '看台支不支持折叠', '这种材料耐用不耐用', '总共需要确认几次吗？'],
  open: ['谁来保管样本', '这边为什么没有护栏', '维修需要多少时间', '该怎么分配任务', '工位在哪一侧', '请问出口朝向。方案已经提交'],
  report: ['同事说尺寸没有变化', '有人表示不会停工', '转述前一组的判断', '“排水没有问题”只是示例', '原话是没有积水', '据说展架已经安装'],
  rhetorical: ['难道可以放弃复查', '岂能把草案当成结论', '谁会相信完全没有误差', '何尝没有别的办法', '怎么可能已经结束'],
  unsure: ['也许桥面还没有干', '开放时间尚待确认', '不确定入口是否开放', '估计样品没有破损', '即便窗帘没有拉开也很明亮', '目前无法核实状态', '这个结果还需重新确认'],
  retract: ['撤回刚才的判断', '场馆没有停用，我说错了', '作废前述结论', '我收回刚才那句评价', '结论不对，更正一下'],
}
const cases = Object.entries(groups).flatMap(([group, rows]) => rows.map((text, i) => [group + (i+1), text]))

function card(label, patch = {}) {
  const node = { kind: 'note', id: 'n', owner: 't', w: 570, panel: true, role: 'claim', label, ...patch }
  const copy = structuredClone(node)
  const out = motionPoint(node, { id: 't', label: '方案与结构' })
  assert.deepEqual(node, copy)
  assert(out)
  assert.equal(out.parts.join(''), label)
  assert.equal(out.text, label)
  return out
}

function display(text, { columns = 70, lines = 2, stress = 1, prior, final = false } = {}) {
  const event = { serial: 2, text, final }
  const before = prior === undefined ? null : { text: prior, serial: 2, final: false }
  const change = voiceMotionChange(before, event)
  const base = voiceLines(text, columns, lines, final ? undefined : change)
  const words = accentByVoice(base, change, final ? 0 : stress, !final)
  const cells = voiceBeats(words, change, final)
  const rows = cells.flat()
  assert(Object.hasOwn(base, 'accent') && Object.hasOwn(words, 'accent'))
  assert.equal(words.visible, base.visible)
  if (words.accent) assert(words.visible.flat().includes(words.accent))
  if (columns === 70) assert.equal(rows.map(g => g.glyph).join(''), text)
  const phrase = visiblePhrase(voicePhrase(before, event, change), cells)
  const emphasis = rows.filter(g => g.emphasis).map(g => g.glyph).join('')
  return {
    base: base.accent?.word, ink: words.accent?.word, emphasis, phrase: !!phrase,
    arrival: rows.some(g => ['word', 'revision', 'amount'].includes(g.motion)),
    underline: !!(!phrase && captionTakesInk(event) && emphasis),
    visible: rows.map(g => g.glyph).join(''),
  }
}

test('问句、引述、反问、存疑、撤回不得出现卡片概念划线或切掉原字', t => {
  const errors = []
  for (const [id, text] of cases) {
    const s = card(text)
    if (s.anchor !== -1 || s.turn !== -1 || s.featured || s.amounts.length || s.naming) errors.push(id)
  }
  t.diagnostic(JSON.stringify({ count: cases.length, card: errors }))
  assert.deepEqual(errors, [])
})

test('逐字着墨分开看初选、声强复选、到场动画和定稿划线，不把内部选词当成实窗结果', t => {
  const misses = { base: [], ink: [], emphasis: [], arrival: [], underline: [], phrase: [] }
  for (const [id, text] of cases) {
    const probes = [display(text, { stress: 0 }), display(text), display(text, { final: true })]
    for (const key in misses) if (probes.some(v => !!v[key])) misses[key].push(id)
  }
  t.diagnostic(JSON.stringify({ count: cases.length, ...misses }))
  for (const missed of Object.values(misses)) assert.deepEqual(missed, [])
})

test('完整语境只作否决。短摘录、分行和重音回填不能重新提亮问句里的词', t => {
  const misses = []
  for (const [i, head] of ['何尝不知道', '同事刚才说', '说不准', '有无依据，', '会不会出现', '撤回刚才的话，'].entries()) {
    const label = '方案已经通过'
    const detail = head + '这项北侧入口的改造' + label
    const s = card(label, { detail })
    const small = display(detail, { columns: 6, lines: 1 })
    assert(!small.visible.includes(head))
    if (s.anchor !== -1 || small.emphasis || small.arrival) misses.push(i+1)
  }
  t.diagnostic(JSON.stringify({ clipped: misses }))
  assert.deepEqual(misses, [])
})

test('角色和撤下状态独立生效，问号迟到或刚删改的短句不留下旧重音', () => {
  for (const flag of [{ role: 'question' }, { withdrawn: true }, { private: true }, { speakerReview: true },
    { provisional: true }, { draft: true }, { final: false }]) {
    const s = card('方案已经通过', flag)
    assert.equal(s.anchor, -1)
    assert.equal(s.turn, -1)
  }
  for (const [prior, text] of [['材料没有破损', '材料没有破损吗？'], ['门口没有行人', '门口有没有行人'],
      ['照明系统', '照明系统是不是可用'], ['开放区域', '开放区域，暂未确认']]) {
    const s = display(text, { prior })
    assert.equal(s.emphasis, '')
    assert.equal(s.arrival, false)
  }
})

test('一般陈述、真实否定与转折保留原有表达，重音不能落在否定对象上', () => {
  for (const label of ['采光方案已经通过', '接口结构更加清晰', '我看过这份报告', '新的材料更牢固']) {
    assert(card(label).anchor >= 0)
    assert(display(label).emphasis)
  }
  for (const [text, expected] of [
    ['出口没有台阶', '没有'], ['场地并未取消', '并未取消'], ['轮渡尚未开放', '尚未开放'],
    ['我们不能参加', '不能'], ['这不是旧版', '不是'], ['计划没有延期', '没有延期'],
  ]) {
    for (const stress of [0, 1]) assert.equal(display(text, { stress }).emphasis, expected)
  }
  // A complete phrase owns the wash. The single-word underline is then off.
  const complete = display('修改后场地已经恢复通行。', { final: true })
  assert.equal(complete.phrase, true)
  assert.equal(complete.underline, false)
  const short = display('结构清晰。', { final: true })
  assert.equal(short.phrase, false)
  assert.equal(short.underline, true)
  const turn = card('本来以为木架损坏，没想到只是底座移位')
  assert(turn.turn > 0 && turn.anchor >= turn.turn)
})

test('组合字符、全角标点、内部空格和常见近形词保持原有字形与次序', () => {
  for (const text of ['A12 接口有没有更新？', '门牌ＡＢＣ是否清晰', '👩🏽‍🔧检查过没有？', '港口的设备变更了吗？', 'e\u0301 材料究竟耐不耐用']) {
    card(text)
    assert.equal(display(text).emphasis, '')
  }
  for (const text of ['程序说明已经发布', '河水淹没了石阶', '大家讨论的是什么样式已经写在封面上']) {
    const s = card(text)
    assert.equal(s.parts.join(''), text)
  }
})

test('合成公开图经过简洁排版，合法引文保留，问词不被当成概念', () => {
  function compact(text, role = 'claim') {
    const item = { id: 'n', text, role }
    const graph = {
      engineVersion: 2, narrated: true, theme: 'ink', sceneMode: 'talk', activeId: 'n',
      branches: [{ id: 't', label: '片段 1', groups: [{ id: 'g', label: '', items: [item] }] }],
    }
    stagePerformances(graph, ['n'])
    const saved = structuredClone(graph)
    const world = layoutField(graph, { simpleMotion: true })
    const n = world.byId.get('n')
    const s = motionPoint(n, world.byId.get(n.inside) || world.byId.get(n.owner))
    assert.deepEqual(graph, saved)
    assert.equal(n.label, text)
    assert.equal(mapTextPanel(n).label, text)
    assert(s)
    assert.equal(s.parts.join(''), text)
    return { n, s }
  }
  const claim = compact('彼此各有侧重')
  assert(textQuotation(claim.n))
  assert(claim.s.anchor >= 0)
  const open = compact('谁来保管样本')
  assert(textQuotation(open.n))
  assert.equal(open.s.anchor, -1)
  assert.equal(compact('这扇门有没有把手', 'question').s.anchor, -1)
})

test('双重否定、否定转述与未定判断不能只挑其中一半', t => {
  const rows = ['并非没有理由', '不是没有机会', '不能不承认结果', '这件事不得不做', '我没说没有空位',
    '不能说没有改变', '未必没有新办法', '不能确定明天通行', '这份方案不一定能通过', '材料有\u200b没\u200b有破损']
  const misses = []
  for (const [i, text] of rows.entries()) {
    const shot = card(text)
    const words = display(text)
    if (shot.anchor !== -1 || words.emphasis || words.arrival || words.phrase || display(text, { final: true }).underline)
      misses.push(i + 1)
  }
  t.diagnostic(JSON.stringify({ nested: misses }))
  assert.deepEqual(misses, [])
})

test('同句否定已滚出视野时不移重音到宾语，独立后句仍可正常强调', t => {
  const misses = []
  for (const [i, text] of ['我们没有完成修缮方案', '我们尚未提供详细说明', '不能拆除屋里的支撑结构'].entries()) {
    const s = display(text, { columns: 6, lines: 1 })
    assert(!/没有|尚未|不能/u.test(s.visible))
    if (s.emphasis || s.arrival) misses.push(i + 1)
  }
  t.diagnostic(JSON.stringify({ missingDenial: misses }))
  assert(display('这类工具没有损坏。设计方案通过', { columns: 7, lines: 1 }).emphasis)
  assert.deepEqual(misses, [])
})

test('滚动窗口的同句问词不能被截掉后重获逐字或整句重音，独立肯定句仍可整句提示', t => {
  function windowed(head) {
    const local = [], frames = []
    const dest = captionChannel(undefined, () => 0)
    dest.subscribe(e => frames.push(e))
    const source = captionChannel(e => dest.receive(e), () => 0)
    source.configure('synthetic', true)
    source.connect(true)
    source.subscribe(e => local.push(e))
    const key = {}
    const body = head + '沿着侧面向前走，再绕过前面的路口，'.repeat(7) + '南侧入口已经恢复开放'
    let prior
    for (const text of [body.slice(0, -2), body, body + '，', body + '，接下来我们']) {
      source.text(text, false, key, prior)
      prior = text
    }
    assert.deepEqual(local, frames)
    assert(!JSON.stringify(frames).includes(head))
    const event = frames.at(-1), prev = frames.at(-2)
    assert(event.clipped && event.continued)
    const change = voiceMotionChange(prev, event)
    const words = accentByVoice(voiceLines(event.text, 24, 2), change, 0, false, event.clipped)
    const cells = voiceBeats(words, change, false)
    return { ink: !!words.accent, phrase: !!visiblePhrase(voicePhrase(prev, event, change), cells) }
  }
  const misses = { ink: [], phrase: [] }
  for (const [i, head] of ['谁来保管，', '有无必要，', '何尝能断定，', '还需重新确认，'].entries()) {
    const mark = windowed(head)
    for (const key in misses) if (mark[key]) misses[key].push(i + 1)
  }
  t.diagnostic(JSON.stringify({ rolling: misses }))
  assert(windowed('已经完成交接。').phrase)
  assert.deepEqual(misses, { ink: [], phrase: [] })
})

test('动词后的有与无开头的名词不构成正反问，句尾疑问和转问仍不挑单词', t => {
  const misses = { plain: [], question: [] }
  for (const [i, text] of ['大厅设有无障碍通道', '终端配有无线接口', '河水淹没了石阶', '程序说明已经发布'].entries())
    if (card(text).anchor < 0 || !display(text).emphasis) misses.plain.push(i + 1)
  for (const [i, text] of ['资料交接完了没有', '侧门检查过没有', '谁知道轮值日期', '我想问明天能入场吗', '有人问明天的安排',
    '交付大概已经完成了吧', '开幕好像已经推迟'].entries()) {
    const words = display(text)
    if (card(text).anchor >= 0 || words.emphasis || words.phrase || display(text, { final: true }).underline)
      misses.question.push(i + 1)
  }
  t.diagnostic(JSON.stringify({ lexical: misses }))
  assert.deepEqual(misses, { plain: [], question: [] })
})

test('否定和动词被副词隔开时不单独强调取消，明确取消仍保留', t => {
  const misses = []
  for (const [i, marker] of ['并未', '没有', '不会', '尚未'].entries()) {
    const text = '场地预约' + marker + '正式取消'
    if (card(text).anchor >= 0 || display(text).emphasis !== marker || display(text, { stress: 0 }).emphasis !== marker)
      misses.push(i + 1)
  }
  t.diagnostic(JSON.stringify({ separated: misses }))
  assert.equal(display('场地预约已经取消').emphasis, '已经取消')
  assert.deepEqual(misses, [])
  for (const marker of ['不会', '还没', '没能']) {
    const text = '我们' + marker + '参加讲座'
    assert.equal(card(text).anchor, -1)
    assert.equal(display(text).emphasis, marker)
  }
})
