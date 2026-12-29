import test from 'node:test'
import assert from 'node:assert/strict'
import { correctionPatch } from '../src/corrections.js'
import { adjacentPublicFinals } from '../src/engine/publicNotice.js'
import { recordedExcerpt } from '../src/engine/recordedExcerpt.js'
import { unframedAdvice } from '../src/engine/evidence.js'
import { spokenExcerpt } from '../src/spokenExcerpt.js'

const reported = '值班代表回答说审核已经完成。'
const point = '可以直接发放车票'
const sentence = point + '。'
function recording(lines, writer = 'excerpt') {
  const records = lines.map((text, i) => ({
    text, recorded: true, speaker: '',
    at: '00:' + String(i * 4).padStart(2, '0'), to: '00:' + String(i * 4 + 3).padStart(2, '0'),
  }))
  return { speech: 'aliyun', writer, records, title: '录音画布', outline: [], sources: {} }
}
function capture(live) {
  const i = live.records.length - 1
  const state = live.writer === 'excerpt' ? { ...live, records: live.records.slice(0, i) } : live
  return recordedExcerpt(state, live.records[i], i)
}

test('未分人的邻接只用于暂缓公开，不能凭空绑定公告或署名', () => {
  const { records } = recording([reported, sentence])
  const [prior, row] = records
  assert.equal(adjacentPublicFinals(row, prior), false)
  assert.ok(unframedAdvice(row, point, records, 1))
  for (const changes of [
    { private: true }, { imported: true }, { speakerReview: 'uncertain' }, { speaker: '乙' },
    { withdrawn: true }, { hidden: true }, { to: undefined }, { partial: true },
  ]) {
    assert.equal(unframedAdvice(row, point, [{ ...prior, ...changes }, row], 1), false)
  }
})

test('实时摘录、额度用尽和连续转述都不提升省略来源的建议', () => {
  for (const writer of ['excerpt', 'deepseek']) {
    for (const lines of [[reported, sentence], [reported, '现场也没有异常。', sentence]]) {
      const live = recording(lines, writer)
      const next = capture(live)
      assert.equal(next.outline.length, 0)
      assert.ok(next.reason)
      assert.equal(live.records.at(-1).text, sentence)
    }
    for (const p of ['请务必留下检查记录', '楼顶可以看到江面', '侧门没有上锁，地面也没有积水']) {
      assert.ok(capture(recording([reported, p + '。'], writer)).outline.some(b => b.points.includes(p)))
    }
  }
  const [line] = recording([reported + sentence]).records
  assert.ok(!spokenExcerpt(line, 40)?.point?.includes(point))
})

test('编辑转述开头或者改回原稿时，重查有归属依赖的自动摘录', () => {
  const first = '早间服务已经开放。'
  const live = recording([first, sentence])
  Object.assign(live, capture(live))
  assert.ok(live.outline.some(b => b.points.includes(point)))
  const changed = correctionPatch(live, { index: 0, speaker: '', text: reported })
  assert.ok(!changed.outline.some(b => b.points.includes(point)))
  const restored = correctionPatch({ ...live, ...changed }, { index: 0, speaker: '', text: first })
  assert.ok(restored.outline.some(b => b.points.includes(point)))
})
