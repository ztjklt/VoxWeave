import test from 'node:test'
import assert from 'node:assert/strict'
import { spokenPair, timeClause } from '../src/spokenPair.js'
import { spokenExcerpt } from '../src/spokenExcerpt.js'
import { appendExcerpt } from '../src/corrections.js'
import { fieldTextLimits } from '../src/outlineText.js'

const turns = [
  '新地图还没印好，游客倒是已经到了',
  '书签没有丢，反而是书不见了',
  '小麦并没受冻，田埂却冻裂了',
  '小车没能赶上渡轮，反倒遇见了老同学',
  'CD机还没修好，唱片倒是送回来了',
  '自行车没有坏，链条却掉了',
  '灯塔的光更强了，雾里反而看不清楚',
  '我们还没来得及下水，救生衣反倒破了',
  '新风机转速提高，噪声反而降低',
  '设计稿通过了，施工却得重新排期',
]

test('两侧都能放下时保留同一原句的反差，逐字连续且不改变原话', () => {
  for (const words of turns) {
    for (const text of [words + '。', words.replace('，', ',')]) {
      const record = { text, final: true, recorded: true }
      const result = appendExcerpt([], {}, record, 0, [record])
      assert.deepEqual(result.outline.flatMap(b => b.points), [text.replace(/。$/u, '')])
      assert.equal(record.text, text)
      const brief = spokenExcerpt(record, 10, [record], 0)
      assert.ok(!brief || (Array.from(brief.point).length <= 10 && text.includes(brief.point)))
    }
  }
})

test('不把别人的转述、动词里的却、倒和多笔明细当成直接转折', () => {
  for (const text of [
    '他们说毛衣没到，后来反而改了日期',
    '我听说港口关了，码头却仍能卸货',
    '这里还是空地，推倒是另一件事',
    '今天气温很低，金属冷却速度很快',
    '周围特别安静，大家望而却步',
    '昨晚很热闹，有人忘却了时间',
    '第一笔多了三元，第二笔却少了两元',
    '发言还没结束，反倒是他在转述',
  ]) assert.equal(spokenPair(...text.split('，')), false, text)
})

test('句中有冷却但本来就是时间先后的组合仍按时间保留', () => {
  const pair = ['餐点已经做好', '等食物冷却就能包装']
  assert.equal(timeClause(...pair), true)
  assert.equal(spokenPair(...pair), true)
})

test('不拿临时、私密或已撤回的单句拼接，不从上一条跨人借前提', () => {
  for (const status of [{ private: true }, { draft: true }, { final: false },
    { partial: true }, { speakerReview: true }, { withdrawn: true }]) {
    const row = { text: turns[0], recorded: true, ...status }
    assert.equal(spokenExcerpt(row, fieldTextLimits.point, [row], 0), undefined)
  }
  const rows = turns[0].split('，').map((text, i) => ({ text, recorded: true, speaker: String(i + 1) }))
  const later = spokenExcerpt(rows[1], fieldTextLimits.point, rows, 1)
  assert.ok(!later || rows[1].text.includes(later.point))
})
