import assert from 'node:assert/strict'
import test from 'node:test'
import { surveyNotes } from '../src/engine/surveyNotes.js'

// The three finals from the Mac recording at 382877, 387709 and 451066 ms.
const water = '这个地区上面我们就评估过当时是有八条原生态的河涌'
const trees = '大概一千多亩的红树上面生态价值挺好的'
const survivors = '发现还是剩下一点点东西可以保护的上面还有三条原生态的河涌还活着然后沿岸有300多亩的红树也还行而且我们把刚才说的法规上面'
const inventory = ['八条原生态的河涌', '大概一千多亩的红树']
const remaining = ['还有三条原生态的河涌还活着', '沿岸有300多亩的红树也还行']

test('现场原状的两段定稿可独立或连续摘录，数字和约数照录', () => {
  assert.deepEqual(surveyNotes(water), { label: '湿地原状', points: [inventory[0]] })
  assert.deepEqual(surveyNotes(trees), { label: '湿地原状', points: [inventory[1]] })
  for (const join of ['', '，', '。\n']) {
    assert.deepEqual(surveyNotes(water + join + trees), { label: '湿地原状', points: inventory })
  }
  const other = '当时有大约十二条原生态河涌，两岸有约1,200多亩的红树林。'
  assert.deepEqual(surveyNotes(other), { label: '湿地原状', points: ['大约十二条原生态河涌', '两岸有约1,200多亩的红树林'] })
})

test('现场幸存描述保留位置、谓语和多字，不解释为修复完成', () => {
  for (const source of [survivors, remaining.join('。\n'), '我们赶紧去到那个地方做考察。' + survivors]) {
    assert.deepEqual(surveyNotes(source), { label: '湿地幸存', points: remaining })
  }
  const one = '岸边大概有二十多亩红树也还在'
  assert.deepEqual(surveyNotes(one), { label: '湿地幸存', points: [one] })
})

test('整段的提问、转述、假设、计划与改口均约束摘录，跨行也一样', () => {
  for (const source of [
    water + '吗？', water + '，对吧', trees + '到底有多少', '如果是这样，\n' + water,
    '会上有人提到。' + water, '同事告诉我\n' + survivors, '他们答应以后会有' + inventory[1],
    survivors + '\n刚才说错了，不是三条', water + '。下一批能补种吗？', '没有' + inventory[1],
    water + '，这只是规划目标', water + '，只是效果图里的数字', '请勿上屏。' + trees,
  ]) assert.equal(surveyNotes(source), undefined, source)
})

test('不混合项目、时间状态和范围，受损与修复交回常规整理', () => {
  for (const source of [
    water + '\n另一片湿地沿岸有300多亩的红树也还行', water + '。东山口有' + inventory[1],
    water + remaining[1], water + trees + '后来已经推平了', trees.replace('上面生态价值挺好的', '给砍了'),
    '恢复后，' + remaining[0], remaining[1] + '，补种已经完成', remaining[1] + '，其中只有一小片还活着',
    '三条到五条原生态的河涌还活着', '0.8条原生态的河涌', '一千千万亩红树还在',
    '沿岸有300多亩的红树', water + '，还有四条原生态的河涌', null, '',
  ]) assert.equal(surveyNotes(source), undefined, source)
})
