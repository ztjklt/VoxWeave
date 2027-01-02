import assert from 'node:assert/strict'
import test from 'node:test'
import { sceneObject } from '../src/pen/sceneObject.js'

// The first two arguments are the decision already made for this phrase.
// Suppressing a mismatch must never substitute a different object.
const readings = [
  ['cloud', '硬盘', 'platterDrive',
    ['剪辑室换了一块机械硬盘。', '档案保存在这块硬盘上。'],
    ['这是一块固态硬盘。', 'SSD 硬盘用来启动。', '云硬盘自动扩容。', '白色硬盘盒在桌面。']],
  ['meal', '便当', 'lunchTray',
    ['我们各自准备了便当。', '便当盒里装着饭团。'],
    ['这样做十分便当。', '顺便当一下向导。', '怎么便当怎么来。']],
  ['meal', '饭盒', 'lunchTray',
    ['食堂按班级分发饭盒。', '书包里有两个饭盒。'],
    ['饭盒清洗机正在运转。', '这次没有带饭盒。']],
  ['mail', '邮票', 'postMark',
    ['这枚邮票印着小鸟。', '他从小就收集邮票。'],
    ['《红色邮票》是本小说。', '这个零件只有邮票大小。', '需要电子邮票。']],
  ['sport', '运动鞋', 'trackShoe',
    ['大家都穿着运动鞋。', '社团给新队员发了运动鞋。'],
    ['她要买的是运动鞋带。', '先别看运动鞋。', '车库里有运动鞋架。']],
  ['engine', '主机', 'chipTower',
    ['师傅拆开了这台主机。', '办公室的电脑主机要升级。'],
    ['游戏主机接上电视了。', '虚拟主机可以迁移。', '船舶主机开始运转。']],
  ['engine', '硬件', 'chipTower',
    ['攒机需要先选硬件。', '工作站的硬件已经装好。'],
    ['校园的硬件条件不错。', '手机硬件正在迭代。', '这次只谈硬件。']],
  ['book', '翻译', 'languagePair',
    ['这本图册的翻译刚完成。', '机器翻译也能处理诗歌。'],
    ['机器指令的翻译与转码。', '我们正在测试翻译笔。', '先不要翻译这段话。']],
  ['cinema', '导演', 'directorSeat',
    ['舞台剧换了导演。', '她导演了一部短片。'],
    ['他导演了一场骗局。', '老师正在指导演员。', '这场闹剧由他导演。']],
  ['vital', '医院', 'clinicHall',
    ['医院门口新增了公交站。', '山脚下有一家医院。'],
    ['宠物医院刚开门。', '新建的是一家动物医院。', '上线的是互联网医院。']],
  ['sound', '听写', 'dictationPad',
    ['今天听写单词。', '这一节课是听写。'],
    ['今天听写作课。', '跳过听写环节。']],
  ['sound', '转录', 'dictationPad',
    ['这段访谈需要转录。', '口述史的音频转录已经完成。'],
    ['生物课正在学习转录。', '这次只谈转录。', '演讲刚结束，实验课上介绍转录。']],
  ['neural', '算法', 'branchLogic',
    ['调度算法很实用。', '声音识别算法已经升级。'],
    ['今天排除算法部分。', '这算法定节假日。', '算法是我写错的。']],
  ['garden', '山茶花', 'camellia',
    ['庭院里盛开着山茶花。', '她在画山茶花。'],
    ['山茶花油适合烹饪。', '柜台里放着山茶花香水。', '别画山茶花。']],
  ['river', '山村', 'mistVillage',
    ['支线铁路穿过山村。', '这首民歌来自山村。'],
    ['《山村》是画册的名字。', '这里不是山村。', '活动改在山村小学。']],
  ['sport', '体重', 'bathScale',
    ['队员正在记录体重。', '健身房添置了体重秤。'],
    ['它的整体重量增加了。', '我们集体重温这部电影。', '体重是笔误。']],
  ['sport', '俯卧撑', 'pushUp',
    ['教练正在讲解俯卧撑。', '热身后练习俯卧撑。'],
    ['取消今天的俯卧撑。', '需要一副俯卧撑支架。', '这一组是单手俯卧撑。']],
  ['meal', '餐具', 'flatware',
    ['客人自备餐具。', '大家把餐具洗干净了。'],
    ['餐具消毒机开始运转。', '抹布放在餐具收纳架上。', '只展示中式餐具。']],
]

for (const [picture, word, id, yes, no] of readings) {
  test('literal object ' + picture + ' / ' + word, () => {
    for (const text of yes) assert.equal(sceneObject(picture,word,text),id,text)
    for (const text of no) assert.equal(sceneObject(picture,word,text),undefined,text)
    assert.equal(sceneObject('scroll',word,yes[0]),undefined)
    assert.equal(sceneObject(picture,word,'换一件东西。'),undefined)
  })
}

test('words on the same picture cannot authorize each other', () => {
  for (const [picture,word,text] of [
    ['meal','餐具','餐具消毒机旁边放着便当。'],
    ['sport','健身','健身课上练习俯卧撑。'],
    ['sound','讲解','听录音讲解俯卧撑。'],
    ['garden','盛开','窗边的山茶花盛开了。'],
    ['engine','电脑','办公室的电脑主机。'],
    ['cloud','固态硬盘','这是固态硬盘。'],
    ['book','转录','演讲的转录。'],
    ['sound','翻译','文章的翻译。'],
    ['sound','转录','听写结束，转录开始。'],
    ['orbit','算法','这一段讲算法。'],
    ['toString','constructor','constructor'],
    ['mail',null,'邮票'], ['mail','邮票',null], ['mail','邮票',{}],
  ]) assert.equal(sceneObject(picture,word,text),undefined)
})

test('adjacent characters are not necessarily suffixes of the selected word', () => {
  for (const [picture,word,text,id] of [
    ['sound','听写','听写作业全部完成。','dictationPad'],
    ['sport','体重','体重要记录下来。','bathScale'],
    ['book','翻译','他在翻译机器学习的文章。','languagePair'],
    ['neural','算法','文章包含算法定义。','branchLogic'],
    ['sport','运动鞋','运动鞋带来了很好的缓冲。','trackShoe'],
    ['cinema','导演','导演过去学过表演。','directorSeat'],
  ]) assert.equal(sceneObject(picture,word,text),id,text)
})

test('ambiguous scope, accessories and alternate device types stay unassigned', () => {
  for (const [picture,word,text] of [
    ['cloud','硬盘','这台机器装了ＳＳＤ硬盘。'],
    ['cloud','硬盘','硬盘装好了，另一块硬盘还在途中。'],
    ['vital','医院','附近开了一家宠物专科医院。'],
    ['sound','转录','讲座结束。新章节叫转录。'],
    ['meal','便当','剧中角色在第二集领了便当。'],
    ['meal','餐具','一瓶餐具清洁剂。'],
    ['neural','算法','旧版删掉算法部分。'],
    ['cinema','导演','她一手导演的炒作。'],
    ['sport','俯卧撑','下一组做墙面俯卧撑。'],
    ['engine','硬件','电脑控制的是生产设备硬件。'],
  ]) assert.equal(sceneObject(picture,word,text),undefined,text)
})
