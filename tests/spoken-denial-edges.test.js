import test from 'node:test'
import assert from 'node:assert/strict'
import { denialLead, denialReply } from '../src/statementChecks.js'

test('否定前导只认明确的话语、判断或指令', () => {
  for (const text of ['我没说。', '管理员从未宣布，', '监测站否认', '我不认为', '服务员没有要求', '研究无法证明：'])
    assert.ok(denialLead(text), text)
  for (const text of ['我没说过吗', '他没说？', '值班员没有停工', '来源不明', '他不反对', '我无法否认',
    '我不否认', '如果他没说', '谁没说', '转述一句，我没说', '我没说停车', '我并不是没说',
    '有人说我没说', '他说我没说', '“我没说”', '是否应当反驳', '正门不是反对', '他还没决定要不要反对'])
    assert.equal(denialLead(text), false, text)
})

test('明确反指前文的驳斥，不能只取词头或误认问句', () => {
  for (const text of ['这个说法不成立。', '这个消息是假的', '这并不属实', '不过，这个结论是错的。', '这不是事实！'])
    assert.ok(denialReply(text), text)
  for (const text of ['这个说法不成立吗', '这不对称', '这是错的吗。', '这不是事实？', '这不是事实的全部',
    '这种判断不属实吗？', '这不对，我是问尺寸。', '他问这个说法不成立', '这个说法不成立的原因',
    '这是假的设想', '假如这个说法不成立', '这不是事实吧', '这是假的吗？'])
    assert.equal(denialReply(text), false, text)
})

test('反指同一条说法时识别两种语序，不丢掉指代对象', () => {
  for (const text of ['我不同意这个说法。', '我们并不接受这种判断', '这个结论我不同意', '这是假消息。'])
    assert.equal(denialReply(text), true, text)
  for (const text of ['我不同意', '我不同意这个说法吗？', '我不同意这', '我们不同意改门票价格', '这个结论我不同意吗'])
    assert.equal(denialReply(text), false, text)
})
