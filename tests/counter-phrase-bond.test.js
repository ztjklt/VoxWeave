import test from 'node:test'
import assert from 'node:assert/strict'
import { passageWords } from '../src/motion/passageWords.js'
import { joinedBreaks, lineGroups } from '../src/motion/wordJoins.js'

test('独立助词与单字修饰语不推断量词宾语，完整词段仍保护名词', () => {
  for (const parts of [['换','了','个','大','邮箱'], ['准备','了','个','新','背包'], ['楼下','的','面','包店']]) {
    assert.deepEqual([...joinedBreaks(parts)], [])
    assert.ok(lineGroups(parts,3).some(g => g.includes(parts.length-2) && g.includes(parts.length-1)))
  }
  for (const parts of [['换了','个','大','邮箱'], ['买','了','件','旧','外套'], ['门口','的','纸','灯笼'], ['仓库','的','封','师傅'], ['那件','旧','外套']])
    assert.deepEqual([...joinedBreaks(parts)], [parts.length-1])
})

test('窄行按原位排字，换行和转折可拆开名词与量词宾语', () => {
  for (const [text,accent] of [['换了个大邮箱','邮箱'], ['她放了颗糖。','糖']]) {
    const printed = passageWords(text,accent)
    const words = Object.freeze(printed.map(p => p.text))
    let row = ''
    const rows = []
    const groups = lineGroups(words,3)
    assert.deepEqual(groups.flat(),words.map((_,i) => i))
    for (const group of groups) {
      const run = group.map(i => words[i]).join('')
      assert.ok(run.length <= 3)
      if (row.length + run.length > 3) { rows.push(row); row = '' }
      row += run
    }
    assert.deepEqual([...rows,row],[text.slice(0,3),text.slice(3)])
    const letters = groups.flat().flatMap(i => printed[i].letters)
    assert.equal(letters.filter(l => l.hot).map(l => l.ch).join(''),accent)
  }
  for (const parts of [['那件','旧','外套'], ['放了','颗','糖。']])
    for (const args of [[2], [6,2], [6,-1,2]])
      assert.deepEqual(lineGroups(parts,...args), [[0],[1],[2]])
})
