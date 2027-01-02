import assert from 'node:assert/strict'
import { EventEmitter, once } from 'node:events'
import { setImmediate as settle } from 'node:timers/promises'
import test from 'node:test'
import { connectSpeech } from '../server/speech.js'

const draft = '这条尚未核对的临时内容不应写进任何正式记录。'
const long = '整组复听保留原有的相邻发言。'
const brief = '独立短窗读到了另一种说法。'

function rehearsal(t, { missing = [1], provider = 'whisper-speakers', review = true,
  dedicated = true, preview = draft, second, final, active = () => true } = {}) {
  const client = new EventEmitter()
  const packets = [], mains = [], background = []
  const closed = once(client, 'close')
  client.readyState = 1
  client.send = raw => packets.push(JSON.parse(raw))
  client.close = () => {
    if (client.readyState !== 1) return
    client.readyState = 3
    client.emit('close')
  }
  t.after(client.close)
  let busy = false, overlapping = false
  t.after(() => assert.equal(overlapping, false))
  connectSpeech(client, {}, provider, '通用词表', undefined, {
    preview: true, rehearsal: true, review, accountActive: active,
    worker(_hints, _speakers, ready) {
      ready()
      return {
        stop() {},
        async run(pcm, mode) {
          if (mode === 'draft') return { text: preview }
          if (mode === 'review') return { text: '主路复听' }
          const index = mains.length
          mains.push(pcm)
          return final?.(index) ?? { text: missing.includes(index) ? '' : '原有发言' + index, speaker: index + 1 }
        },
      }
    },
    reviewWorker: dedicated ? () => {
      let cancel, release, stopped = false
      const killed = new Promise(r => { cancel = r })
      return {
        closed: new Promise(r => { release = r }),
        stop() { stopped = true; cancel(); if (!busy) release() },
        async run(pcm, mode, previous, hint, evidence, context) {
          if (busy || stopped) overlapping = true
          busy = true
          const call = { pcm, mode, previous, hint, evidence, context }
          background.push(call)
          try {
            const result = second?.(call) ?? { text: evidence?.shortReview ? brief : long }
            return await Promise.race([result, killed])
          } finally {
            busy = false
            if (stopped) release()
          }
        },
      }
    } : undefined,
  })
  const command = text => client.emit('message', Buffer.from(text), false)
  async function group(lengths = [77, 36, 81], pause = 11) {
    for (const [i, frames] of lengths.entries()) {
      for (let n = 0; n < frames; n++) client.emit('message', Buffer.alloc(4800, i + 8), true)
      await settle()
      // Silence beyond the pre-roll is absent from the joined PCM.
      for (let n = 0; n < pause; n++) client.emit('message', Buffer.alloc(4800), true)
      await settle()
    }
  }
  return { group, command, packets, mains, background, disconnect: client.close,
    finals: () => packets.filter(p => 'final' in p),
    checks: () => packets.filter(p => p.gapReview),
    stop: () => { command('stop'); return closed },
  }
}

for (const provider of ['whisper-speakers', 'whisper']) {
  for (const index of [0, 1, 2]) {
    test(provider + ' keeps the group and privately revisits the witnessed gap at position ' + index, async t => {
      const session = rehearsal(t, { provider, missing: [index] })
      const frames = [76, 75, 79]
      frames[index] = 37
      await session.group(frames)
      await session.stop()
      const finals = session.finals()
      assert.equal(finals.length, 3)
      assert.deepEqual(finals.map(f => f.final), frames.map((_, i) => i === index ? '' : '原有发言' + i))
      const gaps = session.packets.filter(p => p.emptyFinal)
      assert.equal(gaps.length, 1)
      const { at, to } = gaps[0]
      assert.equal(at, finals[index].at)
      assert.equal(Math.round(to * 10), finals[index].ack)
      assert.deepEqual(session.packets.filter(p => p.review === long), [
        { review: long, at: finals[0].at, to: finals[2].ack / 10 },
      ])
      assert.deepEqual(session.checks(), [{ review: brief, at, to, gapReview: true }])
      assert.deepEqual(session.background.map(b => b.mode), ['review', 'review'])
      const [group, exact] = session.background
      assert.ok(group.pcm.equals(Buffer.concat(session.mains)))
      assert.ok(exact.pcm.equals(session.mains[index]))
      assert.deepEqual(exact.evidence, { shortReview: true })
      assert.deepEqual([exact.previous, exact.hint, exact.context.prompt, exact.context.correct('任意词')], ['', '', '', '任意词'])
      assert.deepEqual(session.packets.at(-1), { end: true })
    })
  }
}

for (const [name, options] of [
  ['review disabled', { review: false }],
  ['shared decoder', { dedicated: false }],
  ['empty draft', { preview: '' }],
  ['weak draft', { preview: '不清楚' }],
  ['no gap', { missing: [] }],
  ['restricted draft', { preview: '请不要记录这一句话中没有经过核对的文字。' }],
  ['pending next screen', { final: i => i === 0 ? { text: '下一句别投。' } : undefined }],
  ['no-record neighbour', { final: i => i === 2 ? { text: '不要记录这个例子。' } : undefined }],
  ['withdrawal after gap', { final: i => i === 2 ? { text: '刚才那句话撤回。' } : undefined }],
  ['spaced withdrawal cue', { final: i => i === 2 ? { text: '刚刚讲的我收 回。' } : undefined }],
  ['explicit withdrawal after gap', { final: i => i === 2 ? { text: '请撤回上一句。' } : undefined }],
  ['explicit no-screen after gap', { final: i => i === 2 ? { text: '上一句别投。' } : undefined }],
  ['restricted group', { second: () => ({ text: '这一句不要上屏。' }) }],
  ['uncertain speaker', { final: i => i === 1 ? { text: '', speakerReview: 'change' } : undefined }],
  ['private final', { final: i => i === 1 ? { text: '', private: true } : undefined }],
  ['omitted group', { second: () => ({ text: '不要记录这个项目。' }) }],
  ['private group', { second: () => ({ text: '不应暴露的独立读法。', private: true }) }],
]) {
  test('no new read for ' + name, async t => {
    const session = rehearsal(t, options)
    await session.group()
    await session.stop()
    assert.equal(session.background.filter(b => b.evidence).length, 0)
    assert.deepEqual(session.checks(), [])
    assert.deepEqual(session.packets.at(-1), { end: true })
  })
}

for (const [name, reply] of [
  ['empty', { text: '' }],
  ['restricted', { text: '这次不要记录。' }],
  ['withheld alternate', { text: brief, heard: '不要记录这一句。' }],
  ['private', { text: brief, private: true }],
  ['withheld', { text: brief, withheld: true }],
  ['withdrawn', { text: '撤回上一句。' }],
  ['uncertain', { text: brief, uncertainText: '另一读法。' }],
  ['conflict', { text: brief, gapReview: '另一读法。' }],
  ['failed', null],
]) {
  test('a ' + name + ' supplemental read cannot replace a final or erase a normal review', async t => {
    const session = rehearsal(t, { second: ({ evidence }) => {
      if (!evidence) return { text: long }
      if (!reply) throw Error('failed')
      return reply
    } })
    await session.group()
    await session.stop()
    assert.equal(session.background.length, 2)
    assert.equal(session.finals()[1].final, '')
    assert.deepEqual(session.packets.filter(p => p.review).map(p => p.review), [long])
    assert.deepEqual(session.packets.at(-1), { end: true })
  })
}

for (const action of ['stop', 'revoke', 'drop aliases', 'close']) {
  test('an in-flight supplemental read is discarded on ' + action, async t => {
    let resolve, active = true
    const blocked = new Promise(r => { resolve = r })
    const session = rehearsal(t, {
      active: () => active,
      second: ({ evidence }) => evidence ? blocked : { text: long },
    })
    await session.group()
    assert.equal(session.background.length, 2)
    // A subsequent ordinary final must run while a gap is still pending.
    await session.group([43])
    assert.equal(session.finals().length, 4)
    if (action === 'stop') await session.stop()
    if (action === 'revoke') active = false
    if (action === 'drop aliases') session.command('context:{"hints":"未授权替换"}')
    if (action === 'close') session.disconnect()
    resolve({ text: brief })
    await settle()
    if (action !== 'stop' && action !== 'close') await session.stop()
    assert.deepEqual(session.checks(), [])
    assert.equal(session.packets.filter(p => p.review === long && p.at === 0).length, 1)
    if (action === 'stop') {
      assert.deepEqual(session.packets.at(-1), { end: true })
      assert.equal(session.packets.filter(p => p.review).length, 2)
    }
  })
}

test('two gaps and two separate speakers keep their exact original PCM and ordered range', async t => {
  const session = rehearsal(t, { missing: [0, 2] })
  await session.group([42, 98, 47])
  await session.stop()
  const expected = session.packets.filter(p => p.emptyFinal).map(({ at, to }) => ({ review: brief, at, to, gapReview: true }))
  assert.equal(expected.length, 2)
  assert.deepEqual(session.checks(), expected)
  assert.ok(session.background[1].pcm.equals(session.mains[0]))
  assert.ok(session.background[2].pcm.equals(session.mains[2]))
})

test('reconnecting with reused ids and offsets cannot revive an old result', async t => {
  let resolve
  const held = new Promise(r => { resolve = r })
  const first = rehearsal(t, { second: ({ evidence }) => evidence ? held : { text: long } })
  await first.group()
  assert.equal(first.background.length, 2)
  first.disconnect()
  const next = rehearsal(t)
  await next.group()
  assert.deepEqual(first.finals().map(p => p.id), next.finals().map(p => p.id))
  resolve({ text: '来自上一场的迟到候选。' })
  await settle()
  await next.stop()
  assert.deepEqual(first.checks(), [])
  assert.deepEqual(next.checks().map(p => p.review), [brief])
})

test('a queued normal group preempts an unstarted supplement, and later checks can resume', async t => {
  let resolve
  const held = new Promise(r => { resolve = r })
  let first = true
  const session = rehearsal(t, { missing: [1, 4], second: () => {
    if (first) { first = false; return held }
  } })
  await session.group()
  await session.group()
  assert.equal(session.finals().length, 6)
  assert.equal(session.background.length, 1)
  resolve({ text: long })
  await settle()
  await session.stop()
  assert.deepEqual(session.packets.filter(p => p.review).map(p => p.review), [long, long, brief])
  assert.equal(session.checks()[0].at, session.finals()[4].at)
})

test('a stuck check cannot stall stop or consume the original review of a following group', async t => {
  const session = rehearsal(t, { second: ({ evidence }) => evidence ? new Promise(() => {}) : { text: long } })
  await session.group()
  await session.group()
  assert.equal(session.background.length, 2)
  assert.equal(session.finals().length, 6)
  const stopped = session.stop()
  await settle()
  assert.deepEqual(session.packets.at(-1), { end: true })
  await stopped
  assert.deepEqual(session.packets.filter(p => p.review).map(p => p.review), [long, '主路复听'])
  assert.deepEqual(session.checks(), [])
})

test('timing out an extra read never retries it or disables subsequent groups on a healthy replacement', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const session = rehearsal(t, { second: ({ evidence }) => evidence ? new Promise(() => {}) : { text: long } })
  await session.group()
  assert.equal(session.background.length, 2)
  t.mock.timers.tick(8000)
  await settle()
  await session.group()
  await session.stop()
  assert.deepEqual(session.packets.filter(p => p.review).map(p => p.review), [long, long])
  assert.deepEqual(session.checks(), [])
  assert.equal(session.background.length, 3)
  assert.deepEqual(session.packets.at(-1), { end: true })
})

test('the absence of group text is not evidence that each original window was silent', async t => {
  const session = rehearsal(t, {
    second: ({ evidence }) => ({ text: evidence ? brief : '' }),
  })
  await session.group()
  await session.stop()
  assert.deepEqual(session.checks().map(p => p.review), [brief])
  assert.equal(session.finals()[1].final, '')
  assert.equal(session.packets.filter(p => p.review).length, 1)
})

test('a warm spare slot stages only a joined turn, releasing it once after the group', async t => {
  const session = rehearsal(t, { missing: [3] })
  await session.group([87, 96])
  await session.group([45, 36])
  assert.deepEqual(session.background.map(c => !!c.evidence), [false, true])
  assert.ok(session.background[1].pcm.equals(session.mains[3]))
  assert.deepEqual(session.checks(), [])
  assert.ok(session.packets.every(p => !JSON.stringify(p).includes(brief)))
  await session.group([96])
  await session.stop()
  assert.deepEqual(session.background.map(c => !!c.evidence), [false, true, false])
  assert.deepEqual(session.packets.filter(p => p.review).map(p => p.review), [long, long, brief])
  assert.equal(session.checks()[0].at, session.finals()[3].at)
  assert.equal(session.finals()[3].final, '')
})

test('the first turn of a group is never read twice even on a warm decoder', async t => {
  const session = rehearsal(t, { missing: [2] })
  await session.group([87, 96])
  await session.group([36])
  assert.equal(session.background.length, 1)
  await session.stop()
  assert.equal(session.background.length, 2)
  assert.equal(session.checks().length, 1)
})

test('a just-freed worker gets an idle interval before another optional request', async t => {
  let release
  const first = new Promise(r => { release = r })
  const session = rehearsal(t, { missing: [3], second: () => {
    if (session.background.length === 1) return first
  } })
  await session.group([87, 96])
  await session.group([60])
  release({ text: long })
  await settle()
  await session.group([5], 4)
  assert.equal(session.background.length, 1)
  await session.group([100])
  await session.stop()
  assert.deepEqual(session.background.map(c => !!c.evidence), [false, false, true])
})

for (const action of ['prior omission', 'late omission', 'group omission', 'withdrawal', 'pending veto',
  'revoke and restore', 'logout', 'disconnect', 'stop']) {
  test('a staged suggestion is unavailable after ' + action, async t => {
    let active = true
    const session = rehearsal(t, {
      missing: [3], active: () => active,
      final(index) {
        if ((action === 'prior omission' && index === 2) || (action === 'late omission' && index === 4))
          return { text: '请不要记录这一段。' }
        if (action === 'withdrawal' && index === 4) return { text: '刚才的说法我收回。' }
        if (action === 'pending veto' && index === 4) return { text: '下一句别投。' }
      },
      second({ evidence }) {
        if (!evidence && action === 'group omission' && session.background.length > 1)
          return { text: '这个请不要记录。' }
      },
    })
    await session.group([87, 96])
    await session.group([45, 36])
    assert.equal(session.background.length, action === 'prior omission' ? 1 : 2)
    assert.deepEqual(session.checks(), [])
    if (action === 'revoke and restore') {
      session.command('context:{"hints":""}')
      session.command('context:{"hints":"通用词表"}')
    }
    if (action === 'logout') active = false
    if (action === 'disconnect') session.disconnect()
    if (action !== 'stop') await session.group([96])
    await session.stop()
    assert.ok(session.packets.every(p => !JSON.stringify(p).includes(brief)))
    assert.equal(session.background.filter(c => c.evidence).length, action === 'prior omission' ? 0 : 1)
  })
}

test('a substantial same-turn draft leaves a flag only on its empty receipt', async t => {
  const session = rehearsal(t, { review: false, missing: [0] })
  await session.group([18])
  await session.stop()
  const warning = session.packets.find(p => p.emptyFinal)
  assert.equal(warning.hadDraft, true)
  assert.ok(session.packets.every(p => p === warning || !('hadDraft' in p)))
  assert.equal(session.finals()[0].final, '')
  assert.equal(session.checks().length, 0)
  assert.equal(JSON.stringify(warning).includes(draft), false)
})

for (const [name, options] of [
  ['brief', { preview: '短音' }],
  ['private', { final: () => ({ text: '', private: true }) }],
  ['prohibited', { preview: '这句不要记录，稍后再讨论这里的具体问题。' }],
  ['uncertain', { final: () => ({ text: '', speakerReview: 'change' }) }],
  ['disputed', { final: () => ({ text: '', gapReview: '早上开门。\n晚上开门。' }) }],
]) {
  test('no draft evidence flag for ' + name + ' input', async t => {
    const session = rehearsal(t, { missing: [0], ...options })
    await session.group([18])
    await session.stop()
    assert.equal(session.packets.some(p => 'hadDraft' in p), false)
  })
}
