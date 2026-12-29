import test from 'node:test'
import assert from 'node:assert/strict'
import { liveDeepOutline } from '../server/providers.js'
import { illustrateRows } from '../src/motion/album.js'
import { judgeTurn } from '../src/engine/liveTurns.js'
import { createShadow } from '../src/engine/adapters.js'
import { analysisInput } from '../src/meetingGraph.js'
import { writerContext } from '../src/topicFlow.js'

function draw(text, word, picture = 'clock') {
  const row = { id: 'v1', text }
  const shots = []
  illustrateRows([row], [row], shots, new Map(), new Map([[row.id, { word, picture }]]))
  return shots[0]
}

async function direction(text, word) {
  const s = { title: '现场分享', engineVersion: 2, motionDirection: true, topicIndex: [], turns: [{ ref: 0, text }], text }
  const point = { ref: 0, text, quote: text, visual: { word, picture: 'clock' } }
  return liveDeepOutline({}, s, async () => ({ label: s.title, points: [point] }))
}

test('字面存在的状语不应被放大为时钟标题，正文和可核对的对象照常保留', async () => {
  for (const [text, word, object] of [
    ['大家拿到键盘随后就检查接口', '随后', '键盘'],
    ['我收下鲜花立即动身回家', '立即', '鲜花'],
    ['她拿好麦克风便开始试音', '便', '麦克风'],
  ]) {
    const result = await direction(text, word)
    assert.ok(result.outline.some((b) => b.points.includes(text)))
    assert.equal(result.visualCues, undefined)
    assert.equal(draw(text, word)?.word, object)
    const live = {
      id: 'sample', title: '主题交流', writer: 'deepseek', speech: 'aliyun', theme: 'ink', sceneMode: 'talk',
      records: [{ text, speaker: '听众', recorded: true }], outline: [], sources: {},
    }
    const shadow = createShadow(live.id, () => 300)
    shadow.sync(live.records)
    const start = text.indexOf(word)
    const visualCues = [{ index: 0, start, end: start + word.length, picture: 'clock' }]
    const refs = [0]
    const turn = judgeTurn({
      live, shadow, refs, context: analysisInput(live, refs), ticket: shadow.batch(refs),
      result: { ...result, visualCues }, previous: writerContext([], text),
    })
    assert.ok(turn.change?.outline.some((b) => b.points.includes(text)))
    assert.equal(turn.extras?.motionCues, undefined)
  }
})

test('真实约定、时段、日程、期限、时长及讲者明确的命名均可保留', async () => {
  for (const [text, word] of [
    ['我们已经作出约定', '约定'],
    ['周五我们去取样', '周五'],
    ['已经确认预约', '预约'],
    ['我们定在下午3点交接', '点'],
    ['会场的日程表公布了', '日程表'],
    ['本次展览的申请期限是周二', '期限'],
    ['大家休息二十分钟', '分钟'],
    ['摄影师准备了10秒', '秒'],
    ['我将这只挂钟命名为微光', '微光'],
  ]) {
    assert.equal((await direction(text, word)).visualCues?.[0].picture, 'clock', text)
    assert.equal(draw(text, word)?.word, word, text)
  }
})

test('数量和编号没有独立时间依据，否定、引述与此前误传也不能被升格为时钟标题', async () => {
  for (const [text, word] of [
    ['我用电脑上号查看进度', '上号'],
    ['我有一点疲倦', '一点'],
    ['小队拿到了三分球', '三分'],
    ['照片来自七号仓库', '七号'],
    ['门口挂着三年级的课表', '三年'],
    ['老师听说工期缩短', '工期'],
    ['我们并未确认预约', '预约'],
    ['上条关于期限的内容并不准确', '期限'],
    ['这是一条传闻。工期调整了', '工期'],
    ['我们公布了新时段。这是个反例', '时段'],
  ]) {
    assert.equal((await direction(text, word)).visualCues, undefined, text)
    const shot = draw(text, word)
    assert.equal(shot?.picture === 'clock' && shot.word === word, false, text)
  }
})

test('其他类别有强本地对象才回退，保留真实主题与词表外的合理建议', () => {
  assert.equal(draw('收拾好麦克风我快速地走了', '快速', 'cloud')?.word, '麦克风')
  assert.equal(draw('我捧着鲜花沿街走过', '鲜花', 'garden')?.word, '鲜花')
  assert.equal(draw('我捧着雏菊沿街走过', '雏菊', 'garden')?.word, '雏菊')
  assert.equal(draw('我们一起观赏了这部喜剧', '喜剧', 'cinema')?.picture, 'cinema')
})
