import test from 'node:test'
import assert from 'node:assert/strict'
import { elapsedPace, elapsedResult } from '../src/elapsedFrame.js'
import { illustrateRows, pictureFor, retainedPicture } from '../src/motion/album.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { streamProjector } from '../scripts/motion/live/projector.js'

function publish(text) {
  const graph = streamProjector('whisper-speakers').advance({
    time: 4400, at: 0, to: 4.4, speaker: 1, final: text + '。',
  }).graph
  const world = layoutField(stabilizeField(structuredClone(graph)), { simpleMotion: true })
  const node = world.byId.get(world.activeId)
  return { node, title: graph.branches[0]?.subjectTitle, word: node?.penWord || node?.performance?.word }
}

test('a newly arrived subject may displace the setting, never a description of the place itself', () => {
  for (const [text, word] of [
    ['十五分钟后，湖面出现一艘帆船', '帆船'],
    ['过了十五分钟，花园里出现了蝴蝶', '蝴蝶'],
    ['半个小时后，花园里出现了几只蝴蝶', '蝴蝶'],
    ['过了五分钟，花园重新开放了', '花园'],
    ['过了五分钟，湖面上泛起了波纹', '湖面'],
    ['三分钟后，湖面上出现了变化', '湖面'],
    ['三分钟后，花园门口出现了问题', '花园'],
  ]) {
    const result = publish(text)
    assert.equal(result.node.label, text)
    assert.equal(result.word, word, text)
    assert.equal(result.title, word, text)
  }
  const text = '过了十五分钟，花园里出现了蝴蝶'
  assert.equal(retainedPicture(text, '', { picture:'garden', word:'花园' }), false)
  assert.equal(pictureFor('花园重新开放了')?.word, '花园')
})

test('only a direct judgement keeps time as the focus of a single complete event', () => {
  for (const text of [
    '过了十五分钟，邮件到了，还是太慢了', '三分钟过去了，冰箱送到了，效率太低',
    '五分钟后，相机修好了，效率很高', '五分钟后，电影开场了，还是太晚了',
  ]) {
    assert.ok(elapsedPace(text), text)
    assert.equal(elapsedResult(text), undefined, text)
    const result = publish(text)
    assert.equal(result.node.label, text)
    assert.equal(result.word, '分钟')
  }
  const aside = publish('三分钟后，结果，包裹送到了')
  assert.equal(aside.word, '包裹')
  for (const text of [
    '五分钟后，电影开场了，票价很高', '过了三分钟，闹钟响了，快递到了',
    '三分钟后，包裹送到了，我撤回', '五分钟后，相机没有修好，效率太低',
    '过了十五分钟，邮件到了，别对外公开', '五分钟后，包裹到了，太高了',
  ]) assert.equal(elapsedPace(text), undefined, text)
})

test('directions, originals and follow-on controls are not reassigned to the timer', () => {
  const item = { id:'p', text:'五分钟后，电影开场了，还是太晚了' }
  const intro = { id:'p', owner:'p', kind:'media', label:'电影', action:'introduce', items:[] }
  const guided = []
  illustrateRows([item], [item], guided, new Map(), new Map([['p', { word:'电影', picture:'cinema' }]]))
  assert.equal(guided[0]?.word, '电影')
  const untouched = []
  illustrateRows([{ ...item, image:'local-original', manualPhoto:true }], [item], untouched, new Map())
  assert.equal(untouched.length, 0)
  const sequence = [intro, { ...intro, id:'q', action:'inspect' }]
  illustrateRows([item], [item], sequence, new Map())
  assert.equal(sequence[0].picture, undefined)
  assert.equal(sequence[1].owner, 'p')
})
