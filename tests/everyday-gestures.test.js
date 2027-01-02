import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldIllustrations } from '../src/fieldIllustrations.js'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'
import { illustrationCue, spreadDrawing, penCatalog, literalSubject } from '../src/pen/library.js'
import { motionPoint } from '../src/motionScore.js'
import openScenes from '../src/pen/library/openScenes.js'

const ids = new Set(openScenes.map(([id])=>id))
function select(text, sceneMode, reactions = true) {
  const p = { id:'p',role:'claim',text }
  const graph = { id:'g',theme:'ink',engineVersion:2,narrated:true,reactions,activeId:'p',
    title:'',links:[],sceneMode,branches:[{id:'b',label:'片段 1',groups:[{id:'g',label:'',items:[p]}]}] }
  stagePerformances(graph,['p'])
  const world = layoutField(graph,{scenes:true,simpleMotion:true})
  const row = world.byId.get(p.id)
  const mark = fieldIllustrations([row]).get(p.id)
  const before = structuredClone(row)
  motionPoint(row,world.byId.get(row.owner))
  assert.deepEqual(row,before,text)
  if (ids.has(row.penKey)) {
    assert.equal(illustrationCue(row)?.id,row.penKey,text)
    assert.equal(row.label,text)
    assert.ok(row.penWord && text.includes(row.penWord))
  }
  return row.penKey ?? spreadDrawing(row.performance)?.[0] ?? mark?.kind ?? mark?.landscape
}

function direct(text, other={}) {
  return illustrationCue({id:'p',role:'claim',kind:'note',panel:true,w:632,label:text,text,...other})
}

test('四个生活动作各有一个能搜索、能在两种画布画出的现场，关闭趣味图后不再新增人物', () => {
  assert.equal(ids.size,4)
  for(const [id,title] of openScenes) {
    assert.equal(penCatalog.search(title)[0].entry[0],id)
  }
  for(const [id,...cases] of [
    ['staplePages','他刚刚把文件订起来。','我用订书机装订了材料。','同事正在装订资料。','老师把试卷订在一起。'],
    ['dryTresses','我把头发吹干了。','我在家吹头发。','洗完澡，她用吹风机吹头发。','她吹了吹头发。'],
    ['chalkSweep','同学把黑板擦了一遍。','老师擦了擦黑板。','放学后，她踮脚擦黑板。','同学拿着板擦擦黑板。'],
    ['stoneSkips','我用石头打水漂。','他在江边打了个水漂。','同学在湖边打水漂。','他拿小石子打了个水漂。'],
  ]) for(const text of cases) {
    const cue = direct(text)
    assert.equal(cue?.id,id,text)
    assert.ok(literalSubject(id,text,cue.word))
    for (const mode of ['auto','talk']) {
      assert.equal(select(text,mode),id,text)
      assert.ok(!ids.has(select(text,mode,false)),text)
    }
    for (const stop of [{speakerReactions:false},{paperQuiet:true},{paperProof:true},{artSlot:{}},{image:'held'},{manual:true}]) {
      assert.ok(!ids.has(direct(text,stop)?.id),text)
    }
  }
})

test('水漂的惯用语、工具名称、转述、计划和否定不生成动作图', () => {
  for(const text of [
    '我的积蓄打了水漂。','他在湖边花的钱全打水漂了。','我们的努力打水漂了。','我打了个水漂。','大家打水漂。','她没有在溪边打水漂。',
    '机器人擦了擦黑板。','她帮弟弟吹头发。','他给客户吹干了头发。','夜风吹干头发。','对着模特吹头发。',
    '我们在线擦黑板。','我站在电子黑板前擦黑板。','我的黑板擦丢了。','模拟擦黑板。','隔壁教室擦黑板。',
    '老师说下周装订讲义。','同事打算装订资料。','我去装订文件。','他按了装订文件按钮。','我取消了装订文件。','我们计划擦黑板。',
    '我想去河边打水漂。','请你把头发吹干。','我拿起订书机。','同事不想吹头发。','我看见他擦黑板。',
  ]) {
    assert.ok(!ids.has(direct(text)?.id),text)
    for(const mode of ['auto','talk']) assert.ok(!ids.has(select(text,mode)),text)
  }
})
