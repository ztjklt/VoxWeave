import assert from 'node:assert/strict'
import test from 'node:test'
import { createAccountScope } from '../src/accountScope.js'
import { reviewAsset } from '../src/assetReview.js'

const version = (gemini = 0, other = 0, server = 'a') => [server.repeat(36), 0, other, 0, gemini].join('.')
const result = { caption: '图例', style: '线稿', tags: ['示意图'] }

function fixture() {
  const accounts = createAccountScope()
  accounts.observe(version())
  const controller = new AbortController()
  const preview = Promise.withResolvers()
  const sent = Promise.withResolvers()
  const reply = Promise.withResolvers()
  const events = []
  const send = (...args) => {
    events.push(args)
    sent.resolve()
    return reply.promise
  }
  const task = reviewAsset('local-image', send, () => preview.promise, { accounts, signal: controller.signal })
  return { accounts, controller, preview, sent, reply, events, task }
}

for (const [name, invalidate] of [
  ['关闭配图', ({ controller }) => controller.abort()],
  ['Gemini 换号', ({ accounts }) => accounts.observe(version(1))],
  ['重新启动本机服务', ({ accounts }) => accounts.observe(version(0, 0, 'b'))],
  ['暂停本场 Gemini', ({ accounts }) => accounts.pause(['gemini'])],
]) test(name + '时仍在本机压缩，完成后不发送图片', async () => {
  const job = fixture()
  invalidate(job)
  job.reply.resolve(result)
  job.preview.resolve('preview-only')
  const stopped = await job.task.then(() => false, () => true)
  assert.equal(job.events.length, 0)
  assert.equal(stopped, true)
})

test('无关账号变化后只发送已选预览，沿用本次取消信号', async () => {
  const job = fixture()
  job.accounts.observe(version(0, 1))
  job.preview.resolve('preview-only')
  job.reply.resolve(result)
  assert.deepEqual(await job.task, { caption: '图例', style: '线稿', keywords: '示意图' })
  assert.equal(job.events.length, 1)
  assert.deepEqual(job.events[0].slice(0, 2), ['asset-review', { provider: 'gemini', image: 'preview-only' }])
  assert.equal(job.events[0][2] === job.controller.signal, true)
})

for (const [name, invalidate] of [
  ['关闭配图', ({ controller }) => controller.abort()],
  ['Gemini 换号', ({ accounts }) => accounts.observe(version(1))],
]) test('发出后' + name + '，不采用迟到建议，也不自动重发', async () => {
  const job = fixture()
  job.preview.resolve('preview-only')
  await job.sent.promise
  invalidate(job)
  job.reply.resolve(result)
  await assert.rejects(job.task)
  assert.equal(job.events.length, 1)
})
