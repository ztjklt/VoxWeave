import test from 'node:test'
import assert from 'node:assert/strict'
import { pictureFor } from '../src/motion/album.js'
import { streamProjector } from '../scripts/motion/live/projector.js'

function published(text) {
  const { graph } = streamProjector('whisper').advance({ id: 1, time: 900, at: 0, to: 0.9, final: text })
  const item = graph.branches.flatMap(b => b.groups.flatMap(g => g.items)).find(x => x.id === graph.activeId)
  assert.ok(item?.text && text.includes(item.text))
  return item.performance?.picture
}

test('抽象量的高低与趋势不提供账页证据，日期、比率和非货币数量也不能代替金额', () => {
  for (const text of [
    '每件成本更低。', '维护成本增加。', '通行费用下降。', '这次定价较高。',
    '仓库的价格偏高。', '印制预算更少。', '项目成本下降12%。', '2026年预算下调。',
    '维护成本低了三成。', '价格变动。', '成本下降后能多放两块板。', '这两元件的成本低。',
  ]) {
    assert.notEqual(pictureFor(text)?.picture, 'ledger')
    assert.notEqual(published(text), 'ledger')
  }
})

test('明确的金额或实体账本保留原来的配图能力', () => {
  for (const text of [
    '人工成本是42元。', '每人费用为三十六元。', '请看账本上的记录。', '价格高了两元。',
    '本月预算共五百块钱。', '新定价为￥39。', '合计成本为35.6美元。',
  ]) assert.equal(pictureFor(text)?.picture, 'ledger')
})
