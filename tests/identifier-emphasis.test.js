import assert from 'node:assert/strict'
import test from 'node:test'
import { mapTextPanel, motionPoint } from '../src/motionScore.js'
import { voiceLines, voiceBeats, voiceMotionChange } from '../src/fieldVoice.js'
import { accentByVoice } from '../src/motion/cadence.js'
import { measurePair } from '../src/motion/measurePair.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { stageView } from '../src/editorial.js'
import { identifyTopics } from '../src/topicFlow.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'

function card(label, detail, flags) {
  const result = motionPoint({ kind:'note', role:'claim', label, panel:true, detail, ...flags },
    { label:'片段 1', kind:'core' })
  assert.equal(result.parts.join(''), label)
  return result
}

function caption(text, columns = 70, limit = 2, stress = 0) {
  const change = voiceMotionChange(null, { text, serial:1 })
  const words = accentByVoice(voiceLines(text, columns, limit, change), change, stress, true)
  const cells = voiceBeats(words, change, false).flat()
  const visible = cells.map(c => c.glyph).join('')
  assert.ok(text.replace(/\s+/gu,' ').endsWith(visible))
  assert.ok(!words.accent || words.visible.flat().includes(words.accent))
  return { accent:words.accent?.word, amount:cells.filter(c => c.emphasis === 'amount').map(c => c.glyph).join('') }
}

const names = [
  '采用 Q18 和 M350，版本 2.7.15',
  'S 25 Ultra 对照 R 930',
  '更新到 v7.12.4 后开放实验室',
  '版本为１２．３，型号为７２０',
  '目录依次为 B10、K23、X1985',
  '🔧 读取模型 A7 的版本 6.1',
]

test('地图不把型号、版本或序号的部分数字单提为重点', () => {
  for (const text of names) {
    const shot = card(text)
    assert.doesNotMatch(shot.parts[shot.anchor] || '', /[\d０-９]/u, text)
    assert.equal(shot.featured, null)
  }
})

test('字幕强音与末行折返也不把识别码强调成数量', () => {
  for (const text of names) for (const columns of [70,9]) for (const stress of [0,0.95]) {
    const view = caption(text, columns, 1, stress)
    assert.equal(view.amount, '', text)
    assert.doesNotMatch(view.accent || '', /[\d０-９]/u, text)
  }
})

test('截出的版本号仍按公开上下文判断，不给独立读数加新限制', () => {
  const excerpt = card('3.8', '设备型号 Q56，软件版本 3.8。')
  assert.equal(excerpt.anchor,-1)
  const bare = card('3.8')
  assert.equal(bare.parts[bare.anchor], '3.8')
  assert.equal(caption('3.8').amount, '3.8')
})

test('同句保留明确单位、价格、次数、并列数量和明确动作', () => {
  for (const [line, amount] of [
    ['Z5 每次行驶12公里', '12公里'],
    ['M37 只需37分钟', '37分钟'],
    ['实测提升22%，版本 v4.1', '22%'],
    ['A2 用了5分钟，B3 用了9分钟','9分钟'],
    ['设备编号 R2，支付83元','83元'],
    ['并非83元','并非83元'],
    ['可用座位只有 260 个。','260 个'],
  ]) assert.equal(caption(line).accent, amount, line)
  assert.equal(card('设备编号 R2，支付83元').featured, '83元')
  assert.equal(caption('R5 已经完成').accent, '已经完成')
  assert.equal(measurePair({ text:'客车12辆，货车20辆', role:'claim' }).cells.length,2)
})

test('改口、待核、转述、提问均不从后段提升版本或金额', () => {
  for (const text of ['待核，版本 3.1，金额65元','据说 Q5 售价70元','版本 4.1，费用多少？']) {
    assert.equal(caption(text, 9, 1, 0.95).amount,'')
    const shot = card(text)
    assert.equal(shot.featured,null)
    assert.doesNotMatch(shot.parts[shot.anchor] || '', /[\d０-９]/u)
  }
})

test('系列型号、连读版本和数字被空格拆开的组合不可只留最后一个数字', () => {
  const bad = []
  for (const text of [
    '同批编号 X17B 与 R28B',
    'B6 的版本为 2.1、2.4 和 3.5',
    'A9 3.4 对比 D16 5.7',
    '两款分别是 North 3.8 和 South 5.6',
    '固件版本二点三',
    '固件版本 3 . 1 . 15',
    '使用 M2-178',
    '检测版本 2 点 8',
    '更新到 Q2.1.12 后重启',
  ]) {
    const shot = card(text)
    const anchor = shot.parts[shot.anchor]
    const voice = caption(text)
    if (/[\d０-９]|二点三/u.test(anchor || '') || /[\d０-９]|二点三/u.test(voice.accent || ''))
      bad.push({ text, anchor, voice })
  }
  assert.deepEqual(bad,[])
})

test('普通原句、同词不同位置、已知单位、英文计量、跨词对比不受型号影响', () => {
  for (const [part, source] of [
    ['7次','X7 带领团队重复了7次。'],
    ['13分钟','编号 M13，运行13分钟。'],
    ['8GB','R 8GB 内存已经装好。'],
    ['4.8','用 A5 测量，读数从 3.1 上升到 4.8。'],
    ['123','今天的到场总数是123。'],
    ['25%','P15 比 P12 快 25%。'],
  ]) {
    const selected = card(part, source)
    assert.equal(selected.parts[selected.anchor], part, source)
  }
  for (const [line, expected] of [
    ['更新到版本3.2，实测18分钟','18分钟'],
    ['首轮10秒，第二轮8秒，型号 M6','8秒'],
    ['由120人增加到150人','150人'],
    ['R7，销售额从20万元增长到35万元','35万元'],
    ['X4 的版本为 3.7，工作完成了5次','5次'],
  ]) assert.equal(caption(line).accent, expected, line)
})

test('已有可疑状态不强调价格或数量，也不把两个数另做放大对照', () => {
  for (const key of ['review','checking','needsReview','pending','unverified','provisional','gapReview']) {
    const shot = card('购买45元', undefined, { [key]:true })
    assert.equal(shot.featured, null, key)
    assert.doesNotMatch(shot.parts[shot.anchor] || '',/\d/u,key)
    const count = card('三十人', undefined, { [key]:true })
    assert.equal(count.anchor,-1,key)
    const two = card('客车12辆，货车20辆',undefined,{ paired:true,compact:true,[key]:true })
    assert.ok(!two.measures,key)
  }
})

test('代码同句独立的时间、带符号读数、中文数字及一词动作为原样', () => {
  for (const [text,amount] of [
    ['K8 工位，温度为−12度','−12度'],
    ['升级版本 v7，耗时三十分钟','三十分钟'],
    ['编号 R2，推迟到15:30','15:30'],
    ['试验台 R3，实际提升了12.5%','12.5%'],
    ['版本 v3.4，新增3款设备','3'],
    ['使用 A12，今天共3台','3'],
  ]) assert.equal(caption(text).accent, amount,text)
  const plain = card('完成', '设备型号为 X3，今天已经完成。')
  assert.equal(plain.parts[plain.anchor], '完成')
  const offer = card('版本2.1.12元件')
  assert.equal(offer.featured,null)
})

test('从普通听写摘录到公开投影与画布近景，原句和时间保留，版本不占数值重音', () => {
  const text = '设备更新到版本 4.3.18。'
  const raw = { text, at:'00:04', to:'00:06', recorded:true }
  const session = { id:'tech', title:'设备使用说明', writer:'excerpt', speech:'whisper',
    theme:'ink', records:[], outline:[], sources:{}, photos:{} }
  const shadow = createShadow(session.id, () => 0)
  shadow.sync([raw])
  const excerpt = recordedExcerpt(session,raw,0,shadow.rows)
  const live = { ...session, ...excerpt, records:[raw], outline:identifyTopics(excerpt.outline) }
  const graph = projectStage(stageView(live),shadow).graph
  const world = layoutField(stabilizeField(graph), {simpleMotion:true})
  const item = world.byId.get(world.activeId)
  const shot = motionPoint(mapTextPanel(item), world.byId.get(item.inside) || world.byId.get(item.owner))
  // Layout elides a duplicate detail when only a final stop differs.
  // Check the untouched public detail at its actual owner, before layout.
  const published = graph.branches.flatMap(b => b.groups.flatMap(g => g.items)).find(p => p.id === item.id)
  assert.equal(published.detail,text)
  assert.equal(published.text,item.label)
  assert.equal(shot.text,item.label)
  assert.equal(shot.parts.join(''),text.slice(0,-1))
  assert.doesNotMatch(shot.parts[shot.anchor] || '', /\d/u)
  assert.deepEqual(raw, { text, at:'00:04', to:'00:06', recorded:true })
})
