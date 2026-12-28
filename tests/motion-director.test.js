import test from 'node:test'
import assert from 'node:assert/strict'
import { directSpeech } from '../src/motion/director.js'
import { spokenExcerpt } from '../src/spokenExcerpt.js'
import { appendExcerpt } from '../src/corrections.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'

const rows = (lines) => lines.map((text, i) => ({ id: 'n' + i, text }))
const run = (...lines) => directSpeech(rows(lines))
const actions = (shots) => shots.map((e) => e.action)
const values = (shot) => shot.items.map((item) => item.value)

test('one bill persists through lookup, correction and indexed return; replay is deterministic and causal', () => {
  const source = rows([
    '这是电子账单，有一笔一百四十八元的交易',
    '我查了一下明细',
    '第一笔四十块钱',
    '第二笔一百零八元',
    '第一笔说错了，改为四十一元',
    '我们接下来说海报制作',
    '回到第一张账单',
  ])
  const shots = directSpeech(source)
  assert.deepEqual(actions(shots), [
    'introduce',
    'inspect',
    'expand',
    'expand',
    'revise',
    'introduce',
    'return',
  ])
  assert.deepEqual(
    shots.map((s) => s.owner),
    ['n0', 'n0', 'n0', 'n0', 'n0', 'n5', 'n0'],
  )
  assert.deepEqual(values(shots[3]), ['40', '108'])
  assert.deepEqual(values(shots[4]), ['41', '108'])
  assert.equal(shots.at(-1).main, '148')
  assert.deepEqual(values(shots.at(-1)), ['41', '108'])
  for (let n = 0; n < source.length; n++)
    assert.deepEqual(directSpeech(source.slice(0, n)), shots.slice(0, n))
  for (let n = 0; n < 3; n++) assert.deepEqual(directSpeech(source), shots)
})

test('changing price, pace, number of items or grouping requires no timestamp or price table', () => {
  const a = run('看这张收据，第一笔8.50元，第二笔7元，第三笔12元')
  const b = run('看这张收据', '第一笔', '8.50元', '第二笔是七块钱', '第三笔', '金额是12元')
  assert.deepEqual(values(a.at(-1)), ['8.50', '7', '12'])
  assert.deepEqual(values(a.at(-1)), values(b.at(-1)))
  assert.equal(b.at(-1).main, '')
  assert.equal(run('看这张收据', '第一笔是十元').at(-1).items.length, 1)
  assert.deepEqual(values(run('这张账单', '第一笔18元，第二笔18元').at(-1)), ['18', '18'])
})

test('a restatement with item names adds information without double counting or computing totals', () => {
  const shots = run(
    '这张小票上有笔57元的交易',
    '我们发现有两笔，第一笔19块',
    '一个19块的保温杯，一个38块的帆布包',
  )
  assert.deepEqual(shots[1].items, [{ value: '19', unit: '元' }])
  assert.deepEqual(shots[2].items, [
    { value: '19', unit: '元', label: '保温杯' },
    { value: '38', unit: '元', label: '帆布包' },
  ])
  assert.deepEqual(values(run('这张小票', '第一笔19块', '一个19块的保温杯', '一个38块的帆布包').at(-1)), [
    '19',
    '38',
  ])
})

test('previews, refusals, uncertain values, ranges, mixed topics and non-money units leave the regular renderer alone', () => {
  for (const text of [
    '这张小票稍后再看',
    '请先别展示这张海报',
    '假如我买了一张卡片',
    '下次再看看收据',
    '账单是九十元吗？',
    '我没有支付这张账单',
    '账单上金额未确认',
    '账单是10元左右',
    '账单金额是20元到60元',
    '收据价格12块钱或是15块钱',
    '收据价格12元还是15元',
    '小票金额不是30元',
    '账单上写着约100元',
    '小票价值三十美元',
    '发票-70元',
    '这张收据里有三块砖',
    '在海报上印刷发票',
    '第一笔三元',
    '这是一张卡片？',
    '这张卡片别放',
  ])
    assert.deepEqual(run(text), [], text)
  for (const patch of [
    { private: true },
    { partial: true },
    { final: false },
    { speakerReview: true },
    { draft: true },
    { withdrawn: true },
    { provisional: true },
  ]) {
    assert.deepEqual(
      directSpeech([
        { id: 'a', text: '一张消费账单', ...patch },
        { id: 'b', text: '第一笔30块' },
      ]),
      [],
    )
  }
})

test('same-name subjects do not share amounts, and a vague return cannot guess one of two owners', () => {
  const shots = run(
    '看这张账单，金额78元',
    '另一张账单金额18元',
    '回到刚才那张账单',
    '回到第一张账单',
    '回到第二张账单',
  )
  assert.deepEqual(
    shots.map((s) => [s.owner, s.main]),
    [
      ['n0', '78'],
      ['n1', '18'],
      ['n0', '78'],
      ['n1', '18'],
    ],
  )
  assert.equal(run('这张账单', '接下来我们谈电影剧情', '第一笔32块').length, 1)
  assert.equal(run('看这张小票', '第一笔24元，第二笔50元', '刚才说错了，改成8元').length, 2)
})

test('physical card retains its layers and side, including after a return from another topic', () => {
  const shots = run(
    '这张卡片',
    '先铺一层底色',
    '再印上线稿',
    '翻到背面',
    '放大看细节',
    '看一下账单',
    '回到那张卡片',
    '再翻回正面',
  )
  assert.deepEqual(
    shots.map((s) => s.flip),
    [0, 0, 0, 1, 1, undefined, 1, 0],
  )
  assert.deepEqual(actions(shots), [
    'introduce',
    'expand',
    'expand',
    'inspect',
    'inspect',
    'introduce',
    'return',
    'inspect',
  ])
  assert.deepEqual(values(shots[2]), ['底色', '线稿'])
  assert.deepEqual(values(shots.at(-1)), values(shots[2]))
  assert.equal(shots.at(-1).owner, 'n0')
  const poster = run('海报的制作分三层', '第一层底色', '第二层线稿', '第三层烫金', '第二层改成插画')
  assert.deepEqual(values(poster.at(-1)), ['底色', '插画', '烫金'])
})

test('ideas carry examples, contrast and an explicit replacement on the same subject', () => {
  const shots = run(
    '我的观点是减轻负担',
    '意思是降低操作难度',
    '比如减少填写字段',
    '但是要保留核对环节',
    '我的观点改为减少重复输入',
  )
  assert.deepEqual(actions(shots), ['introduce', 'expand', 'expand', 'compare', 'revise'])
  assert.ok(shots.every((s) => s.kind === 'idea' && s.owner === 'n0'))
  assert.equal(shots.at(-1).label, '减少重复输入')
  assert.deepEqual(values(shots[3]), ['降低操作难度', '减少填写字段', '要保留核对环节'])
  assert.deepEqual(values(shots[4]), [])
})

test('speech excerpts keep two prices together and a failed search intact without promoting conditions', () => {
  const pair = '一盒65元的颜料，另一盒75元的胶片'
  const lookup = '这条购买记录在商场和网店的历史订单里面全都查不到'
  const long = lookup + '当时我正在准备另外一份很长的演讲材料'
  const excerpt = (text) => spokenExcerpt({ text }, 40)?.point
  assert.equal(excerpt(pair), pair)
  assert.equal(excerpt(long), lookup)
  assert.equal(excerpt('如果' + long), undefined)
  assert.equal(excerpt('不要公开。' + long), undefined)
  assert.equal(excerpt('说错了，' + pair), undefined)
  assert.equal(excerpt('估计' + pair), '估计' + pair)
})

test('the real public graph keeps one focus through delayed disclosure then releases it on topic change', () => {
  const shadow = createShadow('live', () => 0)
  let live = {
    id: 'live',
    speech: 'whisper-speakers',
    title: '购物清单',
    writer: 'excerpt',
    outline: [],
    records: [],
    sources: {},
    photos: {},
  }
  let previous
  const graphs = []
  for (const text of [
    '开场音乐还没停。我的账单上有笔126元的交易。',
    '先聊一件事。这条交易在商场网站和不同平台历史记录里面全都搜不到当时我正在给现场的同学们介绍新的摄影器材',
    '查出两笔钱，第一笔46块。',
    '一个46块的移动电源，一个80块的照明灯。',
    '接下来我分享一段旅途中的故事。',
  ]) {
    const r = { text, recorded: true, speaker: '发言人' }
    const { outline, sources } = appendExcerpt(live.outline, live.sources, r, live.records.length)
    live = { ...live, outline, sources, records: [...live.records, r] }
    shadow.sync(live.records)
    previous = projectStage(stageView(live), shadow, {}, previous)
    graphs.push(previous.graph)
  }
  const first = graphs[0].activeId
  const actor = (g) =>
    g.branches.flatMap((b) => b.groups.flatMap((group) => group.items)).find((p) => p.id === first)
      ?.performance
  assert.deepEqual(
    graphs.slice(0, 4).map((g) => g.activeId),
    Array(4).fill(first),
  )
  assert.deepEqual(
    graphs.slice(0, 4).map((g) => actor(g)?.action),
    ['introduce', 'inspect', 'expand', 'expand'],
  )
  assert.deepEqual(values(actor(graphs[3])), ['46', '80'])
  assert.notEqual(graphs.at(-1).activeId, first)
})

test('supporting evidence remains on the original object, an explicit disavowal clears a row before replacement', () => {
  const shots = run(
    '这是刚寄到的消费账单，总额238元',
    '把两张小票拿来核对',
    '第一笔报销了54元',
    '刚才金额读反了',
    '第一笔应该是45元，第二笔120元',
    '第三笔还不知道具体金额',
    '换张海报',
    '回到最初的账单',
  )
  assert.deepEqual(actions(shots), [
    'introduce',
    'inspect',
    'expand',
    'revise',
    'revise',
    'introduce',
    'return',
  ])
  assert.equal(shots.at(-1).owner, 'n0')
  assert.equal(shots.at(-1).main, '238')
  assert.deepEqual(values(shots[2]), ['54'])
  assert.deepEqual(values(shots[3]), [])
  assert.deepEqual(values(shots.at(-1)), ['45', '120'])
  for (const uncertain of [
    '第一笔应该是45元',
    '第一笔应该是34元，第二笔120元',
    '等审核部门确认再填第一笔65元',
  ]) {
    assert.deepEqual(actions(run('看账单', uncertain)), ['introduce'])
  }
})

test('compact paired clauses retain their subject, tools precede parts and hidden turns break continuation', () => {
  for (const text of [
    '同学带来一张小票，上面印着39元',
    '先把底纹铺上去，等油墨干透，再叠印文字',
    '把它翻过来，反面再做压纹',
    '例如给长辈写信时，字号需要加大',
  ])
    assert.equal(spokenExcerpt({ text }, 40)?.point, text)
  const shots = run('这幅海报', '大家选一支画笔', '来，我们一起做', '先铺上底色，再叠印边框', '翻过去看背面')
  assert.deepEqual(actions(shots), ['introduce', 'focus', 'expand', 'inspect'])
  assert.deepEqual(values(shots.at(-1)), ['底色', '边框'])
  assert.equal(shots.at(-1).flip, 1)
  assert.deepEqual(actions(run('这张卡片', '不要公开', '铺上底色')), ['introduce'])
})
