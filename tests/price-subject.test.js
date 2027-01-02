import { test } from 'node:test'
import assert from 'node:assert/strict'
import { inlinePriceDetail, motionFocus, motionPoint } from '../src/motionScore.js'

const branch = { id: 'r', label: '支出', kind: 'core' }
const point = (id, label, extras) => ({
  id, label, text:label, kind:'note', panel:true, compact:true, owner:'r', role:'claim', ...extras,
})
function project(amount, text, ctx = {}) {
  const previous = point('a', '昨天付了' + amount, ctx.previous)
  const current = point('b', text, ctx.current)
  const nodes = [branch, previous, current]
  const world = { nodes, activeId:'b', byId:new Map(nodes.map(n => [n.id,n])), narration:true }
  return {
    earlier:motionPoint(previous, branch), isolated:motionPoint(current, branch),
    linked:inlinePriceDetail(world,current,previous), shot:motionFocus(world),
  }
}

test('a repeating price remains verbatim while the spoken object or use gets the underline', () => {
  for (const [price, label, target] of [
    ['48元','一盒48元的彩色粉笔','彩色粉笔'],
    ['46块','一个46块的金属杯架','金属杯架'],
    ['19.9元','一本19.9元的日历。','日历'],
    ['一百元','那一件一百元的防风外套','防风外套'],
    ['8元','一双8元的手套！','手套'],
    ['26块钱','这笔26块钱是送货费','送货费'],
    ['29元','这29元用于寄包裹','寄包裹'],
    ['42元','这42元是修理的钱','修理'],
    ['161元','那161元用来买水壶','水壶'],
  ]) {
    const { linked, shot, earlier } = project(price, label)
    assert.equal(earlier.featured,price,label)
    assert.equal(linked,true,label)
    assert.equal(shot.featured,null,label)
    assert.equal(shot.parts.join(''),label)
    assert.ok(shot.parts.includes(price),label)
    assert.equal(shot.parts[shot.anchor],target,label)
  }
})

test('an unrelated earlier card does not change the current sentence or add associations', () => {
  for (const previous of [
    { speaker:2 }, { public:false }, { owner:'other' }, { review:true }, { hidden:true },
    { private:true }, { label:'我们已经退了票' }, { label:'前三次都是这个价格' },
    { detail:'也许是十元' }, { label:'花了14块' },
  ]) {
    const result = project('14元','一张14元的车票',{previous})
    assert.equal(result.linked,false,JSON.stringify(previous))
    assert.deepEqual(result.shot,result.isolated)
  }
})

test('retain emphasis on a new expense, comparisons, and ambiguous or qualified statements', () => {
  for (const text of [
    '我还买了一个23元的背包','第二笔也付了23元','那23元是另一笔尾款',
    '第一箱23元的橙子','这23元是新订单的费用','一个23元的包和一件23元的衣服',
    '一张23元左右的票','一本大约23元的讲义','这23元不是工费','一张23元的票吗？',
  ]) {
    const result = project('23元',text)
    assert.equal(result.linked,false,text)
    assert.deepEqual(result.shot,result.isolated,text)
  }
})

test('leave the entire item and its punctuation legible, including a noun beginning with 买', () => {
  for (const [label,target] of [
    ['一个20元的买菜篮','买菜篮'],
    ['一本20元的买卖指南','买卖指南'],
    ['这20元是买午餐用的','午餐'],
    ['那笔20元是买菜车的运费','买菜车的运费'],
    ['一面20元的方形梳妆镜。','方形梳妆镜'],
    ['一张20元的手绘地图！','手绘地图'],
    ['这20元指的是保管费','保管费'],
  ]) {
    const {linked,shot}=project('20元',label)
    assert.equal(linked,true,label)
    assert.equal(shot.parts.join(''),label)
    assert.equal(shot.parts[shot.anchor],target,label)
  }
})

test('no second title or numeric underline when the purpose cannot fit as one short phrase', () => {
  for (const label of ['一个20元的双层折叠防风收纳箱','这20元是这周往返公园的停车费']) {
    const {linked,shot}=project('20元',label)
    assert.ok(linked,label)
    assert.equal(shot.parts.join(''),label)
    assert.equal(shot.featured,null)
    assert.equal(shot.anchor,-1)
  }
})
