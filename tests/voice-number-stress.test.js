import assert from 'node:assert/strict'
import test from 'node:test'
import { accentByVoice } from '../src/motion/cadence.js'

test('语音重读后文时保留中文量词、星期和全角数字的既有重音', () => {
  for (const word of ['一天', '三十分钟', '两个月', '周二', '５０人']) {
    const words = { accent: { word }, tail: { word: '培训', offset: word.length } }
    assert.equal(accentByVoice(words, { append: true, from: word.length }, 0.93), words)
  }
})
