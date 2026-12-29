import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldIllustrations } from '../src/fieldIllustrations.js'
const panel = (label, extra = {}) => ({ id: 'a', owner: 'topic', inside: 'section',
  kind: 'note', label, panel: true, w: 486, ...extra })
const get = (text, extra) => fieldIllustrations([panel(text, extra)]).get('a')
test('具体协商场景和一般讨论同义时，主画用明确场景，单独的工具仍可入画', () => {
  // A route is a concrete object. It keeps priority over both group portraits.
  assert.deepEqual(get('听证会上讨论了公交线路'), { kind: 'route' })
  for (const line of ['听证会上讨论了公共服务', '社区协商的议程里有讨论', '他们正在讨论座谈会的安排']) {
    assert.deepEqual(get(line), { landscape: 'meeting' }, line)
  }
  for (const line of ['教室里开会', '市民在讨论修复方案', '团队召开圆桌会']) {
    assert.equal(get(line)?.kind, 'circle', line)
  }
  assert.equal(get('听证会上发放了试管')?.kind, 'lab')
})
test('配图优先级不能绕过原件、撤回、否定和说话人复核', () => {
  const row = '社区协商会议正在讨论'
  assert.deepEqual(get(row), { landscape: 'meeting' })
  for (const state of [{ image: 'original.png' }, { mark: {} }, { w: 450 }, { private: true },
    { withdrawn: true }, { partial: true }, { final: false }, { speakerReview: true }, { role: 'question' }])
    assert.equal(get(row, state), undefined)
  for (const line of ['社区协商并没有开会', '听证会是否讨论过？', '讨论和座谈会并列'])
    assert.equal(get(line), undefined, line)
  const map = fieldIllustrations([panel('听证会上讨论公共空间'), panel(row, { id: 'b' }),
    panel(row, { id: 'c', inside: 'return' })])
  assert.deepEqual([...map.keys()], ['a', 'c'])
})

test('动作与参与者分开，互不相关的两个对象仍保留先提到的那个', () => {
  for (const line of ['团队已经主持了本次研讨会', '合作伙伴出席会议', '团队召开了例会'])
    assert.deepEqual(get(line), { kind: 'circle' }, line)
  for (const line of ['团队', '团队，参加会议', '团队的分工', '团队、会议纪要', '合作伙伴主持会议记录的校对'])
    assert.deepEqual(get(line), { kind: 'team' }, line)
  for (const line of ['团队暂缓召开例会', '团队不参加研讨会', '团队主持讨论吗？'])
    assert.equal(get(line), undefined, line)
})
