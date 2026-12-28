import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { outlineRequest, fieldSummary } from '../scripts/motion/model-smoke.mjs'
import { createGroup2 } from '../server/visualStrategy.js'
import { motionDraftPrompt, motionDirectionPrompt } from '../server/fieldDraft.js'
import { group2 } from '../src/modelGroup.js'

const script = fileURLToPath(new URL('../scripts/motion/model-smoke.mjs', import.meta.url))
test('模型抽检默认只解码公开合成样本，拒绝替换文件或附加提示', (t) => {
  if (spawnSync('ffmpeg', ['-version']).status !== 0) return t.skip('需安装 ffmpeg')
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' })
  const decoded = run()
  assert.equal(decoded.status, 0)
  const report = JSON.parse(decoded.stdout)
  assert.equal(report.mode, 'dry-run')
  assert.equal(report.stage, 'decoded-only')
  assert.equal(report.pcmBytes, 132 * 4800)
  assert.equal(report.scope.review, false)
  assert.equal('usage' in report, false)
  assert.equal(run('--input', 'speech.mp3').status, 1)
})

test('真实模型组的现场整理使用定稿、原文审计及可选动画指令，测试传输仅在内存中', async () => {
  const text = '我的外卖已经送到楼下'
  const request = outlineRequest([{ final: text }])
  assert.equal(request.title, '')
  assert.equal(request.provider, group2)
  assert.equal(request.liveReview, true)
  assert.equal(request.motionDirection, true)
  assert.equal(request.engineVersion, 2)
  assert.throws(() => outlineRequest([{ partial: '不上传' }]))
  assert.throws(() => outlineRequest([{ partial: '草稿', final: text }]))
  const calls = []
  const group = createGroup2({}, async (_env, provider, { model, prompt, data }) => {
    calls.push({ provider, model })
    assert.ok(prompt.includes(motionDraftPrompt))
    assert.ok(prompt.includes(motionDirectionPrompt))
    assert.deepEqual(data.turns, [{ ref: 0, text }])
    return {
      label: '送餐进度',
      points: [{ text, quote: text, ref: 0, visual: { word: '外卖', picture: 'delivery', layout: 'left' } }],
    }
  })
  const summary = fieldSummary(await group.outline(request))
  assert.deepEqual(calls, [{ provider: 'openai', model: 'gpt-6-luna' }])
  assert.equal(summary.ok, true)
  assert.equal(summary.accepted, 1)
  assert.equal(summary.visualCues, 1)
  assert.equal(summary.writerModel, 'gpt-6-luna')
})

test('模型缺席或仅得到原文摘录不能算作现场整理通过', () => {
  const outline = [{ label: '原文片段1', points: ['测试'] }]
  assert.equal(fieldSummary({ writerModel: 'gpt-6-luna', outline }).ok, false)
  assert.equal(
    fieldSummary({
      writerModel: 'gpt-6-luna',
      outline,
      audit: { accepted: [{}], rejected: [], coverage: [] },
    }).ok,
    false,
  )
})
