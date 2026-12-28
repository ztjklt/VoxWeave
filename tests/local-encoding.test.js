import test from 'node:test'
import assert from 'node:assert/strict'
import { workerEnv } from '../server/local.js'

test('local worker pins UTF-8 even when Windows parent env uses a legacy code page', () => {
  const before = {
    PYTHONIOENCODING: process.env.PYTHONIOENCODING,
    PYTHONUTF8: process.env.PYTHONUTF8,
    DEEPSEEK_API_KEY: process.env.DEEPSEEK_API_KEY,
  }
  try {
    process.env.PYTHONIOENCODING = 'gbk'
    process.env.PYTHONUTF8 = '0'
    process.env.DEEPSEEK_API_KEY = 'secret-should-not-reach-asr'
    const env = workerEnv()
    assert.equal(env.PYTHONIOENCODING, 'utf-8')
    assert.equal(env.PYTHONUTF8, '1')
    assert.equal(env.HF_HUB_OFFLINE, '1')
    assert.equal(env.DEEPSEEK_API_KEY, '')
    assert.equal(env.OPENAI_API_KEY, '')
    assert.equal(env.GEMINI_API_KEY, '')
    assert.equal(env.DASHSCOPE_API_KEY, '')
  } finally {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
})

test('local review retains CPU isolation and never includes API credentials', () => {
  const env = workerEnv(true)
  assert.equal(env.FORMA_ASR_DEVICE, 'cpu')
  assert.equal(env.ZHIYU_REVIEW_CPU, '1')
  assert.equal(env.PYTHONIOENCODING, 'utf-8')
  for (const key of ['GEMINI_API_KEY', 'DEEPSEEK_API_KEY', 'OPENAI_API_KEY', 'DASHSCOPE_API_KEY']) {
    assert.equal(env[key], '')
  }
})

test('queued audio retains the original context, draft witness and review evidence', async (t) => {
  const { default: childProcess } = await import('node:child_process')
  const { syncBuiltinESMExports } = await import('node:module')
  const { EventEmitter } = await import('node:events')
  const { PassThrough } = await import('node:stream')
  const { createWorker } = await import('../server/local.js')
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    kill: () => child.stdout.end(),
  })
  const spawn = t.mock.method(childProcess, 'spawn', () => child)
  syncBuiltinESMExports()
  t.after(() => {
    spawn.mock.restore()
    syncBuiltinESMExports()
  })
  const transcript = []
  child.stdin.on('data', (chunk) => transcript.push(JSON.parse(chunk)))
  const worker = createWorker('', false, () => {}, assert.fail)
  t.after(() => worker.stop())
  child.stdout.write('{"ready":true}\n')
  const first = { prompt: '开始时的提示', correct: () => '修改前' }
  worker.setContext({ prompt: '新的提示', correct: () => '修改后' })
  const evidence = { text: '保留原始线索', reviewOnly: true }
  const pending = worker.run(Buffer.from('a'), 'final', '原始预览', '', evidence, first)
  worker.setContext({ prompt: '下一段', correct: () => '最后一次修改' })
  child.stdout.write('{"text":"原声"}\n')
  assert.deepEqual(await pending, { text: '修改前', heard: '原声' })
  assert.deepEqual(transcript[0], {
    audio: 'YQ==',
    hints: first.prompt,
    mode: 'final',
    witness: '原始预览',
    gapEvidence: evidence,
  })

  const next = worker.run(Buffer.from('b'))
  child.stdout.write('{"text":"新转写","heard":"原听写"}\n')
  assert.deepEqual(await next, { text: '最后一次修改', heard: '原听写' })
  assert.equal(transcript[1].hints, '下一段')
  const draft = worker.run(Buffer.from('b'), 'draft', '谈谈材料', '', undefined, {
    prompt: '以下是普通话访谈，使用简体中文。涉及：材料、术语。最近讨论：前面说过的内容',
    terms: ['材料', '术语'],
    correct: (text) => text,
  })
  child.stdout.write('{"text":"临时"}\n')
  assert.equal((await draft).text, '临时')
  assert.equal(transcript[2].hints, '材料')
})
