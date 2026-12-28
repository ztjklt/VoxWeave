import assert from 'node:assert/strict'
import test from 'node:test'
import { planningNotes } from '../src/engine/planningNotes.js'
import { fieldTextLimits } from '../src/live.js'

const row = (text, order) => ({ text, order, speaker: '发言人3', recorded: true })
const sea = row('海洋里面该死的东西应该都死光光了', 28)
const study = row('所以我们通过研究规划跟环境影响评价其实发现其实我国的环境法里面其实也留下了不少的空间去给公众去参与', 29)
const early = row('可是其中一个关键就是必须非常早去参加', 30)
const look = row('有多早了其实大家看一下我背后的流程图', 31)
const chart = row('这个流程图其实是我们机构用了几年时间整理出来跟生态相关的一些规划的一个流程', 32)
const corner = row('大家看一下这个图的左向角', 33)
const project = row('如果一个地方政府想要发展或是建策一个项目的话其实它中间得走很多很多部门的流程的', 34)
const step = row('走完这个流程去到底大家看一下那个就是环境影响评价的那个部分', 35)
const condition = row('做完这个部分才可以动工的', 36)
const joined = row(step.text + condition.text, 35)

function check(current, previous, before, label, point) {
  assert.deepEqual(planningNotes(current, previous, before), { label, points: [point] })
  assert.ok(current.text.includes(point))
  assert.ok(label.length <= fieldTextLimits.heading && point.length <= fieldTextLimits.point)
}

test('实听十四版的发现保留讲者和研究范围，流程图保留机构及已经整理的时态', () => {
  check(study, sea, undefined, '讲者的规划与环评研究发现', '我国的环境法里面其实也留下了不少的空间去给公众去参与')
  check(chart, look, early, '生态规划流程图', chart.text)
  for (const [current, previous] of [[early, study], [look, early], [corner, chart], [project, corner]]) {
    assert.equal(planningNotes(current, previous), undefined)
  }
})

test('十四版合句与十三版拆句均保留“做完才可以”的开工前提，仅摘当前定稿', () => {
  check(joined, project, corner, '流程中的环评', '那个就是环境影响评价的那个部分做完这个部分才可以动工的')
  assert.equal(planningNotes(step, project, corner), undefined)
  check(condition, step, project, '流程中的环评', condition.text)
})

test('等义语序和自然标点也能匹配，未提及的环节和开工事实均不推断', () => {
  const prior = row('下面来看这张图', 1)
  for (const [text, label, point] of [
    ['我们研究了规划与环评发现，我国环境法为公众参与留有一定空间。', '讲者的规划与环评研究发现', '我国环境法为公众参与留有一定空间'],
    ['这张流程图是我们团队花了三年梳理出来的生态规划流程。', '生态规划流程图'],
    ['请大家看一下，这一步是环评环节，完成这一环节之后才能开工。', '流程中的环评', '这一步是环评环节，完成这一环节之后才能开工'],
    ['完成环境影响评价之后，项目才可以开工。', '环评与开工'],
    ['环评完成后才能动工。', '环评与开工'],
  ]) check(row(text, 2), prior, undefined, label, point ?? text.slice(0, -1))
  for (const text of ['已经动工了', '做完这部分才可以动工', '如果项目通过环评就能动工', '环评做完后已经动工',
    '应该是环境影响评价', '一到两年吧', '本团队希望梳理生态规划流程']) {
    assert.equal(planningNotes(row(text, 2), prior), undefined, text)
  }
})

test('疑问、传闻、改口、假设、错字及失去所指的“这个部分”不出事实卡', () => {
  for (const current of [study, chart, joined, condition]) {
    const prior = current === condition ? step : row('我们看一下这个流程', current.order - 1)
    for (const text of ['如果' + current.text, '有人说' + current.text, '“' + current.text + '”',
      current.text + '吗？', current.text + '，不对我说错了', '不是' + current.text]) {
      assert.equal(planningNotes({ ...current, text }, prior), undefined, text)
    }
    for (const frame of ['我想确认一下', '下面只是个反例', '假如这条消息属实', '如果这个项目通过', '下面是别人的原话', '他的原话是：']) {
      assert.equal(planningNotes(current, row(frame, current.order - 1)), undefined, frame)
      assert.equal(planningNotes(current, prior, row(frame, current.order - 2)), undefined, frame)
    }
  }
  for (const prior of [row('这里是财政审批的那个部分', 35), row(step.text + '和施工许可', 35), { ...step, text: step.text.replace('评价', '平价') }]) {
    assert.equal(planningNotes(condition, prior, project), undefined)
  }
  assert.equal(planningNotes({ ...study, text: study.text.replace('发现', '猜测') }, sea), undefined)
  assert.equal(planningNotes({ ...joined, text: joined.text.replace('才可以动工', '还不能动工') }, project, corner), undefined)
})

test('仅接受同人、相邻、可公开的定稿，暂停太久或隔了一条也不绑定指代', () => {
  assert.equal(planningNotes(condition), undefined)
  for (const flags of [{ speaker: '发言人1' }, { partial: true }, { private: true }, { withdrawn: true }, { speakerReview: true }]) {
    assert.equal(planningNotes({ ...condition, ...flags }, step), undefined)
    assert.equal(planningNotes(condition, { ...step, ...flags }), undefined)
  }
  assert.equal(planningNotes(condition, { ...step, order: 34 }), undefined)
  assert.equal(planningNotes({ ...condition, at: 300 }, { ...step, to: 291.5 }), undefined)
})
