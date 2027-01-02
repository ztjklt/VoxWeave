import { test } from 'node:test'
import assert from 'node:assert/strict'
import { speakerGuide } from '../src/presenterContext.js'
import { preparePresentation } from '../src/presentationMaterials.js'
import { liveDeepOutline } from '../server/providers.js'
import { spokenTerms } from '../src/terms.js'

const similar = ['Ionix', 'GelIon', 'Ion-3', 'Ion_2', '12Ion', 'Ion.z7',
  'Ion９', 'Ion\u200Dcode', 'x/Ion', 'Ion+']
const utterance = word => '现场演示路由组件' + word + '的接口。'
const shared = () => {
  const doc = preparePresentation({ outline: '现场演示路由组件「Ion」的接口。' })
  doc.sections[0].share = true
  doc.terms.find(t => t.name === 'Ion').selected = true
  return doc
}

async function guided(text, name = 'Ion') {
  let data
  const result = await liveDeepOutline({}, {
    text, title: '现场演示', engineVersion: 2, turns: [{ ref: 0, text }], topicIndex: [], previous: [],
    reference: { terms: [name] }, spokenNames: [name],
  }, async (_env, _id, params) => { data = params.data; return {} })
  if (/\p{Cf}/u.test(text)) {
    assert.equal(data, undefined)
    assert.match(result.warning, /待核对/u)
    return null
  }
  assert.equal(data.turns[0].text, text)
  return { names: data.spokenNames || [], chapter: data.material || [] }
}

test('章节相交不能把较长产品名、版本号内的片段记为已说出的专名', () => {
  const doc = shared()
  for (const word of similar)
    assert.equal(speakerGuide(doc, utterance(word))?.terms.includes('Ion'), false, word)
  assert.ok(speakerGuide(doc, utterance('ion'))?.terms.includes('Ion'))
  doc.sections[0].private = true
  assert.equal(speakerGuide(doc, utterance('Ion')), undefined)
})

test('资料章只写了较长名字时不能把另一章选中的子串作为本章依据', () => {
  const doc = shared()
  for (const other of ['Ionix', 'Ion-3']) {
    doc.sections[0].text = doc.sections[0].title = utterance(other)
    assert.equal(speakerGuide(doc, utterance('Ion'))?.terms.includes('Ion'), false)
  }
})

test('前端口述专名与服务端整理都要有完整单词证据，较长单词、版本号和隐形连接符无效', async () => {
  for (const word of similar) {
    const text = utterance(word)
    assert.deepEqual(await guided(text), /\p{Cf}/u.test(word) ? null : { names: [], chapter: [] }, word)
    assert.deepEqual(spokenTerms('Ion', text), [], word)
  }
})

test('保留紧接中文、句末标点、大小写约定与稍后独立说出的词，原句不变', async () => {
  for (const [word, name] of [['Ion', 'Ion'], ['Ion,', 'Ion'], ['Ionix和Ion', 'Ion'],
    ['Moss Lamp', 'Moss Lamp'], ['霁梭', '霁梭']]) {
    const text = utterance(word)
    assert.deepEqual(await guided(text, name), { names: [name], chapter: [name] })
    assert.deepEqual(spokenTerms(name, text), [name])
  }
  assert.deepEqual(await guided(utterance('ion')), { names: [], chapter: ['Ion'] })
  assert.deepEqual(spokenTerms('Ion', utterance('ion')), [])
})
