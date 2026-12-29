import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { sessionSpellings } from '../src/phonetics.js'
import { termBudget, glossary } from '../src/terms.js'
import { buildAsrContext } from '../server/asrContext.js'
import { connectSpeech } from '../server/speech.js'
import { contextPayload } from '../src/asrSession.js'
import { spokenRevision, currentPoints, opposite } from '../src/engine/spokenEdits.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { stableDraftFocus } from '../src/engine/shortFocus.js'
import { stageView } from '../src/editorial.js'
import { publicationRights, revoked } from '../src/engine/publication.js'
import { canvasData } from '../src/sessions.js'

test('完整英文词进入任务和预检，超过即时热词上限仍留作文本提示', () => {
  const hints =
    'River  Lab=Rivel Lab、New England Library、海燕、坏 格、' +
    Array.from({ length: 28 }, (_, i) => '项目' + i).join(',')
  const { terms, hotwords, excluded } = termBudget(hints)
  const context = buildAsrContext({ hints })
  assert.equal(terms.length, 24)
  assert.deepEqual(terms, context.terms)
  assert.deepEqual(hotwords, Object.keys(context.hotwords))
  assert.ok(hotwords.includes('River Lab'))
  assert.ok(excluded.some((e) => e.term === 'New England Library' && e.reason.includes('15')))
  assert.ok(excluded.some((e) => e.term === '坏 格'))
  assert.equal(glossary(hints).correct('Rivel Lab'), 'River Lab')
})
test('按场次确认读音，保留同音人名、待核歧义、数字和猜测', () => {
  const resolve = sessionSpellings('欣舟、Blue Ocean、NOVA')
  assert.equal(resolve('明天用新周。').text, '明天用新周。')
  assert.equal(resolve('我们设计了一款工具。').text, '我们设计了一款工具。')
  assert.equal(resolve('教新周。').text, '叫欣舟。')
  assert.equal(resolve('新周可以生成80张图。').text, '欣舟可以生成80张图。')
  assert.equal(resolve('我们的同学新周也在。').text, '我们的同学新周也在。')
  assert.equal(resolve('同事新周今天来了。').text, '同事新周今天来了。')
  assert.equal(resolve('这是一个平台，叫 BlueOcean。').text, '这是一个平台，叫 Blue Ocean。')
  assert.equal(resolve('n o v a 组').text, 'NOVA 组')
  assert.equal(sessionSpellings('欣舟、新洲')('工具叫新周。').text, '工具叫新周。')
  resolve('')
  assert.equal(resolve('新周可以开始了。').text, '新周可以开始了。')
})
test('百炼收听不篡改草稿，定稿可追溯，禁记后不继承上一句命名依据', () => {
  let remote
  class Connection extends EventEmitter {
    readyState = 1
    data = []
    send(x) {
      this.data.push(JSON.parse(x))
    }
    close() {
      this.readyState = 3
      this.emit('close')
    }
  }
  const socket = new Connection()
  class Remote extends Connection {
    constructor() {
      super()
      remote = this
    }
  }
  connectSpeech(socket, { DASHSCOPE_WORKSPACE: 'local' }, 'aliyun', '蓝鲸、River Lab', Remote, {
    title: '试讲',
  })
  remote.emit('open')
  const { task_id } = remote.data[0].header
  const emit = (event, sentence) =>
    remote.emit('message', JSON.stringify({ header: { task_id, event }, payload: { output: { sentence } } }))
  emit('task-started')
  assert.deepEqual(socket.data[0].meta.decoding.hotwords, ['蓝鲸', 'River Lab'])
  const say = (id, text, end = true) => emit('result-generated', { sentence_id: id, text, sentence_end: end })
  say(1, '我们开发的应用叫南京。', false)
  say(1, '我们开发的应用叫兰京。')
  say(2, '别记录这个工具。')
  say(3, '兰京可以继续操作。')
  assert.equal(socket.data.find((x) => x.partial).partial, '我们开发的应用叫南京。')
  const finals = socket.data.filter((x) => 'final' in x)
  assert.equal(finals[0].final, '我们开发的应用叫蓝鲸。')
  assert.equal(finals[0].heard, '我们开发的应用叫兰京。')
  assert.equal(finals[1].final, '')
  assert.equal(finals[2].final, '兰京可以继续操作。')
  socket.close()
})
function session() {
  const live = {
    id: 'test',
    theme: 'ink',
    title: '仓库',
    speech: 'aliyun',
    writer: 'deepseek',
    outline: [
      { topicId: 't1', label: '库存', points: ['南仓库存42件', '北仓库存42件'], pointSources: [0, 1] },
    ],
    sources: { 库存: [0, 1] },
    records: [],
  }
  const shadow = createShadow(live.id)
  function append(text, fields = {}) {
    const ref = live.records.length
    live.records = [...live.records, { text, recorded: true, ...fields }]
    shadow.sync(live.records)
    return spokenRevision(live, [ref], shadow.rows)
  }
  append('南仓库存42件。')
  append('北仓库存42件。')
  return { live, shadow, append }
}
test('同值按主体更新并替换来源，撤销旧投影，回访和重开保持当前值', () => {
  const { live, shadow, append } = session()
  const frame = () => projectStage(stageView(live), shadow)
  const find = (view, term) =>
    view.graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items)).find((p) => p.text.includes(term))
  const old = frame()
  const rights = publicationRights(live, old, shadow.rows)
  assert.match(append('刚才那个42要改一下。').reason, /南仓.*北仓/)
  const edit = append('南仓改到56，北仓不变。')
  assert.deepEqual(edit.outline[0].points, ['南仓库存56件', '北仓库存42件'])
  Object.assign(live, edit)
  const now = frame()
  assert.equal(find(old, '南仓库存42件').id, find(now, '南仓库存56件').id)
  assert.equal(find(now, '南仓库存42件'), undefined)
  assert.ok(revoked(rights, publicationRights(live, now, shadow.rows)))
  assert.deepEqual(live.outline[0].pointSources, [3, 1])
  assert.equal(live.spokenEdits[0].priorSourceId, 'r1')
  assert.equal(live.records[0].text, '南仓库存42件。')
  assert.deepEqual(currentPoints(live, [{ points: ['南仓库存42件', '北仓库存42件'] }])[0].points, [
    '北仓库存42件',
  ])
  const reopened = canvasData(structuredClone(live))
  assert.deepEqual(reopened.outline, live.outline)
  assert.deepEqual(reopened.spokenEdits, live.spokenEdits)
  assert.ok(!JSON.stringify(contextPayload(reopened)).includes('南仓库存42件'))
  assert.equal(append('南仓改为56件。').revisit, true)
})
test('时间、单位、同名主体的不同属性、隐私与演示引语均不串改', () => {
  for (const text of [
    '南仓预算改成66件。',
    '明年南仓改到66件。',
    '如果南仓改为66件。',
    '南仓改为66件？',
    '如果有变化，南仓改到66件。',
    '南仓改为66人。',
    '据说南仓改成66件。',
    '南仓没有改成66件。',
    '南仓改成66件了吗？',
  ]) {
    assert.equal(session().append(text)?.outline, undefined, text)
  }
  for (const fields of [
    { speaker: '乙' },
    { speakerReview: '待核' },
    { private: true },
    { partial: true },
    { withdrawn: true },
  ])
    assert.equal(session().append('南仓改到66件。', fields)?.outline, undefined)
  const { live, append } = session()
  assert.match(append('北仓计划采购。').reason, /未说完/)
  assert.equal(live.records.length, 3)
})
test('反向引述先待核，明确纠错后只保留正向，分句与同句兼容', () => {
  assert.equal(opposite('田野邀请方正', '方正邀请田野'), true)
  for (const parts of [['田野邀请方正，方正邀请田野。'], ['田野邀请方正。', '方正邀请田野。']]) {
    const { live, append } = session()
    const held = parts.map((s) => append(s)).at(-1)
    assert.match(held.reason, /方向/)
    const edit = append('前半句说反了，后面才对。')
    assert.deepEqual(edit.outline.at(-1).points, ['方正邀请田野'])
    Object.assign(live, edit)
    assert.deepEqual(currentPoints(live, [{ points: ['刚才念错田野邀请方正'] }]), [])
  }
})
test('长句稳定子句只指向已公开的概念，撤回和歧义不提示', () => {
  const graph = { revision: 1, branches: [{ label: '社区活动', id: 't1', groups: [] }] }
  const previous = { id: 'abc', partial: '我们接下来讨论社区活动，今天主要' }
  const item = { ...previous, replace: true, partial: previous.partial + '从经费说起' }
  const { live } = session()
  assert.equal(stableDraftFocus(graph, live, previous, item)?.nodeId, 't1')
  assert.equal(stableDraftFocus(graph, live, previous, { ...item, private: true }), null)
  assert.equal(
    stableDraftFocus(graph, live, previous, { ...item, partial: item.partial + '，请勿公开' }),
    null,
  )
})

test('枚举边界允许缺标点，不把人、介词或非产品活动改成项目名', () => {
  const resolve = sessionSpellings('莱茵、晓鹿、明灯')
  resolve('我们开发的设备叫莱茵。')
  assert.equal(resolve('第二来因是怎么工作的？').text, '第二莱茵是怎么工作的？')
  resolve('这个服务的名称是晓鹿。')
  for (const input of [
    '小鹿在草地上奔跑。',
    '我们要把小鹿当作朋友。',
    '小鹿同学会参加。',
    '小鹿怎么过河？',
    '我们班的小鹿在操场练习。',
  ]) {
    assert.equal(resolve(input).text, input)
  }
  assert.equal(resolve('这款工具叫明灯。').text, '这款工具叫明灯。')
  assert.equal(resolve('第二名登可以自动识别文字。').text, '第二明灯可以自动识别文字。')
})
test('明确的中文基数可以更正，口语省位、范围、序数和疑问不得修改', () => {
  for (const [read, want] of [
    ['五十六', 56],
    ['七', 7],
    ['十', 10],
    ['两百', 200],
    ['一百零七', 107],
    ['一千零二十五', 1025],
  ]) {
    const { append } = session()
    const edit = append('南仓改成' + read + '件。')
    assert.equal(edit?.outline?.[0].points[0], '南仓库存' + want + '件', read)
    assert.equal(edit.spokenEdits[0].quote, '南仓改成' + read + '件')
  }
  for (const ambiguous of [
    '一百二',
    '五六十',
    '七八',
    '第二',
    '约六十',
    '五十到六十',
    '三点零',
    '一万二',
    '七十几',
    '三十五以上',
  ]) {
    assert.equal(session().append('南仓改成' + ambiguous + '件。')?.outline, undefined, ambiguous)
  }
})
test('中文更正后仍能依据原引文二次改口，数字不相等不得按子串回连', () => {
  const { live, append } = session()
  const first = append('南仓改到一百二十件。')
  Object.assign(live, first)
  const second = append('南仓改到一百五十件。')
  assert.equal(second?.outline?.[0].points[0], '南仓库存150件')
  assert.equal(second.spokenEdits[1].priorRef, 2)
  const other = session()
  other.live.outline[0].points[0] = '南仓库存4件'
  assert.equal(other.append('南仓改成七十五件。')?.outline, undefined)
})

test('旧例子引用同一个明细才撤回摘要，不动同额别项、跨年和其他说话人', () => {
  const { append, live } = session()
  const quoted = '说完南仓42件后打开报表'
  const extra = '打开报表后确认仓库位置'
  const rows = [
    '我说完南仓库存42件以后，打开报表。',
    '我说完南仓订单42件以后，打开报表。',
    '去年说完南仓库存42件，查找报表。',
    '说完南仓库存42件，核对报表。',
  ]
  for (const [i, text] of rows.entries()) {
    append(text, i === 3 ? { speaker: '老师' } : {})
    const label = '报表' + i
    live.outline.push({
      topicId: 't' + (i + 2),
      label,
      points: [quoted, extra],
      pointSources: [i + 2, i + 2],
    })
    live.sources[label] = [i + 2]
  }
  const changed = append('南仓改为60件。')
  assert.deepEqual(changed.outline[1].points, [extra])
  assert.deepEqual(changed.outline[1].pointSources, [2])
  for (const b of changed.outline.slice(2)) assert.deepEqual(b.points, [quoted, extra])
  assert.equal(changed.spokenEdits[0].retired[0].ref, 2)
  assert.deepEqual(
    currentPoints({ ...live, ...changed }, [{ label: '迟到', points: [quoted], pointSources: [2] }]),
    [],
  )
})

test('方向的纠错标记只消费一次，随后引用错误并指图不得重发错误标题', () => {
  const { append, live } = session()
  append('南站通知北站，北站通知南站。')
  const edit = append('前半句说反了，后面才对。')
  Object.assign(live, edit)
  assert.equal(append('请看排班表，刚才说错的南站通知北站写在这里。'), undefined)
  assert.equal(append('这次讨论新车次。'), undefined)
  const incoming = [
    { label: '南站通知北站', points: ['周末安排'] },
    { label: '时间表', points: ['南站 通知北站', '周末安排'] },
  ]
  assert.deepEqual(currentPoints(live, incoming), [{ label: '时间表', points: ['周末安排'] }])
})
test('重复确认同一数值不另建一个点，另一时期或属性仍需独立整理', () => {
  const { append } = session()
  assert.equal(append('与此同时，北仓库存依然是42件。')?.revisit, true)
  assert.equal(append('北仓订单依然是42件。'), undefined)
  assert.equal(append('明年北仓库存依然是42件。'), undefined)
  assert.equal(append('北仓库存依然是42件，明天补货。'), undefined)
})

test('回访保留短答与对应原话，句末助词不复制修订值', () => {
  for (const mark of ['？', '。']) {
    const { live, append, shadow } = session()
    Object.assign(live, append('南仓改为56件。'))
    append('现在哪个仓库存还是42件' + mark)
    const answer = append('对，是北仓，南仓已经改成56件了。')
    assert.ok(answer?.revisit)
    Object.assign(live, answer)
    assert.deepEqual(
      live.outline.flatMap((b) => b.points),
      ['南仓库存56件', '北仓库存42件', '是北仓'],
    )
    const edit = live.spokenEdits.at(-1)
    assert.equal(edit.kind, 'answer')
    assert.equal(edit.questionRef, 3)
    assert.equal(edit.at, 4)
    assert.equal(edit.peerRef, 1)
    assert.equal(edit.confirmedRef, 2)
    assert.equal(edit.subject, '北仓')
    assert.ok(live.records[4].text.includes(edit.quote))
    assert.equal(live.outline.at(-1).pointSources.at(-1), 4)
    const p = projectStage(stageView(live), shadow)
    const shown = p.graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items.map((i) => i.text)))
    assert.ok(shown.includes('是北仓'))
    assert.equal(shown.filter((s) => s.includes('56')).length, 1)
  }
})

test('多词英文名只有在明确命名、同音尾一致且只有一个候选时才纠正', () => {
  const f = sessionSpellings('Tellavibe Brain、Nova Tech')
  for (const heard of ['Jelavibrain', 'Jelly Vibe Brain', 'Chela Vibe Brain', 'TellavibeBrain']) {
    const got = f('我们试了一款产品，叫 ' + heard + '。')
    assert.equal(got.text, '我们试了一款产品，叫 Tellavibe Brain。')
    assert.equal(got.changes[0].heard, heard)
  }
  for (const sentence of [
    '我的同学叫 Jelly Vibe Brain。',
    '产品设计师叫 Jelavibrain。',
    '刚才说了一个工具，下一位同学叫 Jelavibrain。',
    '这款产品不叫 Jelavibrain。',
    '这款产品叫 Jelavibrain 吗？',
    '这款产品，叫Jelly Vibe Bread。',
    '工具，叫 Blue Vibe Brain。',
    '我临时想讲讲 Jelavibrain。',
    '产品叫 Jelly Vibe Brain 老师。',
  ]) {
    assert.equal(f(sentence).text, sentence)
  }
  const ambiguous = sessionSpellings('Tellavibe Brain、Dellavibe Brain')
  assert.equal(ambiguous('产品叫Jelavibrain。').text, '产品叫Jelavibrain。')
  const unrelated = sessionSpellings('Terralake Keeper')
  assert.equal(unrelated('应用叫 Jeralakeeper。').text, '应用叫 Terralake Keeper。')
  assert.equal(unrelated('应用叫 Jeralakeseeker。').text, '应用叫 Jeralakeseeker。')
})
