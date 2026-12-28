import assert from 'node:assert/strict'
import test from 'node:test'
import { listening } from '../server/listening.js'

function stream(...outputs) {
  const queue = []
  const listener = listening({
    run: async () => ({ text: outputs.shift() }),
    active: () => true,
    send() {},
    enqueue: (task) => queue.push(task),
    preview: true,
    localPreview: true,
    review: false,
  })
  const next = async () => {
    for (let i = 0; !queue.length && i < 8; i++) listener.frame(Buffer.alloc(4800))
    assert.equal(queue.length, 1)
    await queue.shift()()
  }
  return { listener, next }
}

test('an older, longer draft can only request review of that turn', async () => {
  const earlier = '这一段有多位听众提问，其中涉及下季度市场活动的调整计划'
  const { listener, next } = stream(earlier, '撤回上一句')
  await next()
  assert.deepEqual(listener.gapWitness(), { text: earlier, reviewOnly: false })
  await next()
  assert.equal(listener.draftWitness(), '')
  assert.deepEqual(listener.gapWitness(), { text: earlier, reviewOnly: true })
  listener.commit(Buffer.alloc(48000), 0, 1)
  assert.equal(listener.gapWitness(), undefined)
})

test('truncating a long draft never grants publication permission', async () => {
  const { listener, next } = stream('本周研讨的话题'.repeat(30) + '不要公开')
  await next()
  assert.equal(listener.gapWitness().text.length, 192)
  assert.ok(listener.gapWitness().reviewOnly)
  assert.equal(listener.draftWitness().length, 96)
})
