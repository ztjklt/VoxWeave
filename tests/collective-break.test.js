import test from 'node:test'
import assert from 'node:assert/strict'
import { lettering } from '../src/motion/spread.js'
import { joinedBreaks, lineGroups } from '../src/motion/wordJoins.js'

test('范围词后拆成两个单字的短宾语在能放下时不腰斩', () => {
  for (const [subject,verb] of [
    ['所有书稿','搬上汽车'], ['全部柚果','拿去送人'], ['那壶香茗','倒进杯中'],
    ['这些声轨','分开处理'], ['那些图纸','装进纸箱'],
  ]) {
    const text = '她把刚收的' + subject + verb
    const g = { font: '', measureText(s) {
      return { width: (+this.font.split(' ')[1]?.slice(0,-2) || 48) * Array.from(s).length }
    } }
    for (const width of [240, 299, 360]) {
      const rows = lettering(g, text, verb, width, 287, 48, true)
      assert.ok(rows.every(row => row.width <= width))
      const lines = rows.map(row => row.letters.map(l => l.ch).join(''))
      assert.equal(lines.join(''), text)
      assert.ok(lines.some(line => line.includes(subject.slice(-2))), lines.join('/'))
      assert.equal(rows.flatMap(r => r.letters).filter(l => l.hot).map(l => l.ch).join(''), verb)
    }
  }
})

test('标点、介词、强制断点和极窄行不受组合影响', () => {
  const terms = ['这些','书','稿','分开处理']
  assert.deepEqual([...joinedBreaks(terms)], [1,2])
  assert.deepEqual(lineGroups(terms,6), [[0,1,2],[3]])
  assert.deepEqual(lineGroups(terms,6,2), [[0,1],[2],[3]])
  assert.deepEqual(lineGroups(terms,6,-1,2), [[0,1],[2],[3]])
  assert.deepEqual(lineGroups(terms,1), [[0],[1],[2],[3]])
  for (const words of [['所有','的','人'],['这些，','花','开'],['全部','书，','稿'],['把','爱','给'],['所有','都','有']]) {
    assert.deepEqual([...joinedBreaks(words)], [], words.join(''))
  }
})
