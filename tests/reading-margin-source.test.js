import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldContinuity } from '../src/fieldContinuity.js'

const hub = (id, options) => ({ id, kind: 'core', label: '一组公开要点', owner: id, ...options })
const note = (id, label, options) => ({ id, kind: 'note', label, text: label, ...options })
const wire = (from, to, kind, options) => ({ from, to, kind, ...options })
const entry = ({ id, label }, kind = '前文') => ({ id, label, kind })
const take = (nodes, wires = [], rest = {}) =>
  fieldContinuity({ engineVersion: 2, activeId: 'f', nodes, wires, ...rest }, 'f')
const focus = note('f', '采用另一种装订方法')
const prior = note('a', '装订边先留白')

test('only exact short labels on the current graph, including punctuation and qualifications', () => {
  const a = { ...prior, get detail() { throw Error() }, get source() { throw Error() } }
  const edge = { ...wire('a', 'f', 'reference'), get label() { throw Error() } }
  const world = Object.freeze({
    nodes: Object.freeze([Object.freeze(a), Object.freeze(focus)]), wires: [Object.freeze(edge)],
    get byId() { throw Error() }, get session() { throw Error() }, get aliases() { throw Error() },
  })
  assert.deepEqual(fieldContinuity(world, 'f'), [entry(a)])
  assert.deepEqual(fieldContinuity({ nodes: [focus], byId: new Map([['a', a]]), wires: [edge] }, 'f'), [])
  const fresh = note('a', '暂不采用 1.5 倍的间距。')
  assert.deepEqual(take([fresh, focus], [edge]), [entry(fresh)])
  assert.deepEqual(take([prior, focus, fresh], [edge]), [])
  assert.deepEqual(take([prior, focus, focus], [edge]), [])
})

test('private, pending, manual and retired notes fail closed on either end and behind a hidden group', () => {
  const edges = [wire('a', 'f', 'compare')]
  for (const flag of ['private', 'hidden', 'withdrawn', 'deleted', 'temporary', 'manual', 'draft',
    'partial', 'provisional', 'preview', 'pending', 'speakerReview', 'captionCheck', 'gapReview',
    'verifiedShort', 'checking', 'clipped', 'truncated', 'revoked', 'imported', 'redacted']) {
    assert.deepEqual(take([{ ...prior, [flag]: true }, focus], edges), [], flag)
    assert.deepEqual(take([prior, { ...focus, [flag]: true }], edges), [], flag)
  }
  for (const props of [{ public: false }, { visible: false }, { final: false }, { status: 'pending' }])
    assert.deepEqual(take([{ ...prior, ...props }, focus], edges), [])
  assert.deepEqual(take([hub('x'), { kind: 'group', id: 'g', owner: 'x', hidden: true },
    { ...prior, inside: 'g', owner: 'x' }, focus], edges), [])
  for (const mode of [{ manual: true }, { blackout: true }, { held: true }, { previewFocus: 'f' }, { activeId: 'x' }])
    assert.deepEqual(take([prior, focus], edges, mode), [])
})

test('no detail fallback, clipping, inserted words, control characters or privacy commands', () => {
  const candidates = [
    { ...prior, label: undefined, detail: prior.label }, { ...prior, text: '另一个完整标题' },
    ...['', '——', '…', '结论尚未…', '附加\n说明', '请勿公开', '这段不要记。', 'file:///tmp/x',
        '方向\u202e改变', '筛选条件不满足时不能沿用上一个阶段给出的建议和时间估算。'].map(s => note('a', s)),
  ]
  for (const a of candidates) assert.deepEqual(take([a, focus], [wire('a', 'f', 'related')]), [])
})

test('reply direction comes from replyTo, never arbitrary edge copy or adjacent speakers', () => {
  const question = note('a', '如何检查边距？', { role: 'question', sceneLabel: '提问' })
  const response = { ...focus, replyTo: 'a', sceneLabel: '回应' }
  const local = wire('a', 'f', 'local', { implicit: true, label: '因此' })
  assert.deepEqual(take([response, question], [local]), [entry(question, '提问')])
  assert.deepEqual(fieldContinuity({ nodes: [question, response], wires: [local] }, 'a'), [entry(response, '回应')])
  assert.deepEqual(take([question, focus], [local]), [entry(question)])
  assert.deepEqual(take([question, focus]), [])
})

test('a verified connection must bind both current point IDs to their actual owners', () => {
  const a = { ...prior, owner: 'east' }, f = { ...focus, owner: 'west' }
  const all = [hub('east'), a, hub('west'), f]
  const edge = { ...wire('east', 'west', 'compare'), fromPoint: 'a', toPoint: 'f', verified: true,
    get statement() { throw Error() } }
  assert.deepEqual(take(all, [], { connections: [edge] }), [entry(a, '对照')])
  for (const item of [{ from: 'west' }, { fromPoint: 'gone' }, { toPoint: null }, { verified: false }])
    assert.deepEqual(take(all, [], { connections: [Object.assign(Object.create(edge), item)] }), [])
  assert.deepEqual(take(all, [wire('east', 'west', 'cause')]), [])
  assert.deepEqual(take(all, [wire('a', 'f', 'cause', { verified: false })]), [])
})

test('group position is local to the visible section, not array, distance or a causal assertion', () => {
  const group = { id: 'g', kind: 'group', owner: 'h' }
  const row = (n, ordinal) => ({ ...n, ordinal, owner: 'h', inside: 'g', linkTo: 'g' })
  const a = row(prior, 2), f = row(focus, 3), earlier = row(note('b', '隔页使用薄纸'), 1)
  const groupNodes = [hub('h'), group, f, earlier]
  assert.deepEqual(take([...groupNodes, a]), [entry(a)])
  for (const props of [{ hidden: true }, { inside: null }, { ordinal: 1 }, { linkTo: 'h' }])
    assert.deepEqual(take([...groupNodes, { ...a, ...props }]), [])
  assert.deepEqual(take([...groupNodes, a, { ...a, id: 'ambiguous' }]), [])
  assert.deepEqual(take([prior, focus], [], { companions: ['a'] }), [])
})

test('only a continuous public fragment wire may connect compact panels', () => {
  const part = (id, n) => [hub(id, { compact: true }), { ...n, owner: id, compact: true, linkTo: id }]
  const all = [...part('u', prior), ...part('v', focus)]
  const timeline = [wire('u', 'v', 'timeline', { implicit: true })]
  assert.deepEqual(take(all, timeline, { narration: true }), [entry(prior)])
  assert.deepEqual(take(all, [], { narration: true }), [])
  assert.deepEqual(take(all, [wire('u', 'v', 'reference')], { narration: true }), [])
  const gap = { ...note('b', '另一个要点'), compact: true, owner: 'v', linkTo: 'v', withdrawn: true }
  assert.deepEqual(take([...all.slice(0, -1), gap, all.at(-1)], timeline, { narration: true }), [])
})

test('readTogether preserves complete labels and cannot cross a suppressed member', () => {
  const item = n => ({ ...n, owner: 'h', linkTo: 'h' })
  const a = item(prior), b = item(note('b', '保留裁切余量'))
  const f = item({ ...focus, readTogether: ['a', 'b', 'f'] })
  assert.deepEqual(take([hub('h'), a, b, f]), [entry(b), entry(a)])
  assert.deepEqual(take([hub('h'), a, { ...b, temporary: true }, f]), [])
})

test('cap, stable ranking and typography dedup preserve different quantities and questions', () => {
  const nodes = [focus, { ...prior, label: focus.label + '。', text: focus.label + '。' },
    note('b', '间距 1.5 倍'), note('c', '间距 1.5 倍。'), note('d', '间距 15 倍'), note('e', '间距 15 倍？')]
  const edges = nodes.slice(1).map(n => wire(n.id, 'f', 'reference'))
  assert.deepEqual(take(nodes, edges), [entry(nodes[2]), entry(nodes[4])])
  assert.deepEqual(take(nodes, [...edges, wire('e', 'f', 'compare')]), [entry(nodes[5], '对照'), entry(nodes[2])])
  assert.deepEqual(take(nodes, [edges[3], edges[4]]), [entry(nodes[4]), entry(nodes[5])])
})

test('causality needs verified direction; an objection or an animation alone never replaces an old claim', () => {
  assert.deepEqual(take([prior, focus], [wire('a', 'f', 'cause', { verified: true })]), [entry(prior, '原因')])
  assert.deepEqual(take([prior, focus], [wire('f', 'a', 'cause', { verified: true })]), [entry(prior, '结果')])
  assert.deepEqual(take([prior, focus], [wire('a', 'f', 'rebut')]), [entry(prior, '异议')])
  const performance = { id: 'b', owner: 'a', action: 'revise', get phrase() { throw Error() } }
  const a = { ...prior, performance }
  assert.deepEqual(take([a, focus], [wire('a', 'f', 'reference')]), [entry(a)])
  assert.deepEqual(take([{ ...prior, performance: { id: 'a', owner: 'a', action: 'revise' } }, focus],
    [wire('a', 'f', 'reference')]), [entry(prior, '更正')])
})

test('the live boundary also applies to the field and relation, not just the two labels', () => {
  const edge = wire('a', 'f', 'compare')
  for (const state of [{ paused: true }, { public: false }, { withdrawn: true }, { private: true },
    { pending: true }, { blocked: true }, { withheld: true }, { revoked: true }]) {
    assert.deepEqual(take([prior, focus], [edge], state), [])
    if (!state.paused) assert.deepEqual(take([prior, focus], [{ ...edge, ...state }]), [])
  }
  assert.deepEqual(take([note('a', '请撤回上一句。'), focus], [edge]), [])
  assert.deepEqual(take([note('a', '不要记错页码。'), focus], [edge]), [entry(note('a', '不要记错页码。'), '对照')])
  assert.deepEqual(take([prior, focus], [wire('a', 'f', 'withdrawn')]), [])
  assert.deepEqual(take([prior, focus], [edge], { engineVersion: 1 }), [])
})

test('only a verified and unambiguous causal direction can put a causal word on the page', () => {
  const cause = wire('a', 'f', 'cause', { verified: true })
  assert.deepEqual(take([prior, focus], [wire('a', 'f', 'cause')]), [entry(prior, '关联')])
  assert.deepEqual(take([prior, focus], [{ ...cause, implicit: true }]), [entry(prior)])
  assert.deepEqual(take([prior, focus], [cause, wire('f', 'a', 'cause', { verified: true })]),
    [entry(prior, '关联')])
  assert.deepEqual(take([prior, focus], [wire('a', 'f', 'support')]), [entry(prior, '依据')])
  assert.deepEqual(take([prior, focus], [wire('f', 'a', 'support')]), [entry(prior, '支持对象')])
  assert.deepEqual(take([prior, focus], [wire('a', 'f', 'sequence')]), [entry(prior, '前一步')])
})

test('a complete replacement invalidates the prior selection and returns independent copies', () => {
  const pair = [prior, focus]
  const wires = [wire('a', 'f', 'parallel')]
  const original = take(pair, wires)
  original[0].label = '测试端更改'
  assert.deepEqual(take(pair, wires), [entry(prior, '并列')])
  assert.deepEqual(take([focus], wires, { aliases: { a: 'f' }, companions: ['a'] }), [])
  assert.deepEqual(fieldContinuity(null, 'f'), [])
  assert.deepEqual(fieldContinuity({ nodes: [] }, 'f'), [])
  assert.deepEqual(take([prior, hub('f')], wires), [])
})

test('do not preannounce the next live destination during camera handoff', () => {
  const next = note('later', '开始下一轮校对')
  const nodes = [prior, focus, next]
  const wires = [wire('a', 'f', 'reference'), wire('f', 'later', 'sequence')]
  assert.deepEqual(take(nodes, wires, { speakerId: 'later' }), [entry(prior)])
  assert.deepEqual(fieldContinuity({ nodes, wires, activeId: 'later', speakerId: 'later' }, 'later'),
    [entry(focus, '前一步')])
})

test('when equally connected, useful complete text wins over an isolated number', () => {
  const number = note('n', '23'), extra = note('b', '页码靠外侧对齐')
  const nodes = [number, prior, extra, focus]
  const wires = nodes.slice(0, -1).map(item => wire(item.id, 'f', 'reference'))
  assert.deepEqual(take(nodes, wires), [entry(prior), entry(extra)])
})

test('a current comparison focus may show both checked endpoints, never a stale or partial pair', () => {
  const a = { ...prior, owner: 'x' }, b = note('b', '封面另印书名', { owner: 'y' })
  const bridge = { from: 'x', to: 'y', fromPoint: 'a', toPoint: 'b', verified: true,
    kind: 'compare', focus: 'f', get statement() { throw Error() }, get fromTitle() { throw Error() } }
  const present = [hub('x'), hub('y'), focus, a]
  assert.deepEqual(take([...present, b], [], { bridge }), [entry(a, '对照'), entry(b, '对照')])
  assert.deepEqual(take(present, [], { bridge }), [])
  for (const changes of [{ private: true }, { manual: true }, { owner: 'x' }, { visible: false }])
    assert.deepEqual(take([...present, { ...b, ...changes }], [], { bridge }), [])
  for (const change of [{ verified: false }, { focus: 'gone' }, { kind: 'reference' }, { implicit: true }])
    assert.deepEqual(take([...present, b], [], { bridge: Object.assign(Object.create(bridge), change) }), [])
})
