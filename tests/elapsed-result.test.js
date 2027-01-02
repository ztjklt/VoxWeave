import test from 'node:test'
import assert from 'node:assert/strict'
import { elapsedResult } from '../src/elapsedFrame.js'
import { clockSubject } from '../src/motion/pictureNames.js'
import { pictureFor, retainedPicture } from '../src/motion/album.js'
import { illustrationCue } from '../src/pen/library.js'
import { objectArt } from '../src/fieldIllustrations.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { streamProjector } from '../scripts/motion/live/projector.js'

function project(text) {
  const graph = streamProjector('whisper-speakers').advance({
    time: 4400, at: 0, to: 4.4, speaker: 1, final: text + '。',
  }).graph
  const branch = graph.branches[0]
  const world = layoutField(stabilizeField(structuredClone(graph)), { simpleMotion: true })
  const node = world.byId.get(world.activeId)
  return { node, title: branch?.subjectTitle }
}
const card = label => ({ id: 'a', label, text: label, kind: 'note', w: 632, panel: true, role: 'claim' })

test('one published sentence keeps its elapsed lead, but a visible result supplies the subject', () => {
  for (const [text, word] of [
    ['五分钟后，我收到了包裹', '包裹'],
    ['我们等了五分钟才收到邮件', '邮件'],
    ['过了两个小时，我们终于等到了火车', '火车'],
    ['20分钟以后，我拿到了显微镜', '显微镜'],
    ['一个半小时后，冰箱送到了', '冰箱'],
    ['三分钟后，闹钟响了', '闹钟'],
  ]) {
    const { node, title } = project(text)
    assert.equal(node.label, text)
    assert.equal(node.penWord || node.performance?.word, word, text)
    if (title) assert.equal(title, word, text)
  }
})

test('a later clock is separate from the old time hit, even for retained directions', () => {
  const text = '三分钟后，闹钟响了'
  assert.equal(pictureFor(text)?.word, '闹钟')
  assert.equal(retainedPicture(text, '', { picture: 'clock', word: '分钟' }), false)
  assert.equal(retainedPicture(text, '', { picture: 'clock', word: '闹钟' }), true)
  assert.equal(clockSubject(text, '分钟', 1), false)
  assert.equal(objectArt(card('三分钟后，包裹送到了'))?.kind, 'package')
  assert.equal(objectArt(card(text))?.kind, 'timer')
})

test('a bare duration, constraint, deadline or efficiency conclusion keeps its time reading', () => {
  for (const text of [
    '听了两个小时', '过了一个小时', '规定半小时内完成检查', '三分钟后开始比赛',
    '十分钟后就到期了', '只用了三分钟就修好了相机', '时长从二十分钟缩短到十分钟',
    '等了十分钟才收到邮件，等待时间太长了', '三分钟后，提交资料就来不及了',
  ]) {
    assert.equal(elapsedResult(text), undefined, text)
    assert.equal(pictureFor(text)?.picture, 'clock', text)
  }
})

test('an order, condition, denial, withdrawal or question cannot supply a result', () => {
  for (const text of [
    '三分钟后，请把相机递给我', '三分钟后，赶紧取快递', '两分钟后，拿到了包裹就通知我',
    '五分钟后，收到邮件就签字', '过了半小时，包裹还没到', '十分钟后，邮件可能就到了',
    '十分钟后，包裹到了，我收回这句话', '一刻钟后，我们看到一只猫了吗？',
  ]) {
    assert.equal(elapsedResult(text), undefined, text)
    assert.equal(pictureFor(text), undefined, text)
    assert.equal(illustrationCue(card(text)), undefined, text)
    assert.equal(objectArt(card(text)), undefined, text)
  }
  for (const text of ['20分钟后，我买了20公斤水果', '20分钟后，我拿到了价值50元的相机']) {
    assert.equal(illustrationCue(card(text)), undefined, text)
  }
  const label = '20分钟后，我拿到了显微镜'
  assert.equal(illustrationCue({ ...card(label), detail: label + '，刚才说错了' }), undefined)
})
