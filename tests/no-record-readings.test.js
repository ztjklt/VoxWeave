import assert from 'node:assert/strict'
import test from 'node:test'
import { noRecordInReadings } from '../src/withdrawal.js'

const other = '本段需要同事核对'
for (const line of ['这一段先别记', '不要记下来', '请不要帮我记进会议纪要', '刚才那句不用记']) {
  test('one private alternative vetoes both candidates · ' + line, () => {
    for (const gap of ['\n', '\r\n', '\r']) {
      assert.equal(noRecordInReadings(line + gap + other), true)
      assert.equal(noRecordInReadings(other + gap + line), true)
    }
  })
}

test('do not remove a full instruction split across lines', () => {
  for (const text of ['不要记\n录本段', '这段请不要\n记下来', 'do not\nrecord', 'off the record', '别记录'])
    assert.equal(noRecordInReadings(text), true)
})

test('separate readings do not infer a request from ordinary speech or reported examples', () => {
  for (const text of ['别记错时间', '请记下来', '他刚才说别记了', '记得带伞', '这个例句是“先别记”', '我没有说不要记'])
    assert.equal(noRecordInReadings(text + '\n' + other), false)
  assert.equal(noRecordInReadings(undefined), false)
  assert.equal(noRecordInReadings(''), false)
})
