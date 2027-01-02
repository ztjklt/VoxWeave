import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { oralReport } from '../src/engine/claimScope.js'
import { transferSubject } from '../src/pen/transferSubject.js'
import { spreadDrawing } from '../src/pen/library.js'

function view(final) {
  const live = streamProjector('whisper-speakers')
  live.advance({ time:1200, partial:final.slice(0, 3) })
  const { graph } = live.advance({ time:4400, at:0, to:4, final, speaker:1 })
  const world = layoutField(stabilizeField(graph), {simpleMotion:true})
  const point = world.byId.get(world.activeId)
  return point?.penKey || (point?.performance && spreadDrawing(point.performance)?.[0])
}

test('手绘随日常讲述进入默认画布，部件、软件、否定和收件人不抢主体', () => {
  const cases = [
    ['motorcycle','他每天骑摩托车去送报纸。','我在找摩托车的钥匙。'],
    ['raincoat','我穿好雨衣就出发了。','这里原来是一家雨衣厂。'],
    ['walkieTalkie','队长把对讲机递给我。','这是一款手机对讲机软件。'],
    ['thermosCup','他把保温杯落在了车上。','要修的是保温杯的盖子。'],
    ['deskLamp','床头只留了一盏台灯。','台上开始调试舞台灯光。'],
    ['deskFan','教室里有一台电风扇。','他修好了风扇的扇叶。'],
    ['pocketCalculator','结账的时候他掏出计算器。','我想试一试新的房贷计算器。'],
    ['documentPouch','她把合同放进了档案袋。','这里需要导入电子档案袋。'],
    ['walkieTalkie','教练把对讲机交给队员。','我没带对讲机。'],
    ['raincoat','妈妈把雨衣交给老师。','他没有把雨衣递给我。'],
    ['thermosCup','她把保温杯还给同学。','他说她把保温杯还给同学。'],
    ['documentPouch','我把文件袋递给志愿者。','要是把文件袋递给志愿者呢？'],
    ['pocketCalculator','我把计算器递给助教。','请把计算器送给助教。'],
  ]
  for (const [id, line, veto] of cases) {
    assert.equal(view(line),id,line)
    assert.notEqual(view(veto),id,veto)
    assert.notEqual(transferSubject(veto)?.id,id,veto)
  }
})

test('句中出现讲字不一定是转述，真实的转述动词仍要保留', () => {
  for (const line of ['我把对讲机递给了同伴。','他把演讲稿放进抽屉。','我们来讲一讲对讲机的原理。',
    '他们刚刚开完宣讲会。','走进演讲厅的时候下雨了。','演讲者上台了。'])
    assert.equal(oralReport(line),false,line)
  for (const line of ['队长用对讲机讲还有两队人。','通过对讲机队长告诉我明早集合。',
    '负责人在宣讲会上表示计划取消。','演讲者说没有退款。','录音里有人讲机器今天停摆。',
    '她讲台风的路线。','同学讲机器人能听懂人话。','我们来讲一讲演讲者说的三件事。'])
    assert.equal(oralReport(line),true,line)
})
