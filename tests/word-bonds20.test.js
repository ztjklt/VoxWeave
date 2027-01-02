import test from 'node:test'
import assert from 'node:assert/strict'
import { lineGroups } from '../src/motion/wordJoins.js'

function groups(words, room, turn = -1, pause) {
  const ids = lineGroups(Object.freeze(words), room, turn, pause)
  const runs = ids.map(g => g.map(i => words[i]).join(''))
  assert.deepEqual(ids.flat(), words.map((_,i) => i))
  assert.equal(runs.join(''), words.join(''))
  for (const edge of [turn,pause])
    if (edge > 0 && edge < words.length) assert.ok(ids.some(g => g[0] === edge))
  ids.forEach((g,i) => {
    const width = Array.from(runs[i]).reduce((sum,ch) => sum + (ch.codePointAt(0)<128 ? 64 : 100),0)
    assert.ok(g.length === 1 || width <= room*100 + 1e-6, runs.join('/'))
  })
  return runs
}

test('地理、陶艺、声学与观测术语沿用分词器提供的原位', () => {
  const segmenter = new Intl.Segmenter('zh-CN', {granularity:'word'})
  for (const [text,phrases] of [
    ['考察队在青岚谷记录岩层',['青岚谷','记录岩层']],
    ['我们路过雾岚古镇去看落日',['雾岚古镇','看落日']],
    ['工匠先打磨陶坯再描花纹',['打磨陶坯']],
    ['夜航员重新校准陀螺仪',['校准陀螺仪']],
    ['实验室测量了12.5 kHz的脉冲',['12.5 kHz']],
    ['天文台准备用UV-B探头记录星光',['UV-B探头','记录星光']],
  ]) {
    const words = Array.from(segmenter.segment(text), s => s.segment)
    const runs = groups(words,8)
    for (const phrase of phrases) assert.ok(runs.some(s => s.includes(phrase)),runs.join('/'))
  }
})

test('窄卡先放开动宾，留出两行能放下的原词边界', () => {
  const words = ['上午','先','测量','水温','再','休息']
  assert.ok(groups(words,7).includes('测量水温'))
  const narrow = groups(words,5)
  assert.equal(narrow.slice(0,narrow.indexOf('水温')).join(''),'上午先测量')
  assert.ok(groups(['去','看','青','岚','谷'],3).includes('青岚谷'))
  assert.ok(groups(['UV','-','B','探','头'],4.56).includes('UV-B探头'))
  assert.deepEqual(groups(['UV','-','B','探','头'],3),['UV-B','探头'])
})

test('标点、转折、连读与显式换行保留逐词索引', () => {
  const words = ['试','一','试','，','没','想','到','还','能','用']
  assert.deepEqual(groups(words,6,4).slice(0,2),['试一试，','没想到'])
  assert.ok(groups(['读','《','云','岫','集','》','。'],6).includes('《云岫集》。'))
  assert.ok(groups(['他','把','手','举','起来'],5).some(s => s.includes('举起来')))
  assert.ok(groups(['同伴','一步','一步','往前走'],6).includes('一步一步'))
  for (const parts of [words,['🪶','𠮷','野','，','A','-','9','探','头','。'],['看','月','亮','但','是','天','黑','了'],
    ['等','🔍',' ','Echo','\u00a0','Bay','，','再','来'], ['x'.repeat(170),'，','答','案']]) {
    for (const room of [0,1,1.25,2.559,3,4.6,7,12])
      for (let i=1; i<parts.length; i++) groups(parts,room,i,parts.length-i)
  }
})

test('无分词能力时仍保留型号、空白和短语，临界窄幅不向上取整', t => {
  t.mock.property(Intl,'Segmenter',undefined)
  assert.deepEqual(groups(['A','-','12'],2.56),['A-12'])
  assert.ok(groups(['A','-','12'],2.559).length > 1)
  assert.deepEqual(groups(['3D',' ','打印','机'],5),['3D 打印机'])
  assert.deepEqual(groups(['L2','\u00a0','雷达'],4.28),['L2\u00a0雷达'])
  assert.deepEqual(groups(['L2','\u00a0','雷达'],4),['L2\u00a0','雷达'])
  assert.ok(groups([...'我们去看青岚谷'],6).includes('看青岚谷'))
  assert.ok(groups([...'大家试一试，没想到会发光'],7).includes('没想到'))
})
