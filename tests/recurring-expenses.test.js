import test from 'node:test'
import assert from 'node:assert/strict'
import { pictureFor } from '../src/motion/album.js'

test('实际的日常收支允许无数字示意，词和偏移仍指向本句', () => {
  for (const [text, word] of [
    ['我们家的日常支出增加了。', '支出'],
    ['每周开支已经记下来了。', '开支'],
    ['生活开支变多了。', '开支'],
    ['本月的支出减少了。', '支出'],
    ['家里的开支已经结清了。', '开支'],
    ['今天的日常开支都已记下。', '开支'],
  ]) {
    const x = pictureFor(text)
    assert.equal(x?.picture, 'ledger', text)
    assert.equal(x?.word, word, text)
    assert.equal(x.index, text.indexOf(word))
  }
})

test('未发生、比率、金额不相干和不确定的描述都不能生成账页', () => {
  for (const text of [
    '采购成本降低了。', '日常成本变少了。', '每周价格下降了。', '上月的计划预算减少了。',
    '印刷开支下降了。', '生活开支怎么写。', '家庭支出和收入的比例减少了。',
    '家庭支出模型变多了。', '日常开支降低了15%。', '本周支出减少了两成。',
    '如果本月支出减少了，才能扩建。', '听说本周的支出减少了。', '下一季度的支出可能减少了。',
    '我们计划每周开支减少。', '本周支出增长率变小了。', '每月开支待核。', '费用降低了，另一件物品五十元。',
    '家庭开支减少了这句话不属实。', '别画每周支出。', '不公开，生活开支变多了。', '每周支出增加了吗？',
  ]) assert.notEqual(pictureFor(text)?.picture, 'ledger', text)
})

test('推测、比率或仅说词义时，不暗示支出已经发生', () => {
  for (const text of [
    '也许日常支出变少了。', '这是一种假设，家庭开支减少了。', '往后每个月的开支变少了。',
    '我不认为生活开支真的增加了。', '假定本周支出增加了。', '应当是生活开支增加了。',
    '据传每周支出变少了。', '本月支出增加了百分之六。', '不知道每月的开支变少了没有。',
  ]) assert.notEqual(pictureFor(text)?.picture, 'ledger', text)
})
