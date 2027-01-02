import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { illustrationCue, spreadDrawing } from '../src/pen/library.js'
import { motionPoint } from '../src/motionScore.js'
import speechJokes from '../src/pen/library/conversationWit.js'
import rooms from '../src/pen/library/roomsAndPlaces.js'

function shown(final) {
  const live = streamProjector('whisper-speakers')
  live.advance({ time:1200, partial:final.slice(0, 3) })
  const { graph } = live.advance({ time:4400, at:0, to:4, final, speaker:1 })
  const world = layoutField(stabilizeField(graph), { simpleMotion:true })
  const point = world.byId.get(world.activeId)
  const shot = point && motionPoint(point, world.byId.get(point.owner))
  const spread = point?.performance && spreadDrawing(point.performance)
  return {
    art:point?.penKey || spread?.[0],
    word:shot?.parts?.[shot.anchor],
    point,
  }
}

test('a spoken observation selects its drawing through the field, including performed spreads', () => {
  for (const [sentence, id] of [
    ['我在厨房揉面团。','doughHeel'],
    ['妈妈在切黄瓜。','cucumberRounds'],
    ['爸爸正给苹果削皮。','applePeelCurl'],
    ['她在给蛋糕裱花。','creamRosette'],
    ['我用粽叶包粽子。','zongziLeafCup'],
    ['爷爷用锤子钉钉子。','nailFirstTap'],
    ['木匠在锯木板。','sawKerf'],
    ['我换了一个灯泡。','socketTurn'],
    ['她正在缝扣子。','buttonBackstitch'],
    ['妈妈织了一条围巾。','scarfOnNeedles'],
    ['他在手动研磨咖啡豆。','coffeeCrank'],
    ['我用线装订书页。','threadBoundVolume'],
    ['这是音叉。','tuningForkSplash'],
    ['这是牛顿摆。','newtonCradle'],
    ['这是潜望镜。','mirrorPeriscope'],
    ['这是小孔成像。','pinholeCandle'],
    ['这是验电器。','leafElectroscope'],
    ['这是虹吸管。','aquariumSiphon'],
    ['这是弹簧测力计。','springDynamometer'],
    ['这是暗房显影。','darkroomPrint'],
    ['这是电磁铁。','nailElectromagnet'],
    ['这是日晷。','gardenSundial'],
    ['这是过滤漏斗。','paperFilterFunnel'],
    ['这是风速计。','cupAnemometer'],
    ['这就是机会成本。','foregoneBird'],
    ['这里有幸存者偏差。','returningAirframe'],
    ['相关性不等于因果性。','twoEffectsOfHeat'],
    ['我们需要确定上下限。','boundedBounce'],
    ['这是一个反馈回路。','acousticFeedback'],
    ['这样容易因小失大。','sesameSlip'],
    ['这是沉没成本。','sunkenCapital'],
    ['这是边际收益递减。','lastSqueeze'],
    ['我们讨论锚定效应。','anchoredFlight'],
    ['这就是信息茧房。','echoCocoon'],
    ['这叫蝴蝶效应。','flutterStorm'],
    ['我们来到一间教室。','classroom'],
    ['这是公司的会议室。','conferenceRoom'],
    ['展厅里很安静。','exhibitionHall'],
    ['我家门口有个小菜园。','vegetablePlot'],
    ['我们到了机场候机厅。','departureLounge'],
    ['我们回到了学校食堂。','canteen'],
    ['这里是学生宿舍。','dormitory'],
    ['我走进了浴室。','bathroom'],
    ['我推开阳台的门。','balcony'],
    ['放学以后我们去了操场。','schoolTrack'],
    ['上周我们去了水族馆。','aquariumTunnel'],
    ['现在看一下客厅。','livingRoom'],
    ['我和妹妹一起扫地。','dustpanDuo'],
    ['两个人正在搭帐篷。','tentPitch'],
    ['三个小朋友在跳长绳。','longRopeLeap'],
    ['教练教孩子游泳。','kickboardLesson'],
    ['妈妈教孩子用筷子。','chopstickLesson'],
    ['老师教我弹钢琴。','pianoFingering'],
    ['她帮妹妹拉上了外套的拉链。','zipperHelp'],
    ['爸爸教孩子轮滑。','skateLesson'],
    ['我和妈妈一起包饺子。','dumplingPartners'],
  ]) assert.equal(shown(sentence).art, id, sentence)
})

test('a reservation or a room in the background cannot displace the action', () => {
  const places = new Set(rooms.map(([id]) => id))
  for (const sentence of [
    '我们的会议室预订系统上线了。',
    '打开教室管理系统。',
    '我们在会议室讨论预算。',
    '我在教室用粉笔写字。',
    '学校食堂的饭卡不好用。',
    '学生宿舍管理系统已经上线。',
    '宿舍管理员来分配房间了。',
    '我们用操场面积来换算。',
    '她在客厅里织围巾。',
    '我在阳台上给花浇水。',
    '这是一间虚拟会议室。',
    '操场上的足球被踢飞了。',
    '会议室里我们一起搭建帐篷。',
    '在食堂门口，妈妈把伞递给我。',
    '我在会议室装上了投影仪。',
  ]) assert.ok(!places.has(shown(sentence).art), sentence)
  assert.equal(shown('我家门口好安静。').art, 'home')
  assert.equal(shown('我在教室用粉笔写字。').art, 'chalkSticks')
})

test('the punchline and the visible emphasis agree, including under replay', () => {
  for (const [sentence, id, word] of [
    ['我又跑题了。','marginSprinter','跑题'],
    ['我这牛吹大了。','pumpUpTheCow','牛吹大了'],
    ['我的话匣子又关不上了。','chatterChest','关不上'],
    ['我又成复读机了。','echoReels','复读机'],
    ['我差点把自己绕晕。','giraffeDetour','绕晕'],
    ['我先卖个关子。','secretStall','卖个关子'],
    ['我又给自己挖坑了。','moleMakesRoom','挖坑'],
    ['哈哈，我举双手赞成。','otterVotesTwice','双手赞成'],
    ['我没忍住笑了。','popcornGiggle','没忍住笑'],
  ]) {
    const result = shown(sentence)
    assert.equal(result.art, id, sentence)
    assert.equal(result.word, word, sentence)
    for (const block of [{ reactions:false }, { speakerReactions:false }, { paperQuiet:true }]) {
      assert.notEqual(illustrationCue({ ...result.point, ...block })?.id, id, sentence)
    }
  }
  assert.equal(shown('我和你都不认识。').word, '都不认识')
  assert.equal(shown('天突然下起了雨。').word, '下起了雨')
})

test('an assertion, a correction, a quotation and a serious context do not invite a gag', () => {
  const comic = new Set(speechJokes.map(([id]) => id))
  for (const sentence of [
    '我举双手赞成。','我刚才说反了。','朋友说“我又跑题了”。',
    '同事转述我先卖个关子。','我又成复读机了，这里需要紧急救助。',
    '这篇文章引用了“我的话匣子又关不上了”。','你觉得我又跑题了吗？',
  ]) assert.ok(!comic.has(shown(sentence).art), sentence)
  const source = shown('我又跑题了。').point
  for (const block of [{ locked:true }, { role:'reported' }, { replyTo:'other' },
    { detail:'主持人说我又跑题了' }, { detail:'事故现场，我又跑题了' }]) {
    assert.ok(!comic.has(illustrationCue({ ...source, ...block })?.id))
  }
})
