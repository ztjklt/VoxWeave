import test from 'node:test'
import assert from 'node:assert/strict'
import { voiceLines, voiceMotionChange, voiceBeats, projectedMeasure, previousLine } from '../src/fieldVoice.js'
import { accentByVoice } from '../src/motion/cadence.js'

const measure = projectedMeasure()
function paint(text, options = {}) {
  const { width = 38, limit = 2, stress=0.9, draft=false, old, clipped=false } = options
  const change = voiceMotionChange(old && { serial:1, text:old },{ serial:1, text, final:!draft })
  const lines = voiceLines(text,width,limit,draft?change:undefined,measure)
  const words = accentByVoice(lines,change,stress,draft,clipped)
  const cells = voiceBeats(words,change,!draft).flat()
  const visible = cells.map(c => c.glyph).join('')
  assert.ok(text.replace(/\s+/gu,' ').endsWith(visible), text)
  assert.ok(words.visible.every(row=>measure(row.map(p=>p.word).join(''))<=width+1e-7),text)
  if (words.accent) assert.ok(words.visible.flat().includes(words.accent))
  const marked = cells.filter(c=>c.emphasis)
  const accent = marked.map(c=>c.glyph).join('')
  const amount = cells.filter(c=>c.emphasis==='amount').map(c=>c.glyph).join('')
  assert.ok(cells.every(c=>c.delay>=0&&c.delay<=128))
  if (marked.length) {
    assert.ok(['single','first'].includes(marked[0].edge))
    assert.ok(['single','last'].includes(marked.at(-1).edge))
  }
  return { amount,accent,visible,cells,marked,words }
}

test('a spoken measurement includes sign, decimal, prefix and unit as printed, on both the draft and final',()=>{
  for(const literal of [
    '26份','56张','1.45升','32毫升','90毫秒','2.65千克','0.2克','380厘米','3.12毫米',
    '45.22平方米','2.6平方公里','7吨','0.024立方米','−0.075°C','正48元','﹣22℃','+6分',
    '－８．５％','零点零六升','负九十元','正三十九元','零下5℃','18.4个百分点','2.68万人次',
    '€24.50','￥19.20','£ 4.15','-€5.60','120 kg','800 mL','4.8 kWh','8元6角2分','三块七毛',
  ]) for (const draft of [true,false]) {
    const text='样品的读数为'+literal+'。'
    const {amount,accent,visible,marked}=paint(text,{draft})
    assert.equal(visible,text)
    assert.equal(accent,literal,text)
    assert.equal(amount,literal,text)
    assert.ok(marked.every(c=>c.delay===marked[0].delay))
    if(draft)assert.ok(marked.every(c=>c.motion==='amount'))
  }
})

test('time windows keep both endpoints, without seizing the following, separate number',()=>{
  for(const interval of ['08:10至09:15','17:20–19:00','8点至10点','9时35分到10时10分']) {
    const source='维修时段是'+interval
    assert.equal(paint(source).amount,interval)
    assert.equal(paint(source+'，一共接待42人。').amount,'42人')
    for(const width of [4,6,8,10,16]){
      const a=paint(source,{width})
      assert.ok(!a.amount||a.amount===interval)
    }
  }
})

test('revision, identifier, quoted instruction and other safety constraints keep priority',()=>{
  for (const s of ['请勿公开这27份','听说回款是€39.20','如果生产了0.74吨','数量改口为25份',
    '设备型号为A13','版本是3.75','面板代号J-18','并不确定需要24毫升','“这批共有43张”']) {
    for (const draft of [false,true])assert.equal(paint(s,{draft}).amount,'',s)
  }
  const refusal = paint('送货并非12千克')
  assert.equal(refusal.accent,'并非12千克')
  assert.equal(refusal.amount,'')
  assert.ok(refusal.marked.every(c=>c.emphasis==='revision'))
  assert.equal(paint('费用是20欧元',{clipped:true}).accent,'')
  assert.equal(paint('录音机V8净重0.45公斤。').amount,'0.45公斤')
  assert.equal(paint('先关闭旧设备。').amount,'')
})

test('a correction does not replay unchanged glyphs or split the newly added unit',()=>{
  const {cells,amount,marked}=paint('🔧校验结果是0.88千克。',{draft:true,old:'🔧校验结果是0.89千克。'})
  assert.equal(amount,'0.88千克')
  assert.deepEqual(cells.filter(c=>c.motion).map(c=>c.glyph),['8'])
  assert.equal(marked[0].offset,Array.from('🔧校验结果是').length)
  const added=paint('库存总量为75千克',{draft:true,old:'库存总量为75'})
  assert.equal(added.accent,'75千克')
  assert.deepEqual(added.cells.filter(c=>c.motion).map(c=>c.glyph),['千','克'])
})

test('a narrow visible tail does not spotlight a fragment or replace a digit with a different spelling',()=>{
  for(const literal of ['−28.5°C','0.355千克','28.7平方米','＋37.52％','€114.90','4.5万人次']) {
    const text='👨‍👩‍👧‍👧奉上这次完整的口头测量结果，确认读数为'+literal
    for(const width of [5,6,7,9,12,14,20,25])for(const limit of [1,2]) {
      const entry=paint(text,{width,limit})
      assert.ok(!entry.amount||entry.amount===literal,JSON.stringify({literal,width,limit,amount:entry.amount}))
      if(entry.amount)assert.ok(entry.visible.includes(literal))
      const carried=previousLine(text,width,measure)
      assert.ok(text.endsWith(carried))
    }
  }
})

test('on mixed code and quantity lines, painting a unit does not redefine the selected lexical token',()=>{
  for (const [prefix,literal,anchor] of [
    ['设备型号 V6，现有','17台','17'],
    ['批号 R7，已交','38份','38'],
    ['版本 v2.5，净重','21克','21'],
    ['处理器序列号 T3，延迟为','86毫秒','86'],
  ]) {
    const s=paint(prefix+literal+'。',{draft:true})
    assert.equal(s.words.accent.word,anchor)
    assert.ok(s.words.visible.flat().includes(s.words.accent))
    assert.equal(s.amount,literal)
    assert.ok(s.marked.every(c=>c.motion==='amount'&&c.delay===s.marked[0].delay))
    assert.doesNotThrow(()=>JSON.stringify(s.words))
  }
})

test('an indefinite article stays in the text without acquiring an amount accent',()=>{
  for (const text of ['一件事','一张纸','一只猫','一本书','看到一台风扇','一套方案','需要一份资料']) {
    const s=paint(text)
    assert.equal(s.visible,text)
    assert.equal(s.amount,'',text)
  }
})

test('counter scales, complete periods, fractional prices and rates are stressed without a detached endpoint',()=>{
  for(const literal of ['八元零五分','六块七','八块五毛六','1元5角','9元/小时','2.5万件',
    '8.5万英镑','15至19公里','6～9毫米','2020年至2022年','12%到18%','−0.2至+0.8']) {
    const source='本次记录为'+literal+'。'
    const s=paint(source)
    assert.equal(s.visible,source)
    assert.equal(s.amount,literal)
  }
  assert.equal(paint('运送时间由17分钟增加到23分钟').amount,'23分钟')
})

test('a hyphen inside a stated range does not turn a positive endpoint into a loss',()=>{
  for (const literal of ['8-12厘米','4.5—8毫米','2.5℃至4℃','三点到五点','8元',
    '13元每小时','6 km/h','2.3米/秒','500毫升/人']) {
    const text = '本次记录为' + literal + '。'
    assert.equal(paint(text).amount, literal, text)
  }
  for(const text of ['一到五楼','版本号为V2.8','封条编号为F8-12','本周一到周三','本月中旬到周五']) {
    assert.equal(paint(text).amount,'',text)
  }
})

test('a metric prefix, an alphabetic code and a fraction are not standalone counts',()=>{
  for(const text of ['常用单位是千克','单位写成千米','需要三分之一','读取了四分之一']) {
    assert.equal(paint(text).amount,'',text)
  }
  const id=paint('新款R10本周上市')
  assert.ok(!id.amount.includes('本'),id.amount)
  for(const literal of ['九时十五分到十时三十分','十二点半至两点','二十点十分到二十点二十分',
    '9点20至10点30','五毛钱','3角钱','三千克','三千米','二点八至三点五升']) {
    const text='本次记录是'+literal+'。'
    assert.equal(paint(text).amount,literal,text)
  }
})
