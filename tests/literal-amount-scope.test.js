import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { planField } from '../src/engine/plan.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { stageView } from '../src/editorial.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { spokenExcerpt } from '../src/spokenExcerpt.js'
import { mapTextPanel, motionPoint } from '../src/motionScore.js'
import { measurePair } from '../src/motion/measurePair.js'

function live(lines) {
  const stream = streamProjector('whisper-speakers')
  let plan, positioned
  for (const [i, text] of lines.entries()) {
    const { graph, time } = stream.advance({ final: text, speaker: 1, at: i * 3, to: i * 3 + 2.9, time: (i + 1) * 3000 })
    plan = planField(graph, plan, null, {}, time)
    positioned = stabilizeField(plan.graph, positioned)
  }
  assert.deepEqual(stream.session().records.map(r => r.text), lines)
  const world = layoutField(positioned, { simpleMotion: true })
  return world.nodes.filter(n => n.kind === 'note').map(n => ({
    n, shot: motionPoint(mapTextPanel(n), world.byId.get(n.inside) || world.byId.get(n.owner)),
  }))
}
function panel(label, extra = {}) {
  const shot = motionPoint({ role: 'observation', label, kind: 'note', panel: true, ...extra }, { label: '片段 1' })
  assert.equal(shot.parts.join(''), label)
  return shot
}
const pair = text => measurePair({ role: 'observation', text })

test('a mixed or spoken decimal cannot promote only its last digits as a second price', () => {
  for (const [line, values] of [
    ['卡套售价零点八元', ['零点八元']],
    ['布袋卖六点七五元', ['六点七五元']],
    ['第一笔二点六元，第二笔十点六元', ['二点六元', '十点六元']],
    ['第一笔15.90元，第二笔15.09元', ['15.90元','15.09元']],
  ]) {
    assert.deepEqual(panel(line).amounts, values)
    const [item] = live([line + '。'])
    assert.equal(item.n.label, line)
    assert.deepEqual(item.shot?.amounts, values)
  }
})

test('an isolated tag may never reverse a sign or lose the rest of a price', () => {
  for (const label of ['售后净额为－16元', '上月净额为－ 9.75元', '交易差额为−12元', '当日结余负三十五元',
    '上周结余正35元', '单价是三元五角', '单价为10元8角', '书签要六块五', '尾款为4元零2分']) {
    const shot = panel(label)
    assert.deepEqual(shot.amounts, [],label)
    assert.equal(shot.featured, null,label)
    const word = shot.parts[shot.anchor] || ''
    if (/[\d一二三四五六七八九十]/u.test(word))
      assert.ok(/^(?:[－正负−]\s*)?(?:\d+(?:\.\d+)?|[一二三四五六七八九十]+)元$/u.test(word) && /[正负−－]/u.test(word), word)
  }
  const [active] = live(['上周余额为－43.50元。'])
  assert.ok(active.n.label.includes('－43.50元'))
  assert.notEqual(active.shot?.featured, '43.50元')
  assert.notEqual(active.n.performance?.main, '43.50')
})

test('an amount in the margin is never truncated to a count, scale, currency-less value or one endpoint', () => {
  for (const [line,whole] of [
    ['上周共接待0.38万人次','0.38万人次'], ['新增0.26万人','0.26万人'],
    ['操作区是2.8平方米','2.8平方米'], ['改造面积为1.35平方公里','1.35平方公里'],
    ['增长了0.9个百分点','0.9个百分点'], ['预算为3.25亿元','3.25亿元'],
    ['第一组交了19份','19份'], ['Premium: €9.25','€9.25'], ['Ticket costs £3.50','£3.50'],
    ['会员价为￥14.50','￥14.50'], ['Fee is $8.40','$8.40'],
  ]) {
    const s = panel(line)
    assert.ok(s.parts.includes(whole),line)
    const word = s.parts[s.anchor] || ''
    if (/\d/u.test(word)) assert.equal(word,whole)
  }
  for (const label of ['2022年至2024年投资为7万元', '开馆时间9:30至10:45', '折扣为30%到45%']) {
    const shot = panel(label)
    assert.doesNotMatch(shot.parts[shot.anchor] || '', /^(?:2022年|2024年|9:30|10:45|30%|45%)$/u)
  }
})

test('repeating one complete price is not evidence for two items or a combined amount', () => {
  for (const line of ['书包单价是32元，书包单价是32元', '小凳卖16元，也就是说小凳卖16元',
    '地毯价格为41元，41元', '雨靴是35元，换句话说雨靴是35元', '现场等了4分钟，现场等了4分钟']) {
    assert.equal(pair(line), undefined, line)
    assert.deepEqual(panel(line).amounts, [],line)
    const [item] = live([line + '。'])
    assert.equal(item.n.label, line)
    assert.ok(!item.n.paired)
    assert.ok(!item.shot?.amounts.length)
  }
})

test('keep both equal-price subjects, explicitly numbered transactions and their original order', () => {
  for (const [a,b] of [
    ['花苗18元','花盆18元'], ['第一笔12元','第二笔12元'], ['第一张车票25元','另一张车票25元'],
    ['雨衣（大）39元','雨衣（小）39元'], ['周一运费60元','周二运费60元'], ['A座门票29元','B座门票29元'],
    ['一个11元的袖套','一个11元的笔记本'], ['一组31的样本','一组82的样本'],
  ]) for (const line of [a + '，' + b, b + '，' + a]) {
    const cells = pair(line)?.cells
    assert.equal(cells?.length, 2, line)
    assert.equal(cells.map(c => c.before + c.digits + c.space + c.unit + c.after).join(''),line)
  }
})

test('do not detach a subtotal, a stated change, a quote or a discount as two independent amounts', () => {
  for (const text of ['挂牌价是31元，后来改成29元', '收款合计80元，其中配送费为7元',
    '胶片原价60元，今天便宜了15元', '工具箱原来48元，现在42元', '价差是17元，售价是60元',
    '同学说“车票是29元”，我还没核过', '票面（15元），旧票作废', '退款金额为10元至15元']) {
    assert.equal(pair(text), undefined,text)
    assert.deepEqual(panel(text).amounts, [],text)
  }
  assert.equal(panel('明确支付72元').featured, '72元')
})

test('preserve both literal clauses for comparable units, without normalizing or computing', () => {
  for (const [left,right] of [
    ['先导片用时1.5分钟','正片用时90秒'],
    ['蓝桶装了2.5升','红桶装了2250毫升'],
    ['重锤净重2公斤','吊钩净重420克'],
    ['西场客流量为0.73万人次','东场客流量为6800人次'],
    ['花坛宽度为八点六米','拱门宽度为九点二米'],
  ]) for (const line of [left + '，' + right, right + '，' + left]) {
    const [item] = live([line + '。'])
    assert.equal(item.n.label, line)
    assert.ok(!item.n.mark)
    assert.equal(item.shot?.parts.join(''),line)
    assert.notEqual(spokenExcerpt({ text:line, recorded:true },10)?.point,line)
    for (const hidden of ['private','draft','partial','speakerReview','withdrawn'])
      assert.equal(spokenExcerpt({ text:line, recorded:true, [hidden]: true },40),undefined)
  }
  const mixed = '北库库存6箱，南库货物9斤'
  assert.notEqual(spokenExcerpt({ text:mixed, recorded:true },40)?.point,mixed)
})

test('identical values in different final records remain independent under an explicit revision', () => {
  for (const lines of [['侧厅容量为38人。','前厅容量为38人。'],['前厅容量为38人。','侧厅容量为38人。']]) {
    const notes=live([...lines,'侧厅容量更正为47人。'])
    const labels=notes.map(i=>i.n.label)
    assert.deepEqual(labels.sort(),['前厅容量为38人','侧厅容量为47人'].sort())
    assert.ok(!JSON.stringify(notes.map(i=>i.n)).includes('侧厅容量为38人'))
  }
})

test('mixed digit styles and compound prices stay together through the token sequence', () => {
  for (const literal of ['14元5角2分','三块六毛','3点五元','六点5元','十五块六','8元零2分',
    '－  35元','3千元','六元5角','9 元 5 角','18元/人']) {
    const shot = panel('收费是' + literal)
    assert.ok(shot.parts.includes(literal),literal)
    assert.ok(shot.amounts.every(x => x === literal))
    const stress = shot.parts[shot.anchor]
    if (/[\d零一二三四五六七八九十]/u.test(stress)) assert.equal(stress,literal)
  }
})

test('a restatement can have a single inline stress, while ranges retain separate evidence', () => {
  for (const [line,word] of [
    ['恒温要5秒，也就是说恒温要5秒','5秒'],
    ['花架单价是41元，41元','41元'],
    ['白班补贴是13元，白班补贴是13元','13元'],
    ['2021年至2022年西厂经费为6万元','6万元'],
  ]) {
    const shot = panel(line)
    assert.equal(shot.parts[shot.anchor],word)
    assert.equal(shot.amounts.length,0)
  }
  const conflict='入园费是16元，入园费是18元'
  assert.equal(pair(conflict), undefined)
  assert.equal(panel(conflict).amounts.length,0)
  assert.equal(panel(conflict).anchor,-1)
})

test('different scales do not change the editable slot and old evidence cannot reappear', () => {
  const line = '量杯容量是1.5升，量瓶容量是900毫升。'
  const before = live([line])
  assert.equal(before[0].n.label,line.slice(0,-1))
  for (const correction of ['量杯容量改为1.8升。','量瓶容量改为980毫升。','上面说错了。','请撤回上一句。']) {
    const after = live([line,correction])
    assert.ok(!after.some(x=>x.n.label===line.slice(0,-1)),correction)
  }
  const mixed = '装货用时45分钟，清点费用是60元。'
  assert.ok(!live([mixed]).some(x=>x.n.label===mixed.slice(0,-1)))
})

test('measurement context is still tied to the live speaker, slot and allowed source revision', () => {
  const phrase = '访客通道用时3分钟，货运通道用时145秒'
  const initial = {
    id: 'scales', speech: 'whisper-speakers', title: '现场讲解', writer: 'excerpt',
    sceneMode: 'auto', theme: 'ink', outline: [], records: [], sources: {}, page: 0,
  }
  const record = { recorded: true, text: phrase + '。', speaker: '主讲' }
  const shadow = createShadow(initial.id)
  shadow.sync([record], [], { begin: 0, end: 3 })
  const { outline, sources } = recordedExcerpt(initial, record, 0, shadow.rows)
  const session = { ...initial, records: [record], outline, sources }
  const original = projectStage(stageView(session), shadow)
  const shown = p => p.graph.branches.flatMap(b => b.groups.flatMap(g => g.items.map(i => i.text)))
  assert.ok(shown(original).includes(phrase))
  assert.notEqual(outline[0].points[0], phrase)
  const hide = (overrides, source = shadow, opts = {}) => {
    const p = projectStage(stageView({ ...session, ...overrides }), source, opts, original)
    assert.ok(!shown(p).includes(phrase))
  }
  for (const flag of ['corrected', 'summaryReview', 'hideNames']) hide({ [flag]: true })
  hide({ outline: [{ ...outline[0], points: ['讲者自定的主题'] }] })
  hide({ id: 'reopened' })
  hide({ records: [{ ...record, speaker: '第二位讲者' }] })
  hide({}, shadow, { hidden: true })
  const reopened = createShadow(initial.id)
  reopened.sync([record])
  hide({}, reopened)
  const denied = [{ ...record, private: true }]
  shadow.sync(denied)
  hide({ records: denied })
  shadow.sync([record])
  hide({})
})

test('a restatement with a changed noun, a rate or an opening price is not a new confirmed transaction', () => {
  for (const label of ['学员早餐18元，也就是说每人18元', '茶杯14元，也就是说杯子14元',
    '成人票22元起', '最低价格是7元', '取件费用每单9元', '收费为8元每小时', '小票合计12元左右']) {
    const shot = panel(label)
    assert.equal(pair(label),undefined,label)
    assert.deepEqual(shot.amounts,[],label)
    assert.equal(shot.featured,null,label)
  }
  assert.equal(pair('第一张年票22元，第二张年票22元')?.cells.length,2)
})
