import test from 'node:test'
import assert from 'node:assert/strict'
import { illustrationCue, spreadDrawing } from '../src/pen/library.js'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'

const note = text => ({ id: 'p', panel: true, w: 600, kind: 'note', role: 'claim', text, label: text })
function projected(text, sceneMode) {
  const graph = {
    id: 'a', theme: 'ink', sceneMode, engineVersion: 2, reactions: true, narrated: true,
    activeId: 'p', title: '', links: [],
    branches: [{ id: 'b', label: '片段 1', groups: [{ id: 's', items: [{ id: 'p', text, role: 'claim' }] }] }],
  }
  stagePerformances(graph, ['p'])
  const row = layoutField(graph, { simpleMotion: true, scenes: true }).byId.get('p')
  if (row.penKey) {
    assert.ok(text.includes(row.penWord))
    assert.equal(illustrationCue(row)?.id, row.penKey)
  }
  return row.penKey ?? spreadDrawing(row.performance)?.[0]
}
const see = text => [illustrationCue(note(text))?.id, projected(text, 'talk'), projected(text, 'auto')]

const natural = [
  ['wokArc', '傍晚他妈在厨房里炒了菜。', '我姐刚才在家颠锅。'],
  ['rollerFleck', '他爸在院子里刷墙。', '她哥昨天粉刷了墙壁。'],
  ['seatClick', '刚上车，弟弟就扣上了安全带。', '一坐上车，她就系好安全带。'],
  ['seesawSwitch', '放学路上，兄弟俩玩跷跷板。', '回去的路上，两个孩子一起玩跷跷板。'],
  ['appleTwist', '第二站是农场，我们一起采摘苹果。', '上一站是果园，爸爸摘了个苹果。'],
  ['leashBounce', '他先带着豆豆到河边遛狗。', '清晨我牵着小白去小区遛小狗。'],
  ['petalOffer', '哥哥递给妹妹一束鲜花。', '我舅送给外婆一束花。'],
  ['wrenchHandover', '师傅递给徒弟一把扳手。', '我哥递给同事扳手。'],
]
for (const [id, ...examples] of natural) {
  test('口语中的实景动作保留原词 · ' + id, () => {
    for (const text of examples) assert.deepEqual(see(text), [id, id, id], text)
  })
}
test('口语中的地点、随行者和收件人不提供发起者，也不能盖过否定和来源', () => {
  const ids = new Set(natural.map(([id]) => id))
  for (const text of [
    '我爸的机器人在院子里刷墙。', '我姐提议我去炒菜。', '他妈说不要炒菜。', '他哥的同学准备刷墙。',
    '第一站是虚拟农场，她摘苹果。', '下一站是农场，我们去摘苹果。', '第一站是城堡，我们讨论摘苹果。',
    '第二站是农场，摘苹果。', '回家的路上，玩跷跷板。', '回家路上他独自玩跷跷板。',
    '没上车，她就系好安全带。', '一上飞机，我就系好安全带。', '一上车，请系好安全带。', '刚下车，他就系好安全带。',
    '带着小白去公园遛狗。', '他先带着虚拟角色到河边遛狗。', '她带着模型在游戏里遛小狗。',
    '手机递给外婆一束花。', '我给平台递给外婆一束花。', '我送给我一束花。', '我递给妹妹一束花的照片。',
    '我在直播间送给老师一束花。', '我在网上递给师傅一把扳手。', '我递给机器人一把扳手。',
    '她可能递给同事扳手。', '她引用“哥哥递给妹妹一束花”。', '我哥递给同事扳手？',
  ]) assert.ok(see(text).every(id => !ids.has(id)), text)
})
test('被截短的地点和转述仍受原话约束，严肃、手动和关闭贴图均优先', () => {
  for (const [id, text] of natural) {
    const base = note(text)
    for (const detail of ['这个故事里，', '我没说', '手机界面里，', '明天计划']) {
      assert.notEqual(illustrationCue({ ...base, detail: detail + text })?.id, id, text)
    }
    if (id === 'wrenchHandover') continue
    for (const flag of [{ paperQuiet: true }, { reactions: false }, { manual: true }, { private: true }])
      assert.notEqual(illustrationCue({ ...base, ...flag })?.id, id)
    assert.equal(illustrationCue(base, new Set([id]))?.id, undefined)
  }
})

test('称谓作接收人和重复自指分清，不能借用命令、下一站或角色扮演', () => {
  for (const [text, id] of [
    ['我递给我爸一束花。', 'petalOffer'], ['她递给我哥一把扳手。', 'wrenchHandover'],
    ['上班路上，姐弟俩一起玩跷跷板。', 'seesawSwitch'],
  ]) assert.deepEqual(see(text), [id, id, id], text)
  for (const text of [
    '我哥递给我哥扳手。', '奶奶送给奶奶一束花。', '我递给我一束鲜花。',
    '我带着小游戏去公园遛狗。', '上一站是仿真植物园，爷爷采苹果。',
    '刚下车我就系安全带。', '我送给叔叔一束花的表情。', '站在旁边的机器人给爷爷送鲜花。',
    '我听到旁白提到哥哥递给妹妹一束鲜花。', '我送给我爸一束花以后才知道了这件事。',
  ]) assert.ok(see(text).every(id => !natural.some(([drawing]) => drawing === id)), text)
})

test('递交物品的整句保留证据，允许在接收人和物品之间换行', async () => {
  const { motionPoint } = await import('../src/motionScore.js')
  for (const [label, tail] of [
    ['她递给爷爷一束花', '一束花'], ['我哥送给同事一束鲜花', '一束鲜花'],
    ['师傅递给徒弟一把扳手', '一把扳手'], ['我向姐姐递过一束花', '递过一束花'],
  ]) {
    const cue = illustrationCue(note(label))
    assert.ok(cue?.id, label)
    const shot = motionPoint({ ...note(label), compact: true, narratedExcerpt: true,
      penKey: cue.id, penWord: cue.word }, { id: 'c', label: '片段 1' })
    assert.equal(shot.parts.join(''), label)
    assert.equal(shot.parts[shot.anchor], tail)
    assert.ok(shot.parts.slice(0, shot.anchor).join('').length >= 2)
    assert.equal(shot.node.penWord, cue.word)
  }
})
