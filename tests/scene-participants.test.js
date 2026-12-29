import test from 'node:test'
import assert from 'node:assert/strict'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { fillPlan, fillAccess } from '../src/engine/canvasFill.js'
import { stageView } from '../src/editorial.js'

const grant = { provider: 'gemini', status: { gemini: true } }
const access = fillAccess({ grant, limit: 1, photos: false })
const scenes = [
  ['志愿者', '引导', '游客'], ['木匠', '帮助', '石匠'], ['鼓手', '拥抱', '乐手'],
  ['孩子', '跟随', '人群'], ['球员', '迎接', '小朋友'], ['游客', '看望', '志愿者'],
  ['游客', '拜访', '木匠'], ['人群', '呼唤', '球员'], ['鼓手', '招呼', '乐手'],
  ['小朋友', '寻找', '蝴蝶'], ['白鹭', '绕过', '企鹅'], ['蜜蜂', '飞向', '萤火虫'],
]

function plan(text, prior, changes = {}, current = {}, displayed = text) {
  const initial = typeof prior === 'string' ? { text: prior, recorded: true } : prior
  const records = [initial, { text: text + '。', recorded: true, ...current }]
  const outline = [{ label: '户外活动', topicId: 't1', points: [displayed], pointSources: [1] }]
  const session = {
    id: 'visit', title: '活动安排', writer: 'deepseek', speech: 'aliyun', theme: 'ink', photos: {},
    records, outline, sources: { 户外活动: [1] }, ...access, ...changes,
  }
  const adapter = createShadow(session.id)
  adapter.sync(session.records, [{ id: 't1', label: '户外活动' }])
  const projection = projectStage(stageView(session), adapter, {})
  return fillPlan({ graph: projection.graph, session, rows: adapter.rows, projection,
    theme: session.theme, allowDraw: true, allowPhoto: true })
}

test('动作句的两位参与者只用重复确认的主角作示意，保留整句的方向', () => {
  const failures = []
  for (const [actor, action, other] of scenes) {
    for (const middle of [action, '正在' + action, action + '了']) {
      const text = actor + middle + other
      const { graph, queue } = plan(text, '刚刚说到' + actor + '。')
      const items = graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
      if (queue.length !== 1 || queue[0].kind !== 'illustration' || queue[0].brief !== actor ||
          items.length !== 1 || items[0].text !== text) failures.push(text)
    }
  }
  assert.deepEqual(failures, [])
})

test('单次提及、关系猜测、人名或缺乏公开授权不触发补图', () => {
  const before = '我们已经看到了游客。'
  const line = '游客迎接小朋友'
  const no = (...args) => assert.equal(plan(...args).queue.length, 0, JSON.stringify(args))
  for (const text of [
    '游客以及小朋友', '游客喜欢小朋友', '游客可能迎接小朋友', '游客不迎接小朋友', '游客张三小朋友',
    '游客会见小明', '游客代表小朋友', '游客希望小朋友', '游客看望自己', '游客等待游客',
    '游客比较小朋友', '游客准备迎接小朋友', '游客曾经是小朋友', '游客因为小朋友',
    '游客迎接小朋友吗', '游客欺骗小朋友', '游客伤害小朋友', '游客想见小朋友', '游客和小朋友',
    '游客迎接未确认的客人', '游客迎接小朋友号码', '游客迎接小朋友截图', '游客迎接小朋友的照片',
  ]) no(text, before)
  no(line, '我们说到木匠。')
  no(line, { text: before, recorded: false })
  no(line, before, fillAccess(null))
  no(line, before, { allowArt: false })
  no(line, before, { allowUpload: false })
  no(line, before, { photos: { 户外活动: 'data:image/webp;base64,AA==' } })
  no('游客说到小朋友', before, {}, {}, line)
  no(line, before, {}, { recorded: false })
  no(line, before, {}, { speaker: '游客' })
  for (const patch of [{ private: true }, { allowArt: false }, { allowUpload: false }, { partial: true },
    { withdrawn: true }, { draft: true }, { speakerReview: true }, { final: false }, { provisional: true }]) {
    no(line, { text: before, recorded: true, ...patch })
    no(line, before, {}, patch)
  }
})

test('两句完全重复也只绘制通用主角，图片标为示意并随授权和引用一起撤下', () => {
  const text = '鼓手拥抱乐手', prior = text + '。'
  const [slot] = plan(text, prior).queue
  assert.equal(slot.brief, '鼓手')
  const artJobs = [{
    slot: slot.identity, key: slot.key, theme: 'ink', provider: 'gemini',
    src: 'data:image/webp;base64,AA==',
  }]
  const items = (extra, current) => plan(text, prior, { artJobs, ...extra }, current)
    .graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
  const [point] = items()
  assert.equal(point.text, text)
  assert.equal(point.artSlot.kind, 'illustration')
  assert.equal(point.generated, true)
  assert.equal(point.generatedBy, 'gemini')
  assert.equal(point.image, artJobs[0].src)
  assert.equal(items({ allowArt: false }).some(p => p.image), false)
  assert.equal(items({ allowUpload: false }).some(p => p.image), false)
  assert.equal(items({}, { withdrawn: true }).some(p => p.image), false)
  assert.equal(items({}, { private: true }).some(p => p.image), false)
})
