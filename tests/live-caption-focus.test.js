import assert from 'node:assert/strict'
import test from 'node:test'
import { planField } from '../src/engine/plan.js'
import { captionFocus, voiceLines } from '../src/fieldVoice.js'
import { spokenDestination } from '../src/spokenReturn.js'

function board(old, current, revision = 1) {
  return {
    engineVersion: 2,
    revision,
    activeId: current ? 'next' : 'old',
    branches: [
      {
        id: 'main',
        label: '展览',
        groups: [{ items: [{ id: 'old', text: old }, ...(current ? [{ id: 'next', text: current }] : [])] }],
      },
    ],
  }
}

test('后到的改字不反复重置阅读时间，新卡按时接手并采用最新内容', () => {
  let plan = planField(board('入场路线'))
  for (let i = 1; i <= 25; i++) {
    plan = planField(board('路线' + i, '展厅' + i, i + 1), plan, null, {}, 100 * i)
    assert.equal(plan.targetId, 'old')
    assert.equal(plan.nextAt, 2600)
  }
  plan = planField(board('路线26', '展厅26', 27), plan, null, {}, 2600)
  assert.equal(plan.targetId, 'next')
  assert.equal(plan.text, '展厅26')
  assert.equal(plan.pending, null)
})

test('已读完的卡片不受高频候选替换干扰，手动锁定仍可取消跟随', () => {
  const initial = planField(board('入口'))
  let p = planField(board('入口', '展览'), initial, null, {}, 6000)
  assert.equal(p.nextAt, 6100)
  p = planField(board('入口', '展览安排'), p, null, {}, 6070)
  assert.equal(p.nextAt, 6100)
  const last = board('入口', '展览安排变更')
  assert.equal(planField(last, p, null, { manual: true }, 6110).pending, null)
  assert.equal(planField(last, p, null, {}, 6110).targetId, 'next')
})

const anchor = { id: 'a', label: '冰川研究进展' }
const world = { activeId: 'a', byId: new Map([['a', anchor]]) }
const camera = { captionHeight: 82, settled: true, world }
const first = { serial: 1, text: '接下来' }
const more = { serial: 1, text: '接下来介绍一下海滩捡垃圾的活动，大家周六下午在学校门口集合。' }

test('连续新发言先弱化旧节点，停顿、重复、提及当前主题、手动浏览、回访与清屏都不触发', () => {
  const start = captionFocus(null, camera, first, 0)
  const small = captionFocus(start, camera, more, 3900)
  assert.ok(!small.leading)
  assert.ok(!captionFocus(small, camera, more, 9900).leading)
  const leading = captionFocus(start, camera, more, 4300)
  assert.ok(leading.leading)
  assert.equal(JSON.stringify(leading).includes('捡垃圾'), false)
  assert.equal(world.activeId, 'a')
  assert.equal(captionFocus(leading, camera, { clear: true }, 5000), null)
  assert.ok(!captionFocus(leading, camera, { serial: 2, text: '冰川的情况' }, 5100).leading)
  const next = { activeId: 'b', byId: new Map([['b', { id: 'b', label: '新安排' }]]) }
  assert.ok(!captionFocus(leading, { ...camera, world: next }, more, 5300).leading)
  for (const settings of [
    { mode: { fit: true } },
    { settled: false },
    { world: { ...world, previewFocus: 'a' } },
  ]) {
    assert.equal(captionFocus(leading, { ...camera, ...settings }, more, 6000), null)
  }
})

test('中英混合名称只接受清楚回指的唯一完整名称，普通提及、歧义、否定与未说完均原地保留', () => {
  const node = { id: 'b', label: '卫星 X2' }
  const view = { activeId: 'a', nodes: [anchor, node] }
  const target = spokenDestination(view, '回到卫星x2，下面请看它的轨道')
  assert.deepEqual(target, { id: 'b', label: '卫星 X2', complete: true })
  for (const line of [
    '卫星X2，安排如下',
    '回到卫星 X2',
    '再看卫星 X2。',
    '回到卫星 X20。',
    '回到卫星 X2.5。',
    '回到卫星X2？',
    '回到卫星 X2，不对。',
  ]) {
    assert.equal(spokenDestination(view, line), null, line)
  }
  view.nodes.push({ id: 'c', label: '卫星x2' })
  assert.equal(spokenDestination(view, '回到卫星X2，'), null)
})

test('金额、正负、近似与单位随同一处语义强调换行', () => {
  for (const expression of ['83 块钱', '负三十元', '不是12.5美元', '−320.5 元', '零下十度', '大约两百多块']) {
    const caption = voiceLines('这里要注意，' + expression + '。', 10)
    assert.equal(caption.accent.word, expression)
    assert.equal(caption.visible.at(-1)[0].word, expression)
  }
})
