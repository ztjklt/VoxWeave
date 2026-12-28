import assert from 'node:assert/strict'
import test from 'node:test'
import { publicNotice } from '../src/engine/publicNotice.js'

const previous = {
  speaker: '发言人3', at: '05:28', to: '05:32', recorded: true,
  text: '就是法律规定里面公众参与的时间点',
}
const row = {
  speaker: '发言人3', at: '05:32', to: '05:43', recorded: true,
  text: '在这个时间点部门是必须把他相关的文件、地图、数据公开而且得邀请公众去给意见他也一定会回馈',
}

test('第十三版的相邻定稿以时间点为限，每个要点都是本句的连续原话', () => {
  const note = publicNotice(row, previous)
  assert.deepEqual(note, {
    label: '公众参与时间点',
    points: [
      '在这个时间点部门是必须把他相关的文件、地图、数据公开',
      '而且得邀请公众去给意见',
      '他也一定会回馈',
    ],
  })
  assert.ok(note.points.every(p => row.text.includes(p)))
})

test('允许等义的义务、公开语序和并列材料，未提反馈时只摘两点', () => {
  const text = '在这一时间节点，有关部门应当公布相关的数据、文件和地图，并征求公众的意见。'
  assert.deepEqual(publicNotice({ ...row, text }, { ...previous, text: '这就是法律规定的公众参与时间节点。' }), {
    label: '公众参与时间点',
    points: ['在这一时间节点，有关部门应当公布相关的数据、文件和地图', '并征求公众的意见'],
  })
})

test('缺失义务、时间、任一项材料或邀请意见，或夹带其他议题时交回普通摘录', () => {
  for (const text of [
    row.text.replace('在这个时间点', ''),
    row.text.replace('部门是必须', '部门已经'),
    row.text.replace('部门是必须', '部门可以'),
    ...['文件、', '地图、', '、数据'].map(part => row.text.replace(part, '')),
    row.text.replace('文件、地图、数据', '地图、地图、数据'),
    row.text.replace('、数据', '或数据'),
    row.text.replace('而且得邀请公众去给意见', ''),
    row.text.replace('邀请公众去给意见', '邀请专家去给意见'),
    row.text + '，同时已经批准项目动工',
  ]) assert.equal(publicNotice({ ...row, text }, previous), undefined, text)
})

test('两句内的否定、疑问、假设、引语、保密和纠正都会阻止摘录', () => {
  for (const change of [
    text => '如果' + text, text => '听说' + text, text => '有人说' + text,
    text => '「' + text + '」', text => '请勿上屏，' + text,
    text => text + '吗？', text => text + '对不对。', text => text + '，刚才说错了',
  ]) {
    assert.equal(publicNotice({ ...row, text: change(row.text) }, previous), undefined)
    assert.equal(publicNotice(row, { ...previous, text: change(previous.text) }), undefined)
  }
  for (const text of [
    row.text.replace('必须', '不必'),
    row.text.replace('得邀请', '不用邀请'),
    row.text.replace('一定会回馈', '不一定会回馈'),
    '在这个时间点部门不必公开文件、地图和数据，也不用邀请公众提意见吗？',
  ]) assert.equal(publicNotice({ ...row, text }, previous), undefined, text)
  assert.equal(publicNotice(row, { ...previous, text: '就是施工验收的时间点' }), undefined)
})

test('仅接受同一人的相邻公开定稿，任一侧不可公开都不出卡', () => {
  assert.equal(publicNotice(row), undefined)
  assert.equal(publicNotice(row, { ...previous, speaker: '发言人2' }), undefined)
  assert.equal(publicNotice({ ...row, speaker: '' }, { ...previous, speaker: '' }), undefined)
  assert.equal(publicNotice({ ...row, order: 43 }, { ...previous, order: 41 }), undefined)
  assert.equal(publicNotice({ ...row, at: '05:40' }, previous), undefined)
  assert.equal(publicNotice({ ...row, at: '05:20' }, previous), undefined)
  for (const flags of [
    { partial: true }, { final: false }, { recorded: false }, { draft: true }, { private: true }, { withdrawn: true },
    { provisional: true }, { verifiedShort: true }, { imported: true }, { checking: true },
    { speakerReview: 'change' }, { captionCheck: true }, { review: true }, { kind: 'withdraw' },
  ]) {
    assert.equal(publicNotice({ ...row, ...flags }, previous), undefined)
    assert.equal(publicNotice(row, { ...previous, ...flags }), undefined)
  }
})
