import test from 'node:test'
import assert from 'node:assert/strict'
import { localSpeakerChoice } from '../src/localSpeakerChoice.js'
import { drafts, speakerHold, sameSpeakerCheck, speakerSession } from '../src/listen.js'

const status = Object.freeze({ whisper: true, speakers: true })
const split = 'whisper-speakers'
const plain = 'whisper'
test('只给本场正在用本机听写且两种本机方式都可用的入口', () => {
  for (const rejected of [null, {}, { whisper: true }, { speakers: true }, { ...status, waiting: true }])
    assert.equal(localSpeakerChoice(rejected, 'voice', split, 'excerpt', [], false), null)
  for (const speech of [undefined, '', 'local', 'aliyun', 'openai', 'gemini', 'whisper-other'])
    assert.equal(localSpeakerChoice(status, 'voice', speech, 'excerpt', [], false), null)
  for (const mode of ['text', '', undefined])
    assert.equal(localSpeakerChoice(status, mode, split, 'excerpt', [], false), null)
  for (const task of ['speech', 'writer'])
    assert.equal(localSpeakerChoice(status, 'voice', split, 'excerpt', [{ task }], false), null)
})
test('现场和文件选择隔离，绝不写入默认偏好或改动整理方式', () => {
  const original = Object.freeze({ writer: 'deepseek', speech: split, fileSpeech: plain })
  for (const [mode, key] of [['voice', 'speech'], ['file', 'fileSpeech']]) {
    for (const [start, end] of [[split, plain], [plain, split]]) {
      const { patch } = localSpeakerChoice(status, mode, start, original.writer, [], false)
      assert.deepEqual(patch, { [key]: end })
      const changed = { ...original, ...patch }
      assert.equal(changed.writer, original.writer)
      assert.equal(changed[key], end)
      assert.equal(changed[key === 'speech' ? 'fileSpeech' : 'speech'], original[key === 'speech' ? 'fileSpeech' : 'speech'])
    }
  }
})
test('只在原文摘录且无其他网络功能时显示只记原话', () => {
  for (const writer of ['deepseek', 'gemini', 'openai', 'qwen', 'test-group-2', 'excerpt']) {
    for (const other of [true, false]) {
      const choice = localSpeakerChoice(status, 'voice', split, writer, [], other)
      assert.equal(choice.action.includes('只记原话'), writer === 'excerpt' && !other)
      assert.match(choice.note, /待核对/)
      assert.equal(localSpeakerChoice(status, 'voice', plain, writer, [], other).action, '改为按声音分人')
    }
  }
})
test('新建时换输入方式不为既有署名待核记录授权', () => {
  const row = Object.freeze({ text: '路标在左边。', speakerReview: 'short', recorded: true })
  const second = Object.freeze({ ...row, text: '自行车请推行。' })
  const held = Object.freeze({ id: 'present', speech: split, records: Object.freeze([row, second]) })
  const target = { session: held.id, first: 0, row, text: row.text, reason: row.speakerReview }
  assert.equal(speakerHold([row], true), null)
  assert.deepEqual(speakerHold(held.records, true), { first: 0, count: 2, short: true })
  assert.equal(sameSpeakerCheck(held, target), true)
  const patch = localSpeakerChoice(status, 'voice', split, 'excerpt', [], false).patch
  const fresh = { id: 'next', ...patch, records: [] }
  assert.equal(sameSpeakerCheck(fresh, target), false)
  assert.equal(sameSpeakerCheck({ ...fresh, records: held.records }, target), false)
  assert.equal(sameSpeakerCheck({ ...held, records: [{ ...row, withdrawn: true }, second] }, target), false)
  assert.equal(speakerHold(held.records, false).count, 2)
  const { speakerReview, ...confirmed } = row
  assert.deepEqual(speakerHold([confirmed, second], false), { first: 1, count: 1, short: true })
  assert.equal(sameSpeakerCheck({ ...held, records: [confirmed, second] }, target), false)
})
test('不分人不编号，私密、撤回、待核和同轮替换仍被挡住', () => {
  const none = speakerSession([]).identify(undefined, undefined)
  assert.equal(none.speaker, '')
  assert.equal(none.highWater, 0)
  for (const denied of [{ private: true }, { withdrawn: true }, { speakerReview: 'short' },
    { captionCheck: true }, { draft: true }, { replayed: true }, { imported: true }, { review: true }]) {
    const output = []
    const stage = { records: [], outline: [], speech: plain }
    const pipe = drafts({ text: text => output.push(text), clear() {} }, () => stage)
    pipe({ id: 'a', partial: '上层', ...denied })
    pipe({ id: 'a', final: '上层保留玻璃。' })
    assert.equal(output.length, 0)
    pipe({ id: 'b', partial: '南侧' })
    pipe({ id: 'b', final: '南侧留作出口。' })
    assert.equal(output.at(-1), '南侧留作出口。')
  }
})

test('有备用文档或补图授权时，两种方向切换前均先告知需要重新授权', () => {
  for (const speech of [plain, split]) {
    for (const mode of ['file', 'voice']) {
      const choice = localSpeakerChoice(status, mode, speech, 'excerpt', [], false, true)
      assert.match(choice.note, /需重新确认一键授权和云端补图/)
      assert.doesNotMatch(choice.action, /只记原话/)
      assert.deepEqual(Object.keys(choice.patch), [mode === 'file' ? 'fileSpeech' : 'speech'])
    }
  }
})
