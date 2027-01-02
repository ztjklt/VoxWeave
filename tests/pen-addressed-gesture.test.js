import test from 'node:test'
import assert from 'node:assert/strict'
import { illustrationCue, literalSubject } from '../src/pen/library.js'
import { layoutField } from '../src/fieldLayout.js'
import { stagePerformances } from '../src/motion/score.js'

const examples = {
  chalkSweep: ['孔老师正在擦黑板。','小刚亲手擦了擦黑板。','孙助教把黑板擦了一遍。','刚才，阿明擦黑板。'],
  staplePages: ['刘教授装订了资料。','黄主任亲手装订报告。','小许把文件订好。','何师傅正在装订材料。'],
  dryTresses: ['阿丽吹干了头发。','洗完澡，李同学用吹风机吹头发。','小郑正在吹头发。'],
  stoneSkips: ['朱教练在岸边打水漂。','小陈用石子打水漂。','老徐拿鹅卵石打了个水漂。'],
}
const selected = (text, more) =>
  illustrationCue({ id:'p', role:'claim', kind:'note', panel:true, w:632, label:text, text, ...more })
const gesture = cue => Object.hasOwn(examples, cue?.id)

test('常用称呼和动作必须在同一句里，两种画布均保留原话', () => {
  for (const [id, lines] of Object.entries(examples)) for (const text of lines) {
    const cue = selected(text)
    assert.equal(cue?.id, id, text)
    assert.ok(literalSubject(id,text,cue.word))
    for (const sceneMode of ['auto','talk']) {
      const p = { id:'p', role:'claim', text }
      const graph = { id:'g', theme:'ink', engineVersion:2, narrated:true, reactions:true,
        activeId:'p', title:'', links:[], sceneMode,
        branches:[{ id:'b', label:'片段', groups:[{ id:'g', label:'', items:[p] }] }] }
      stagePerformances(graph,['p'])
      const row = layoutField(graph,{ scenes:true,simpleMotion:true }).byId.get('p')
      assert.equal(row.label, text)
      assert.equal(row.penKey, id, text)
    }
    for (const stop of [{ speakerReactions:false },{ paperQuiet:true },{ paperProof:true },{ image:'manual' }])
      assert.ok(!gesture(selected(text, stop)), text)
  }
})

test('裸姓、指令、拟人、转述、未发生的事和医疗语境不靠称呼补动作', () => {
  for (const text of [
    '刘正在擦黑板。','请同学擦黑板。','让老师装订资料。','叫老师擦黑板。','催助教装订讲义。',
    '小虎在岸边打水漂。','小马正在擦黑板。','小猫正在吹头发。','小明同学的机器人擦黑板。',
    '李老师说小刚在擦黑板。','刘教授准备装订讲义。','帮黄主任装订报告。','张老师提醒小刚擦黑板。',
    '孙医生吹头发。','吴教练事故后在岸边打水漂。','小周没有擦黑板。','老徐的车正在吹头发。',
    '张老师，小王负责装订报告。','陈老师的投入打了水漂。','阿明把钱打了水漂。','小米正在吹头发。',
  ]) assert.ok(!gesture(selected(text)), text)
})
