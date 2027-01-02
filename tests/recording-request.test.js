import test from 'node:test'
import assert from 'node:assert/strict'
import { noRecord, privateWithdrawal } from '../src/withdrawal.js'
import { isPrivate } from '../src/meetingGraph.js'
import { privateTurn } from '../server/topicEvents.js'
import { restrictedReading } from '../server/speechPrivacy.js'
import { publicRow } from '../server/asrContext.js'
import { projectionPolicy } from '../src/stageRelations.js'

const examples = [
  ['当句或后续发言明确禁记', true, [
    '别记。', '请 不 要 记 了！', '刚刚那句话，先别记啊。', '下一段请勿记。',
    '请别记这几句话。', '这个不用记了。', '我接下来讲的这部分不要记下来。',
    '不要把刚才这段话记进去。', '请不要记入会议纪要。', '这条先别记，可以吗？',
    '这部分别记，后面接着讲。', '这段先不要记到笔记里。',
  ]],
  ['改口或引述结束后明确禁记，不能被其他分句抵消', true, [
    '可以记。等等，我改口，这一句不要记。', '刚才说错了，这条请别记，重新来。',
    '他说了“可以记”，但我这段先别记。', '我说的不是例子，这句别记。',
    '先别记，等核实后再说。', '请不要记；更正一下，我们换个说法。',
    '“别记”是个例子。不过我接下来说的不要记。', '不是要你记，是让你别记。',
  ]],
  ['已有强禁记和独立隐私线索不受新边界影响', true, [
    '请 不 要 记 录 这句话。', '别记录后面的发言。', '请勿记录。', 'Off the record, please.',
  ]],
  ['明确引述、转述、举例或假设', false, [
    '原文写着“这一段别记”，这里用了祈使句。', '她说：“先停一下，这段不要记。”',
    '他刚才说，这一句别记。', '同事让我转述：这几句不要记。', '她让我别记。',
    '有人说这句话不要记。', '举个例子，别记这段。', '如果对方说不要记，应该如何回答？',
    '他说「别记」是角色的台词。', '我们讨论的是“不要记”这三个字。',
    '刚才那段别记，是他的原话。', '假设用户说，这句不要记，下一步怎么办？',
  ]],
  ['否定指令、选择问句及反问', false, [
    '我没有说这段不要记。', '我并不是让你别记。', '并非这句不要记。', '这段不是不要记，是要记。',
    '这一段要不要记？', '这是让你别记吗？', '不可以不记。', '谁说这句不要记？',
  ]],
  ['记忆、提醒、记法、分开记录均为普通表达', false, [
    '你还记得这段吗？', '不要记得太死。', '别记错了次序。', '不用记住每个符号。',
    '不要记仇。', '别记挂我们。', '别记在心上。', '不要记成昨天的数。', '请不要记混。',
    '大家别忘记带笔。', '你们分别记。', '别记性太差了。', '请记下这句话。', '这段要记下来。',
  ]],
]
for (const [group, expected, phrases] of examples) {
  test(group, () => {
    const mismatches = []
    for (const text of phrases) {
      const actual = [noRecord.test(text), privateTurn(text), isPrivate(text), restrictedReading(text), !publicRow({ text })]
      if (actual.some(value => value !== expected)) mismatches.push({ text, actual })
    }
    assert.deepEqual(mismatches, [])
  })
}

test('单独禁记不撤前句；明确撤回与禁记并用时原授权也要撤', () => {
  for (const text of ['这句话不要记。', '先别记上一句。', '他举例说“撤回上一句，请别记”。'])
    assert.equal(privateWithdrawal({ text, private: true }), false)
  for (const text of ['撤回上一句，请别记。', '撤回上一句，不要记录。']) {
    assert.equal(privateWithdrawal({ text, private: true }), true)
    assert.equal(privateWithdrawal({ text, private: true, partial: true }), false)
  }
})

test('转述不豁免同一行的其他公开限制', () => {
  const text = '他在解释“这一句不要记”的意思。后面是保密的。'
  assert.equal(noRecord.test(text), false)
  assert.equal(restrictedReading(text), true)
  assert.equal(publicRow({ text }), false)
})

test('谈到他人原话，禁记要求本身仍由讲者发出', () => {
  for (const text of [
    '这句原话先别记。', '刚才的例句不要记下来。', '他说“可以记”但我接下来的话别记。',
    '不要记我刚才说的。', '请别将这些内容记到会议纪要里。', '刚才那个不是重点先别记。',
    '这件事很重要别记。', '能不能请你别记这段内容？',
    '刚才他说的那句话先别记。', '下面我要转述的内容不要记。', '他举的例子先别记。',
  ]) {
    assert.equal(noRecord.test(text), true, text)
    assert.equal(publicRow({ text }), false, text)
  }
})

test('记录与否的选择、转述对象及跨停顿否定', () => {
  for (const text of [
    '这段用不用记？', '这些需不需要记？', '她告诉我不要记。', '他提醒我，这句别记。',
    '我不是说，这段不要记。', '我没有要求你，这句别记。', '原话是这句别记。',
    '这段是说要不要记？', '他问我这一段别记行吗？',
    '他转述说这一句别记。', '她说的是“下段不要记”。',
  ]) {
    assert.equal(restrictedReading(text), false, text)
    assert.equal(publicRow({ text }), true, text)
  }
})

test('引号不破坏原来对白名单以外姓名、强禁记和敏感词的规范化检查', () => {
  const { safe } = projectionPolicy({ records: [{ speaker: '甲乙丙' }], outline: [] })
  for (const text of ['甲“乙”丙', '保“密”内容', '不“要”记 录', 'Do not record this.'])
    assert.equal(safe(text), false, text)
  assert.equal(safe('她说：“这段别记。”'), true)
})
