import test from 'node:test'
import assert from 'node:assert/strict'
import { illustratedSize, lineGroups } from '../src/motion/wordJoins.js'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { motionFocus } from '../src/motionScore.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'

function project(input) {
  const p = streamProjector('whisper-speakers')
  const { graph } = p.advance({ time:3500, at:0, to:3, final:input+'。', speaker:1 })
  return motionFocus(layoutField(stabilizeField(graph),{simpleMotion:true}))
}

test('示意停止或安静时，红线落在原话的请求上，不拆开结果词', () => {
  for (const [words, target] of [
    ['我举起手掌示意大家停一下','停一下'],
    ['他抬起手掌示意队友暂停一下','暂停一下'],
    ['我伸手让大家先停一下','先停一下'],
    ['她把手指贴在唇边示意对方安静','安静'],
    ['老师竖起一根食指让学生们小声点','小声点'],
    ['我把手掌举起来示意同学们停下来','停下来'],
    ['我举起手掌让大家停住脚步','停住脚步'],
  ]) {
    const s = project(words)
    assert.ok(s?.node.penKey, words)
    assert.equal(s.parts[s.anchor],target,words)
    assert.equal(s.parts.join(''),words)
  }
  for (const words of ['她把食指放在嘴唇上','老师举手','他举手示意对方请坐']) {
    const s = project(words)
    if (s) assert.ok(!/停|安静|小声/u.test(s.parts[s.anchor] || ''))
  }
})

test('图文并排优先大字，完整字号能容纳整组词，不把第三行塞进两行空间', () => {
  for (const text of ['两个人一起推着柜子','我给同桌递了一张纸条','我举起手掌示意大家停一下']) {
    const s = project(text)
    assert.ok(s.node.penKey)
    const room = (s.node.w-60)*.55-11
    const size = illustratedSize(s.parts, room, s.node.h, 37)
    assert.ok(size >= 41 && size <= 46)
    let line = 0, used = 1
    for (const g of lineGroups(s.parts, room / size)) {
      const space = g.reduce((n,i)=>n+Array.from(s.parts[i]).length*size,0)
      assert.ok(space<=room)
      if (line + space > room) { used++; line=0 }
      line += space
    }
    assert.ok(used<=2)
  }
  for (const words of [['海边','上','一幅有八个字的画'],['一幅','风景画。'],['距离','12米'],['A区','展板']])
    assert.equal(illustratedSize(words,304,280,37),37)
  assert.equal(illustratedSize(['前进'],304,230,37),37)
  assert.equal(illustratedSize(['前进'],235,280,37),37)
})

test('短动作保留单字主语和整段红线，八字以内可读时排在同一行', () => {
  for (const phrase of ['他回头看了一眼','他把钢笔递给同桌']) {
    const s = project(phrase)
    assert.ok(s.node.penKey)
    const room = (s.node.w-60)*.55-11
    const size = illustratedSize(s.parts,room,s.node.h,41)
    assert.ok(size >= 37 && phrase.length*size<=room)
    assert.equal(s.parts[0], '他')
    assert.equal(s.parts[s.anchor], phrase.slice(1))
  }
})
