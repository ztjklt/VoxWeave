import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField } from '../src/fieldLayout.js'
import { spokenExcerpt } from '../src/spokenExcerpt.js'

function display(final) {
  const stream = streamProjector('whisper-speakers')
  const { graph } = stream.advance({ id: 't1', final, at: 0, to: 3, time: 3500, speaker: 1 })
  const items = graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
  const world = layoutField(graph, { simpleMotion: true })
  return { items: items.map(p => p.text), label: world.byId.get(world.activeId)?.label }
}

test('一次定稿的范围和紧接的结果仍引用同一份原话', () => {
  for (const words of [
    '这趟车一共停靠12座小站。比如海边的小镇就在其中',
    '每小时通报2次路况。那些小巷我们也能及时绕开',
    '工地调来了两台吊车。这下钢梁能抬上去了',
    '每月检查6个闸门。底下那道也能查到锈点',
    '每周走访8户人家。哪怕只有老人也能收到菜',
  ]) {
    const result = display(words + '。')
    assert.deepEqual(result.items, [words])
    assert.equal(result.label, words)
  }
})

test('范围后接改口、问句、不同主题、引述、未完句或另一笔钱均不新增合并', () => {
  for (const words of [
    '每周开会4次。别的学校开始放假了',
    '每季度开3场会。据说外部人员也能列席',
    '每隔10秒测量一次。就连误报都不能排除吗？',
    '每月核算9项税款。下面举个错误的例子',
    '另外两箱还在路上。连破损的也都',
    '每周日报5份。这种说法不对，撤回上一句',
    '仓库每天发7件货。其中运费是39.8元',
  ]) assert.equal(display(words + '。').items.includes(words), false, words)
})

test('公开范围不能和私密后句进入同一要点，也不能拼接别人的下一条', () => {
  const text = '每周外出3次。不要把这一段讲给别人听。'
  assert.deepEqual(display(text).items, [])
  const first = { text: '我们改了三趟车。', recorded: true, speaker: '甲' }
  const next = { text: '于是所有人都赶上了。', recorded: true, speaker: '乙' }
  assert.ok(!spokenExcerpt(next, 40, [first, next], 1)?.point?.includes('趟车'))
  const big = { text: '我们登记了3间做试验的休息室。连负责打扫大楼的叔叔阿姨也能用自己的手机来预约这些房间了。', recorded: true }
  const result = spokenExcerpt(big, 40, [big], 0)
  assert.ok(!result || (Array.from(result.point).length <= 40 && big.text.includes(result.point)))
})
