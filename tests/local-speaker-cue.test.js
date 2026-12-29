import test from 'node:test'
import assert from 'node:assert/strict'
import { speakerCueIndex, localSpeakerCue } from '../src/localSpeakerCue.js'
import { preparePresentation, presentationHints } from '../src/presentationMaterials.js'
import { presentationCue } from '../src/presentation.js'
import { speakerGuide } from '../src/presenterContext.js'

const sample = () =>
  preparePresentation({
    outline: '# 城市里的候鸟\n在湿地寻找「黑脸琵鹭」。\n# 河岸树种\n核对公园树木名录。',
  })

test('仅在讲者本机提示已提到的章节，不向识别、整理或原图授权', () => {
  const doc = sample()
  doc.cards.push({ title: '黑脸琵鹭', keywords: '', visibility: 'private' })
  const original = structuredClone(doc)
  const text = '正在观察黑脸琵鹭。'
  const index = speakerCueIndex(doc)
  assert.deepEqual(localSpeakerCue(index, { text }), {
    title: '城市里的候鸟',
    number: 1,
    page: undefined,
    text: '在湿地寻找「黑脸琵鹭」。',
  })
  assert.equal(localSpeakerCue(index, { text: '看看河岸树种' }).number, 2)
  assert.equal(localSpeakerCue(index, { text: '先介绍天气。' }), null)
  assert.equal(speakerGuide(doc, text), undefined)
  assert.equal(presentationHints(doc), '')
  assert.equal(presentationCue(text, doc.cards), null)
  assert.deepEqual(doc, original)
})

test('粘贴一句也可在讲者端找到相符资料，旧文档和仅图片文档兼容', () => {
  const one = preparePresentation({ outline: '我们今晚讲城市里的候鸟。' })
  const hit = localSpeakerCue(speakerCueIndex(one), { text: '看看城市里的候鸟。' })
  assert.equal(hit.title, '我们今晚讲城市里的候鸟')
  assert.equal(hit.text, '')
  assert.deepEqual(speakerCueIndex({ outline: '旧笔记', cards: [] }), [])
  assert.deepEqual(speakerCueIndex(preparePresentation({ cards: [{ visibility: 'private' }] })), [])
})

test('不根据临时字幕、撤回、否定、迟疑、提问、预告和私密发言触发提词', () => {
  const index = speakerCueIndex(sample())
  for (const flags of [
    { private: true },
    { draft: true },
    { repair: true },
    { review: true },
    { partial: true },
    { provisional: true },
    { final: false },
    { speakerReview: 'unknown' },
    { withdrawn: true },
    { captionCheck: true },
    { kind: 'withdraw' },
  ])
    assert.equal(localSpeakerCue(index, { text: '黑脸琵鹭', ...flags }), null)
  for (const text of [
    '先别放黑脸琵鹭。',
    '我说错了，黑脸琵鹭。',
    '可能是黑脸琵鹭。',
    '稍后再讲黑脸琵鹭。',
    '别记录黑脸琵鹭。',
    '是不是黑脸琵鹭？',
    '我撤回黑脸琵鹭。',
    '河岸树种和黑脸琵鹭。',
    '先不讲黑脸琵鹭。',
  ])
    assert.equal(localSpeakerCue(index, { text }), null, text)
  assert.equal(localSpeakerCue(index, { text: '黑脸琵鹭' }, { text: '先别讲，' }), null)
  assert.equal(localSpeakerCue(index, undefined), null)
})

test('重复专名、低置信度识别和私人章节均不提示，更新标题后旧提示失效', () => {
  const doc = sample()
  const text = '现在讲黑脸琵鹭。'
  doc.sections[1].text = '这里也提及黑脸琵鹭。'
  assert.equal(localSpeakerCue(speakerCueIndex(doc), { text }), null)
  doc.sections.pop()
  for (const flags of [{ private: true }, { ocrConfidence: 62 }, { text: '保密的黑脸琵鹭' }]) {
    const restricted = { ...doc, sections: [{ ...doc.sections[0], ...flags }] }
    assert.equal(localSpeakerCue(speakerCueIndex(restricted), { text }), null)
  }
  const changed = {
    ...doc,
    sections: [{ ...doc.sections[0], title: '云中观鸟', text: '天气适合。', page: 7 }],
  }
  const index = speakerCueIndex(changed)
  assert.equal(localSpeakerCue(index, { text }), null)
  assert.equal(localSpeakerCue(index, { text: '云中观鸟' }).page, 7)
})
