import test from 'node:test'
import assert from 'node:assert/strict'
import { offerOriginalPicker } from '../src/presentation.js'

const card = { id: 'a', title: '会场', src: 'data:image/png;base64,YQ==', visibility: 'manual' }
const doc = { cards: [card] }
const row = { text: '请看我上传的展位图。' }
const show = (row, doc, previous) => offerOriginalPicker(doc, row, previous)

test('点名原件可以就地打开手选列表，不修改任何授权或推测原图缺失', () => {
  const before = structuredClone({ row, doc })
  assert.equal(show(row, doc), true)
  assert.equal(show({ text: '请展示课件里的复原图。' }, doc), true)
  assert.equal(show({ text: '请看那张照片。' }, doc), true)
  assert.deepEqual({ row, doc }, before)
})
test('隐藏、撤销、非定稿、疑问、否定、指令被引用与跨句预告都不催讲者选图', () => {
  for (const k of ['private','partial','withdrawn','speakerReview','draft','repair','review','captionCheck','gapReview','provisional','redacted','hidden','suppressed','removed','masked']) {
    assert.equal(show({ ...row, [k]: true }, doc), false, k)
  }
  for (const k of ['public','visible','allowed','allowArt','final']) assert.equal(show({ ...row, [k]: false }, doc), false,k)
  for (const text of ['请看我上传的展位图？','这是我的私人照片。','请看私密的原件。','请先别展示原图。','待会请看那张照片。','请看原图，先不要投屏。','先不放，请看上传的照片。','先不要，请看我上传的展位图。','假如可以，请看第六页。','她说“请看那张照片”。','暂时撤回原图。','我把原图改了。','你帮我画个小鸟。','请找一张风景照片。']) {
    assert.equal(show({ text },doc), false, text)
  }
  for (const text of ['这只是一个例句，','先别','如果允许，','请不要展示','她对旁边的人说：请看']) assert.equal(show(row,doc,{text}),false,text)
})
test('没有可选图或有明确自动匹配时不多给一个入口', () => {
  for(const cards of [[],[{...card,visibility:'private'}],[{...card,excluded:true}],[{...card,src:''}]]) {
    assert.equal(show(row,{cards}),false)
  }
  assert.equal(show(row,undefined),false)
  assert.equal(show(undefined,doc),false)
  const current = { ...card, title:'展台路线图', keywords:'展台路线图', visibility:'auto' }
  assert.equal(show({text:'请看资料里的展台路线图。'}, { cards:[current] }), false)
})
