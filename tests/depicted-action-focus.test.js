import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutField, panelCaption } from '../src/fieldLayout.js'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { motionFocus } from '../src/motionScore.js'
import { illustrationForLabel } from '../src/illustrationLexicon.js'
import { pictureFor } from '../src/motion/album.js'
import { illustrationCue } from '../src/pen/library.js'
import { lineGroups } from '../src/motion/wordJoins.js'
import { plates } from '../src/inkArt.js'

function speak(sentence) {
  const stream = streamProjector('whisper-speakers')
  stream.advance({ id:'a', final:'我今天出来走走。', at:0, to:2, time:2050, speaker:1 })
  const { graph } = stream.advance({ id:'b', final:sentence+'。', at:2.5, to:5.3, time:5350, speaker:1 })
  const world = layoutField(graph,{simpleMotion:true})
  return { graph, node:world.nodes.at(-1), score:motionFocus(world) }
}

test('the entire action justifies a stamp, but its printed object can be shorter', () => {
  for (const [sentence,picture,focus] of [
    ['我把纸飞机扔了出去','planeLaunch','纸飞机'],
    ['工友推着一辆载着货物的手推车','handcartLean','手推车'],
    ['同事捡起了一枚螺丝钉','tinyScrew','螺丝钉'],
    ['他用双手接住了一个球','catchBall','接住了一个球'],
  ]) {
    const { node, score } = speak(sentence)
    assert.equal(node.penKey, picture, sentence)
    assert.ok(node.penWord.length > focus.length)
    assert.equal(score.text, sentence)
    assert.equal(score.parts.join(''), sentence)
    assert.equal(score.parts[score.anchor], focus)
  }
})

test('a load and a venue cannot take the place of the foreground object', () => {
  for (const label of ['我扶着装满纸箱的架子','她拉着载有包裹的拖车','这是一个贴着照片的铁盒']) {
    assert.equal(illustrationForLabel(label),undefined)
    assert.notEqual(pictureFor(label)?.picture,'mail')
    assert.notEqual(illustrationCue({label,text:label,panel:true,role:'claim',kind:'note',w:640})?.id,'parcel')
  }
  assert.equal(illustrationForLabel('装满纸箱的车走了，我拆开了包裹'),'package')
  assert.equal(illustrationForLabel('拆开那个纸箱'),'package')
  assert.equal(illustrationForLabel('我保存了那张照片'),'photo')
  assert.notEqual(speak('他在院子里织围巾').node.image,plates.home)
  assert.equal(speak('我回到了老家').node.image,plates.home)
})

test('folded paper does not imply correspondence or a passenger flight', () => {
  for (const line of ['我做了一个纸飞机','小明折了一架纸飞机','纸飞机比赛']) {
    assert.notEqual(pictureFor(line)?.picture,'mail')
    assert.notEqual(speak(line).node.penKey,'airplane')
  }
  assert.equal(pictureFor('我拿到一个信封')?.picture,'mail')
  assert.equal(pictureFor('收到一封邮件').picture,'mail')
})

test('only the repeated sentence and its terminal full stop share one reading', () => {
  const text='我们出发了'
  assert.equal(panelCaption({text,detail:text+'。'}),'')
  for (const detail of [text+'？',text+'！',text+'。又下雨了。','我以为'+text,text+'0']) {
    assert.equal(panelCaption({text,detail}),detail)
  }
  for (const words of [['桌','子'],['院子','里'],['屋','子','里'],['门','旁']])
    assert.equal(lineGroups(words,7,-1).length,1)
  assert.equal(lineGroups(['屋','子','里'],2,-1).length,2)
  assert.equal(lineGroups(['屋','子'],8,1).length,2)
})
