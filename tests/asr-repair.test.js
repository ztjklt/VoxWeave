import test from 'node:test'
import assert from 'node:assert/strict'
import { detectRepair } from '../server/asrRepair.js'

test('口误识别：主宾互换重复标记为自我修正', () => {
  assert.deepEqual(detectRepair('中方敦促美方', ['美方敦促中方']), {
    selfCorrection: true,
    reason: '主宾顺序互换重复',
  })
})

test('口误识别：相邻完全重复与重复起句标记为起句重试', () => {
  assert.deepEqual(detectRepair('我们再看两个场地', ['我们再看两个场地']), {
    falseStart: true,
    reason: '与上句完全重复',
  })
  assert.deepEqual(detectRepair('我们再看两个场地和展台', ['我们再看两个场地']), {
    falseStart: true,
    reason: '相邻两句重复起句',
  })
  assert.equal(detectRepair('读者从南门入场，读者从南门入场，沿着花园小径。').falseStart, true)
})

test('口误识别：修正词配合重复内容才触发，不误伤普通否定', () => {
  assert.equal(
    detectRepair('不对，应该说读者从南门入场', ['读者从南门入场，沿着花园小径']).selfCorrection,
    true,
  )
  assert.equal(detectRepair('这个方案不是最便宜的，但比较稳妥', ['再看另一个场地']), null)
})

test('口误识别：正常连续发言不误标且只给标记不改字', () => {
  const lines = [
    '今年的春日书展,我们再看两个场地。',
    '读者从南门入场,沿着花园小径,走到惠本区。',
    '再说说甲管,扣掉设备区,可用座位只有260个。',
  ]
  const seen = []
  for (const line of lines) {
    assert.equal(detectRepair(line, seen), null, line)
    seen.push(line)
  }
  assert.deepEqual(seen, lines)
})
