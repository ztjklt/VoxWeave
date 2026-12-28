import { test } from 'node:test'
import assert from 'node:assert/strict'
import { localDictationNotes } from '../server/fieldDraft.js'
import { qwenOutline } from '../server/providers.js'
import { withholdRecordedOutline } from '../src/topicFlow.js'

const branch = (label, ...points) => ({ label, points })
const heading = '动植物保护'
const intro = '本地特有的动植物保护和发展这两个方向该怎么办'
const question = '保护和发展这两个方向该怎么办？'
const invented = ['明确本地物种清单', '划定核心保护区', '开展定期监测']

test('动词后同一分句还有受邀人时不能截在邀请，名词用法和完整邀请保留', () => {
  const source = '其实我们是完全可以通过在两会里面邀请人大代表或是正确委员'
  assert.deepEqual(localDictationNotes(source, [branch('两会', '我们是完全可以通过在两会里面邀请')]), [])
  for (const point of ['我们可以书面邀请居民代表参加座谈', '居民代表已经接受了邀请']) {
    const item = branch('居民代表', point)
    assert.deepEqual(localDictationNotes(point + '，座谈时间另行通知', [item]), [item])
  }
})

test('独立举例转场不上屏，已分享的事实和随后的独立事实仍可摘录', () => {
  for (const cue of ['比如说拿东山口的家案来分享', '拿某个例子来分享']) {
    assert.deepEqual(localDictationNotes(cue, [branch(cue.includes('东山口') ? '东山口' : '例子', cue)]), [])
  }
  const next = branch('车站', '车站已经恢复通车')
  assert.deepEqual(localDictationNotes('比如说拿车站的案例来分享，' + next.points[0], [
    branch('车站', '比如说拿车站的案例来分享', ...next.points),
  ]), [next])
  const fact = branch('案例', '居民在会上分享了两个案例')
  assert.deepEqual(localDictationNotes(fact.points[0], [fact]), [fact])
})

test('状态词不能直接充当去做的动作，地点并列的会见不作为明确事实', () => {
  const question = '发现了这次个案之后怎么去干净呢?'
  assert.deepEqual(localDictationNotes(question, [branch('个案', question)]), [])
  const sites = '上面会见会展中心、旅游中心等等'
  for (const point of [sites, '上面会见会展中心']) {
    assert.deepEqual(localDictationNotes(sites, [branch('会展中心', point)]), [])
  }
  const parks = '那里会见物流园区和工业园区'
  assert.deepEqual(localDictationNotes(parks, [branch('园区', parks)]), [])
  for (const [label, point] of [
    ['个案', '发现了这次个案之后怎么去跟进呢？'],
    ['水源', '怎么去干净的水源取样呢？'],
    ['水池', '水池怎么清理才干净呢？'],
    ['会展中心', '上面会见会展中心、旅游中心的两位代表'],
    ['会展中心', '双方约定在会展中心会见代表'],
    ['服务中心', '那里会建服务中心和换乘中心'],
  ]) {
    const fact = branch(label, point)
    assert.deepEqual(localDictationNotes(point, [fact]), [fact], point)
  }
})

test('清楚说出的编号查阅步骤保留原句和页面，不能据此改写另一句或从提问中补答', () => {
  const clear = '第二步就是关注相关的部门的公示页面'
  const fact = branch('公示页面', clear)
  for (const text of [clear, '发现了这次个案之后怎么去干净呢?\n' + clear])
    assert.deepEqual(localDictationNotes(text, []), [fact])
  assert.deepEqual(localDictationNotes(clear, [branch('部门', '关注相关的部门')]), [fact])
  const school = '第三步先核对学校的通知栏'
  assert.deepEqual(localDictationNotes(school, []), [branch('通知栏', school)])
  for (const text of ['如果' + clear, clear + '吗？', '有人说' + clear, '口误，' + clear,
    '刚才有人建议\n' + clear, '没有这一步。\n' + clear, '如果入口撤掉怎么查阅？\n' + clear]) {
    assert.deepEqual(localDictationNotes(text, []), [], text)
  }
  const other = branch('公司页面', '这家公司的公司页面已经更新')
  assert.deepEqual(localDictationNotes(other.points[0], [other]), [other])
})

test('实听的比较问句保留两个比较对象与程度，只补同一句内的原字', () => {
  const first = '其实为什么我们做滨海湿地的保护'
  const question = first + '跟历史旧城区的保护有点相似'
  const source = question + '是在规划的过程当中我们都发现一些我们觉得很珍贵 很重要的事情'
  const expected = branch('滨海', question + '？')
  assert.deepEqual(localDictationNotes(source, [branch('滨海', first)]), [expected])
  assert.deepEqual(localDictationNotes(source, [branch('滨海', '我们做滨海湿地的保护？')]), [])
  const why = '为什么北站的排水方案'
  const complete = why + '与南站的排水方案大致相同'
  assert.deepEqual(localDictationNotes(complete + '？', [branch('北站', why + '？')]), [branch('北站', complete + '？')])
  for (const text of [
    complete + '还是仅仅外观接近',
    complete + '的说法一直没有得到核实',
    '他们的问题是' + complete,
    why + '，另外两个泵站的设计与南站几乎相同',
    why + '原因是两份报告与之前的结论相同',
    why + '与南站的排水方案',
    complete + '，刚才说错了',
  ]) assert.deepEqual(localDictationNotes(text, [branch('北站', why)]), [], text)
  const separate = branch('北站', '为什么北站需要增设水泵？')
  assert.deepEqual(localDictationNotes(separate.points[0] + '南站与北站的面积相似。', [separate]), [separate])
})

test('实听的转场保留原记录，单独的回访提示不出卡，实际返程事件仍可摘录', () => {
  const cue = 'OK 高兴回到东山口这个岸'
  for (const point of [cue, '回到东山口这个岸'])
    assert.deepEqual(localDictationNotes(cue, [branch('东山口', point)]), [])
  const line = '好，我们再回到南港这个案例。'
  const fact = branch('南港', '勘察队回到南港后记录了潮位')
  assert.deepEqual(localDictationNotes(line + '\n' + fact.points[0], [
    branch('南港', '我们再回到南港这个案例', ...fact.points),
  ]), [fact])
  for (const text of ['我很高兴回到南港', 'OK 高兴回到南港这个站参加交接', '我们回到南港解决了这个问题', '好，我们回到南港核查这个问题']) {
    const whole = branch('南港', text)
    assert.deepEqual(localDictationNotes(text, [whole]), [whole])
  }
})

test('十三版转场的单一地点不能独自组成“之间”，范围和后续现场动作仍可摘录', () => {
  const cue = 'OK 高兴回到东山口之间'
  for (const point of [cue, '高兴回到东山口之间', '回到东山口之间']) {
    assert.deepEqual(localDictationNotes(cue, [branch('东山口', point)]), [])
  }
  const next = '渡口恢复通航'
  const row = '好，很高兴回到月牙湾之间，' + next
  assert.deepEqual(localDictationNotes(row, [
    branch('月牙湾', '很高兴回到月牙湾之间'), branch('渡口', next),
  ]), [branch('渡口', next)])
  for (const [label, point] of [
    ['东山口', 'OK 高兴回到东山口'],
    ['月牙湾', '好，我们再回到月牙湾看看'],
    ['南港', 'OK 高兴回到南港和北港之间'],
    ['路口', '好，很高兴回到两个路口之间'],
    ['街区', '好，我们再回到相邻街区之间'],
    ['南港', '我们已经回到南港与水库之间重新测量水位'],
    ['东山口', '回到东山口之后我们记录了客流'],
  ]) assert.deepEqual(localDictationNotes(point, [branch(label, point)]), [branch(label, point)], point)
})

test('听写口头衔接不另立分词破碎的短标题，也不展示停在指示词上的摘录', () => {
  for (const [title, text] of [
    ['整绑', '可是我们整绑了'],
    ['文号', '大家留意一下这个文件的文号是GBT的这个'],
  ]) assert.deepEqual(localDictationNotes(text, [branch(title, text)]), [])
  for (const [title, text] of [['成功', '可是我们成功了'], ['文号', '文件的文号已经公布']]) {
    const item = branch(title, text)
    assert.deepEqual(localDictationNotes(text, [item]), [item])
  }
})

test('机构名保留逐字称谓，截在目的地之前的听写不出卡', () => {
  const source = '是金星会的传教士先见陪到男女学校远广的神学院和他的礼堂'
  for (const label of ['金星', '金星会'])
    assert.deepEqual(localDictationNotes(source, [branch(label, '是金星会的传教士先见陪到')]), [])
  const full = '晨光会的代表已经赶到学校'
  assert.deepEqual(localDictationNotes(full, [branch('晨光', full)]), [branch('晨光会', full)])
  const arrived = '消防员已经到达现场'
  assert.deepEqual(localDictationNotes(arrived, [branch('消防', arrived)]), [])
  assert.deepEqual(localDictationNotes(arrived, [branch('消防员', arrived)]), [branch('消防员', arrived)])
  for (const [label, point] of [
    ['金星', '金星会在日落后出现'],
    ['代表', '代表已经赶到'],
  ]) assert.deepEqual(localDictationNotes(point + '，会议随即开始', [branch(label, point)]), [branch(label, point)])
})

test('同句里的时间从句不能单列，地铁站的拆迁条件可以逐字摘录', () => {
  const source = '而且穿过了这个街区的底下之后为了建一个在这个区的旁边建一个地铁站就需要拆迁部分的房子包括陈树人纪念馆和越树区图书馆'
  const fragment = '而且穿过了这个街区的底下之后'
  const fact = branch('地铁站', '建一个地铁站就需要拆迁部分的房子')
  assert.deepEqual(localDictationNotes(source, [branch('街区', fragment)]), [])
  assert.deepEqual(localDictationNotes(source, [branch('地铁站', fragment, ...fact.points)]), [fact])
  const date = branch('工期', '工期定在汛期结束之后')
  assert.deepEqual(localDictationNotes(date.points[0], [date]), [date])
})

test('发布渠道说到公布了就断开时不出卡，明确的发布事项与前置的受事保留', () => {
  const first = '广州地铁的官方微博就公布了'
  const next = '越秀区图书馆跟陈树人纪念馆其实都会保留下来站不拆迁而且它那个地铁站的规划会重新再规划征求公众意见'
  for (const source of [first, first + '\n' + next, first + '换乘方案']) {
    assert.deepEqual(localDictationNotes(source, [branch('广州', first)]), [])
  }
  const whole = first + '换乘方案'
  assert.deepEqual(localDictationNotes(whole, [branch('广州', whole)]), [branch('广州地铁', whole)])
  for (const point of ['修订方案已经公布了', '修订方案已经在官方微博公布了']) {
    const fact = branch('修订方案', point)
    assert.deepEqual(localDictationNotes(point, [fact]), [fact])
  }
})

test('连接词和泛指重点不能成为标题，标题不能借用摘录后面另一件事的名词', () => {
  const source = '可是关键在于这个图的右边其实大家会看到几个不同颜色的圈圈'
  assert.deepEqual(localDictationNotes(source, [branch('可是关键', '可是关键在于这个图的右边')]), [])
  assert.deepEqual(localDictationNotes('样品已经送到实验室，报告则留在办公室', [branch('报告', '样品已经送到实验室')]), [])
  const fact = branch('取水口', '取水口位于示意图的右边')
  assert.deepEqual(localDictationNotes('可是' + fact.points[0], [fact]), [fact])
})

test('13:29 的否定宾语单独或合批都不能摘成肯定要点，整句保留听写原字', () => {
  const lead = '可是大家留意一下这个文件的文号是GBT的这个其实就是它是国家标准可是只是推占而已就没有法律的'
  for (const [prefix, noun, full] of [
    [lead, '抢击性要求', '没有法律的抢击性要求'],
    ['这份文件没有法律的', '强制性要求', '这份文件没有法律的强制性要求'],
    ['这个项目并不具备', '现场实施条件', '这个项目并不具备现场实施条件'],
  ]) {
    const orphan = branch(noun.slice(0, 2), noun)
    const whole = branch(noun.slice(0, 2), full)
    for (const text of [noun + '。', prefix + '\n' + noun + '。', prefix + noun + '。']) {
      assert.deepEqual(localDictationNotes(text, [orphan]), [], text)
    }
    assert.deepEqual(localDictationNotes(prefix + noun + '。', [whole]), [whole])
  }
  const fact = branch('项目', '这个项目有强制性要求')
  assert.deepEqual(localDictationNotes(fact.points[0], [fact]), [fact])
})

test('十三版增听了肯定动词的后半句，单发、合批、粘连定稿都不能发布任一立场', () => {
  const lead = '可是大家留意一下这个文件的文号是GBT的这个其实就是它是国家标准可是只是推占而已就没有法律的'
  for (const [prefix, tail, label] of [
    [lead, '有强制性要求', '强制'],
    ['目前并不具备', '具备实施条件', '条件'],
  ]) {
    const excerpt = branch(label, tail)
    for (const source of [tail + '。', prefix + '\n' + tail + '。', prefix + tail + '。'])
      assert.deepEqual(localDictationNotes(source, [excerpt]), [], source)
    const broken = prefix.slice(-5) + tail
    assert.deepEqual(localDictationNotes(prefix + tail, [branch(label, broken)]), [])
    assert.deepEqual(localDictationNotes(prefix + tail, [branch(label, prefix + tail)]), [])
  }
  for (const text of ['不过有强制性要求。', '有，强制性要求。', '没有法律的其实有强制性要求。']) {
    assert.deepEqual(localDictationNotes(text, [branch('强制', text, '有强制性要求')]), [])
  }
  const next = branch('报告', '检测报告已在官网发布')
  assert.deepEqual(localDictationNotes(lead + '\n有强制性要求。' + next.points[0], [
    branch('强制', '有强制性要求'), next,
  ]), [next])
})

test('有明确对象的肯定规范仍可摘录，矛盾不能在省略对象后冒充另一条要求', () => {
  const pos = '新条例有强制性要求'
  for (const source of [pos + '。', '旧文件没有强制性要求。\n' + pos,
    '此前没有法律的\n' + pos]) {
    assert.deepEqual(localDictationNotes(source, [branch('强制', pos)]), [branch('强制', pos)])
  }
  assert.deepEqual(localDictationNotes(pos, [branch('强制', '有强制性要求')]), [branch('强制', pos)])
  const clash = '该文件没有强制性要求但又有强制性要求'
  assert.deepEqual(localDictationNotes(clash, [branch('强制', clash, '该文件没有强制性要求')]), [])
  const neg = '该项标准没有法律的强制性要求'
  assert.deepEqual(localDictationNotes(neg, [branch('标准', neg)]), [branch('标准', neg)])
  const question = branch('强制', '有强制性要求，对不对？')
  assert.deepEqual(localDictationNotes(question.points[0], [question]), [question])
  const fact = branch('新校区', '新校区有三间实验室')
  assert.deepEqual(localDictationNotes(fact.points[0], [fact]), [fact])
})

test('跨行否定只约束相邻宾语，条件后件不单独摘出，后续事实与明确换题可保留', () => {
  const fact = branch('报告', '复核报告已经公开')
  const rejected = branch('开工', '必须推迟开工')
  for (const cut of ['，', '。', '']) {
    const source = '如果目前并不具备\n实施条件' + cut + '就必须推迟开工。复核报告已经公开。'
    assert.deepEqual(localDictationNotes(source, [rejected, fact]), [fact])
  }
  for (const rest of ['实施条件。', '实施条件，', '换个话题，', '']) {
    const text = '目前并不具备\n' + rest + fact.points[0]
    assert.deepEqual(localDictationNotes(text, [fact]), [fact])
  }
})

test('摘录保留外层否认与内层指控，也保留独立事实和条件句', () => {
  for (const [label, source, allegation] of [
    ['环境影响评估', '我们不认可这个项目没有做环境影响评估', '这个项目没有做环境影响评估'],
    ['砍伐许可', '我们没说他们没有拿到砍伐许可', '他们没有拿到砍伐许可'],
    ['规划', '代表并不相信规划不会改变', '规划不会改变'],
  ]) {
    assert.deepEqual(localDictationNotes(source, [branch(label, allegation)]), [])
    const whole = branch(label, source)
    assert.deepEqual(localDictationNotes(source, [whole]), [whole])
  }
  const fact = branch('环评', '这个项目没有做环评')
  assert.deepEqual(localDictationNotes('这个项目没有做环评。', [fact]), [fact])
  const conditional = branch('报告', '如果报告没有签字就继续核实')
  assert.deepEqual(localDictationNotes(conditional.points[0], [conditional]), [conditional])
  assert.deepEqual(localDictationNotes(conditional.points[0], [branch('报告', '报告没有签字')]), [])
})

test('同一项目连续报工期与规模时，摘录保留两项数量，独立主语不受影响', () => {
  for (const [source, label, first] of [
    ['一个工程一修几年一修几百公里', '工程', '一个工程一修几年'],
    ['这段铁路一修3年，一铺200公里', '铁路', '这段铁路一修3年'],
    ['一个田海商务一搞几年一填几百公顷的', '田海', '一个田海商务一搞几年'],
  ]) assert.deepEqual(localDictationNotes(source, [branch(label, first)]), [], source)
  const broken = '一个田海商务一搞几年一填几百公顷的'
  for (const label of ['田海', '田海商务', '公顷'])
    for (const p of [broken, broken + '。', broken.slice(0, -1)])
      assert.deepEqual(localDictationNotes(broken + '。', [branch(label, p)]), [])
  const older = '一个填海商务一搞几年一填几百公顷的'
  assert.deepEqual(localDictationNotes(older, [branch('填海', older.slice(0, -1))]), [])
  for (const [label, point, source = point] of [
    ['工程', '一个工程一修几年一修几百公里'],
    ['铁路', '这段铁路一修3年，一铺200公里'],
    ['工程', '一个工程一修几年', '一个工程一修几年，另一条路长几百公里'],
    ['工程', '一个工程一修几年', '一个工程一修几年，一户几亩地就够了'],
    ['商务项目', '一个商务项目一搞几年一填几百公顷', '一个商务项目一搞几年一填几百公顷的'],
    ['工程', '如果工程一修几年，该怎么办？'],
  ]) assert.deepEqual(localDictationNotes(source, [branch(label, point)]), [branch(label, point)], source)
})

test('条件摘录保留备选动作与后件，保留完整问句及后续独立陈述', () => {
  const source = '如果一个地方政府想要发展或是建设一个项目的话其实它中间得走很多很多部门的流程的'
  for (const first of ['如果一个地方政府想要发展', '如果一个地方政府想要发展或是建设一个项目',
    '如果一个地方政府想要发展或是建设一个项目的话'])
    assert.deepEqual(localDictationNotes(source, [branch('政府', first)]), [])
  for (const [label, point, row = point] of [
    ['园区', '如果园区要扩建或是搬迁的话就要征求意见'],
    ['园区', '如果园区要扩建或是搬迁，该怎么办？'],
    ['工程', '如果工程延期就公布新工期', '如果工程延期就公布新工期，另一个项目按时开工'],
    ['报告', '复核报告已经公开', source + '。复核报告已经公开。'],
  ]) assert.deepEqual(localDictationNotes(row, [branch(label, point)]), [branch(label, point)], row)
})

test('时间比较句开头孤立的两字听写不足以立题，保留有依据的主题和问句', () => {
  const row = '创景这次时间点越早去给部门提建议其实越能改良一个规划的工程'
  assert.deepEqual(localDictationNotes(row, [branch('创景', '创景这次时间点越早去给部门提建议')]), [])
  for (const [label, point, source = point] of [
    ['时间点', row.slice(2), row],
    ['腾讯', '腾讯这次公布季度报告'],
    ['时间点', '这次时间点为什么选在周一？'],
  ]) assert.deepEqual(localDictationNotes(source, [branch(label, point)]), [branch(label, point)], source)
})

test('听写分行时未完的问句不能替下一行给出答案，后续事实和新话题可摘录', () => {
  const lead = '我想向现场同事确认一下是不是'
  const tail = branch('河涌', '还有三条原生态的河涌还活着')
  const next = branch('样品', '样品已经送到实验室')
  const text = [lead, tail.points[0], next.points[0]].join('\n')
  assert.deepEqual(localDictationNotes(text, [tail, next]), [next])
  assert.deepEqual(localDictationNotes(lead + '\n换个话题，' + next.points[0], [next]), [next])
  assert.deepEqual(localDictationNotes('样品到了吗？\n' + next.points[0], [next]), [next])
})

test('小模型用原话中的词编造做法时，大屏不接收新行动，逐字问句仍可显示', () => {
  const claim = branch('创意传递', '通过媒体发布设计稿', '公开征集市民意见', '定期举办线下分享会')
  assert.deepEqual(localDictationNotes('传递创意\n改变世界。', [claim]), [])
  assert.deepEqual(localDictationNotes('有人说只有通过媒体或专家来带领才有可能做到', [claim]), [])
  assert.deepEqual(localDictationNotes(intro, [branch(heading, ...invented, question)]),
    [branch(heading, question)])
})

test('相同的动词、机构或地点不足以证明一个结论，不能忽略条件和时态', () => {
  for (const [source, point] of [
    ['湿地不会被推平', '湿地会被推平'],
    ['他们计划把湿地推平', '把湿地推平'],
    ['有人说湿地已经被推平', '湿地已经被推平'],
    ['听说东山口可能要拆迁', '东山口可能要拆迁'],
    ['湿地已经被推平了吗？', '湿地已经被推平了'],
    ['口误，湿地已经被推平了', '湿地已经被推平了'],
    ['东面湿地已经被填埋，西面湿地已经修复', '东面湿地已经修复'],
    ['今天讨论湿地\n已经修复了老街', '湿地已经修复了'],
    ['如果他们答应补种700亩红树', '他们答应补种700亩红树'],
    ['他们答应补种700亩红树', '补种700亩红树'],
  ]) assert.deepEqual(localDictationNotes(source, [branch('湿地', point)]), [], source)
  const literal = branch('东山口', '广州人一听说东山口可能要拆迁都反应比较大')
  assert.deepEqual(localDictationNotes('所以广州人一听说东山口可能要拆迁都反应比较大', [literal]), [literal])
})

test('本机收音只发一次摘录请求，不做可能补写新内容的二次润色，未验证结果沿用暂不上屏路径', async (t) => {
  const previous = [branch('城市规划', '公众可以参与规划讨论')]
  let count = 0
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('tags')) return Response.json({ models: [{ name: 'qwen3:4b', details: { format: 'gguf' } }] })
    count++
    assert.match(JSON.parse(options.body).messages[0].content, /不回答问题/)
    const content = JSON.stringify({ branches: [branch(heading, ...invented)] })
    return Response.json({ message: { content } })
  })
  const text = '城市的发展为经济带来了繁荣。' + intro
  const reply = await qwenOutline({ liveDictation: true, title: '城市规划', text, previous })
  assert.equal(count, 1)
  assert.equal(withholdRecordedOutline(reply, previous, [{ recorded: true, text }]), true)
  assert.deepEqual(reply[0], previous[0])
})

test('不能换项目、增加完成语气、从申请书摘出结论，或略过确认和收回', () => {
  for (const [source, label, text] of [
    ['东山口的环评已经获批。滨海湿地的环评还没批。', '滨海湿地', '环评已经获批'],
    ['项目方砍七百亩红树的申请', '红树', '项目方砍了七百亩红树'],
    ['项目方砍七百亩红树的申请', '红树', '项目方砍七百亩红树'],
    ['我想确认一下，环评报告已经获批了，对吧', '环评报告', '环评报告已经获批了'],
    ['环评已经获批。\n口误，刚才那句我收回。', '环评', '环评已经获批'],
    ['约一千七百亩红树被砍', '红树', '七百亩红树被砍'],
  ]) assert.deepEqual(localDictationNotes(source, [branch(label, text)]), [], source)
})

test('只补全同一条原声里有明确问法的短问句，其他发言不能替它作答', () => {
  const result = localDictationNotes(intro, [branch('动植物', '本地特有的动植物保护', ...invented)])
  assert.deepEqual(result, [branch('动植物', intro + '？')])
  const heading = '东山口'
  const street = '这个路线刚好会穿过东山口的一个历史文化街区'
  assert.deepEqual(localDictationNotes(street + '\n项目已经获批', [
    branch(heading, street, '项目已经获批'),
  ]), [branch(heading, street)])
  assert.deepEqual(localDictationNotes('大家听说过东山口拆迁的请举手', [
    branch(heading, '大家听说过东山口拆迁'),
  ]), [])
  assert.deepEqual(localDictationNotes('传递创意\n改变世界。', [branch('创意', '传递创意')]), [])
  assert.deepEqual(localDictationNotes('为了10号线项目查了一下规划，已经规划会建的铁路有11条', [
    branch('10号线', '已经规划会建的铁路有11条'),
  ]), [])
})

test('保留整句超过二十字的录音摘录，再整理时不能把已听到的后半句话当成新增或删减', async (t) => {
  const point = '这个路线刚好会穿过东山口的一个历史文化街区'
  const previous = [branch('规划', '广州的城市规划要听取更多当地居民和街坊的意见')]
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.endsWith('tags')) return Response.json({ models: [{ name: 'qwen3:4b', details: { format: 'gguf' } }] })
    const content = JSON.stringify({ branches: [branch('东山口', point)] })
    return Response.json({ message: { content } })
  })
  const result = await qwenOutline({ liveDictation: true, title: '城市规划', text: point, previous })
  assert.deepEqual(result, [...previous, branch('东山口', point)])
})
