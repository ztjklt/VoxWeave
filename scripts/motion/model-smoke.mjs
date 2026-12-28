// Opt-in, single-shot smoke test. No microphone, path argument, dialogue
// script, reference transcript or glossary. See scripts/audio.mjs for provenance.
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { setTimeout as wait } from 'node:timers/promises'
import { WebSocket } from 'ws'
import { createBackend } from '../../server/backend.js'
import { group2, hasGroup } from '../../src/modelGroup.js'
import { speechRates } from '../../src/costs.js'
import { threadRequest } from '../../src/engine/threads.js'

import { createShadow } from '../../src/engine/adapters.js'
import { judgeTurn } from '../../src/engine/liveTurns.js'
import { projectStage } from '../../src/engine/project.js'
import { stageView } from '../../src/editorial.js'

// Two disjoint slices of the same synthetic recording, cut at pauses.
const scene = import.meta.main && process.argv[2] === '--live-scene'
const firstFrame = scene ? 132 : 0
const frames = scene ? 155 : 132
const frameBytes = 4800
const hash = '2bc603cb26b9b4275f36f2a3a3425d0a552e4912282f25a123b48c1da768a8c0'
const scope = {
  sample: 'public/art/interview.mp3',
  offset: firstFrame / 10,
  seconds: frames / 10,
  pcm: '24000 Hz mono PCM16LE, 100 ms/frame, 1x',
  audioOnly: 'aliyun/fun-asr-realtime',
  finalsOnly: group2,
  review: false,
  liveReview: true,
  motionDirection: true,
}
class CheckFailure extends Error {}
function check(condition, message) {
  if (!condition) throw new CheckFailure(message)
}

function sample() {
  const source = readFileSync(new URL('../../public/art/interview.mp3', import.meta.url))
  check(createHash('sha256').update(source).digest('hex') === hash, '合成访谈文件指纹不符，取消发送')
  const pcm = execFileSync(
    'ffmpeg',
    [
      '-nostdin',
      '-v',
      'error',
      '-f',
      'mp3',
      '-i',
      'pipe:0',
      '-ac',
      '1',
      '-ar',
      '24000',
      '-f',
      's16le',
      'pipe:1',
    ],
    { input: source, stdio: ['pipe', 'pipe', 'pipe'], maxBuffer: 6_000_000 },
  ).subarray(firstFrame * frameBytes, (firstFrame + frames) * frameBytes)
  check(pcm.length === frames * frameBytes && pcm.some(Boolean), '示例音频长度或格式异常')
  return pcm
}

export function outlineRequest(finals) {
  check(
    finals.length && finals.every((e) => typeof e.final === 'string' && e.final.trim() && !('partial' in e)),
    '缺少百炼定稿',
  )
  const turns = finals.map(({ final }, ref) => ({ ref, text: final }))
  return {
    provider: group2,
    engineVersion: 2,
    liveReview: true,
    motionDirection: true,
    sessionId: randomUUID(),
    title: '',
    previous: [],
    topicIndex: [],
    threads: threadRequest(),
    turns,
    text: turns.map((t) => t.text).join('\n'),
  }
}

export function fieldSummary(answer) {
  const { writerModel, audit, outline, visualCues } = answer
  const fieldDraft =
    !!writerModel &&
    Array.isArray(audit?.accepted) &&
    Array.isArray(audit?.rejected) &&
    Array.isArray(audit?.coverage)
  const accepted = fieldDraft ? audit.accepted.length : 0
  const branches = outline?.filter((b) => !b.label.startsWith('原文片段')).length || 0
  return {
    writerModel,
    fieldDraft,
    accepted,
    rejected: audit?.rejected?.length,
    branches,
    visualCues: Array.isArray(visualCues) ? visualCues.length : 0,
    warning: !!answer.warning,
    ok: fieldDraft && accepted > 0 && branches > 0,
  }
}

// Compare the same approved points with and without their bound cues.
// Neither a model response nor a locally selected drawing proves that a
// model decision actually affected a node.
export function projectionSummary(request, result) {
  const records = request.turns.map(({ text }) => ({ text, recorded: true }))
  const refs = records.map((_, i) => i)
  const session = {
    id: request.sessionId,
    speech: 'aliyun',
    writer: request.provider,
    records,
    title: '',
    sceneMode: 'auto',
    theme: 'ink',
    motionSession: true,
    outline: [],
    sources: {},
    threadMode: true,
  }
  const shadow = createShadow(session.id, () => 0)
  shadow.sync(records)
  const turn = judgeTurn({
    live: session,
    refs,
    previous: [],
    shadow,
    ticket: shadow.batch(refs),
    context: request,
    result,
    writerModel: result.writerModel,
  })
  if (!turn.change) return { bound: 0, published: 0, changed: 0, shots: [] }
  Object.assign(session, turn.change, turn.extras)
  const bound = shadow.rows.reduce((n, row) => n + (session.motionCues?.get(row)?.size || 0), 0)
  function shotsFor(live) {
    const { graph } = projectStage(stageView(live), shadow)
    return graph.branches.flatMap((b) =>
      b.groups.flatMap((g) =>
        g.items.map(
          ({ performance: p }) =>
            p && {
              picture: p.picture,
              layout: p.layout || p.artSide,
              accent: p.accent,
              emotion: p.feeling?.mood,
            },
        ),
      ),
    )
  }
  const local = shotsFor({ ...session, motionCues: undefined })
  const shots = shotsFor(session)
  const changed = shots.filter((s, i) => JSON.stringify(s) !== JSON.stringify(local[i])).length
  return { bound, published: shots.length, changed, shots: shots.filter(Boolean) }
}

function usageDelta(before, after) {
  return Object.fromEntries(
    ['deepseek', 'openai', 'gemini'].map((provider) => {
      const delta = Object.fromEntries(
        ['calls', 'failed', 'tokens', 'cost', 'missing', 'unpriced'].map((key) => [
          key,
          Number((after.providers[provider][key] - before.providers[provider][key]).toFixed(9)),
        ]),
      )
      return [provider, { ...delta, currency: provider === 'deepseek' ? 'CNY' : 'USD' }]
    }),
  )
}

async function listen(origin, headers, pcm, stats) {
  const finals = []
  const socket = new WebSocket(
    origin.replace('http:', 'ws:') + '/api/forma/listen?provider=aliyun&live=1&review=0',
    { origin, headers },
  )
  try {
    await new Promise((resolve, reject) => {
      let start
      const timer = setTimeout(() => fail('等待百炼定稿超时'), 75000)
      function fail(reason) {
        clearTimeout(timer)
        reject(new CheckFailure(reason))
      }
      async function play() {
        start = performance.now()
        for (let i = 0; i < frames; i++) {
          const due = start + (i + 1) * 100
          await wait(Math.max(0, due - performance.now()))
          if (socket.readyState !== WebSocket.OPEN) return
          check(performance.now() - due < 500, '音频发送落后过多')
          socket.send(pcm.subarray(i * frameBytes, (i + 1) * frameBytes))
          stats.frames++
        }
        stats.elapsedMs = Math.round(performance.now() - start)
        socket.send('stop')
      }
      socket.once('error', () => fail('本地语音连接失败'))
      socket.once('close', () => fail('百炼转录未完成'))
      socket.once('open', () => socket.send(''))
      socket.on('message', (raw) => {
        try {
          const item = JSON.parse(raw)
          if (item.error) return fail('百炼连接或听写失败，请检查工作空间、权限与余额')
          if (item.ready && start === undefined) play().catch(() => fail('音频等速发送失败'))
          if (['checking', 'review', 'heard', 'independent', 'phrase'].some((key) => key in item))
            return fail('检测到非直连复听结果')
          if (item.partial) stats.partials++
          if (item.final) {
            if (!item.id?.startsWith('ali-')) return fail('定稿来源不符')
            finals.push(item)
            stats.finals++
          }
          if (item.end) {
            clearTimeout(timer)
            resolve()
          }
        } catch {
          fail('语音响应格式异常')
        }
      })
    })
    check(stats.frames === frames && stats.finals > 0, '未收齐语音或定稿')
    return finals
  } finally {
    socket.close()
  }
}

async function live(pcm, report) {
  const server = createServer()
  const auth = randomUUID()
  const headers = { 'x-zhiyu-session': auth }
  const handler = await createBackend(server, {
    lazy: true,
    authorize: (req) => req.headers['x-zhiyu-session'] === auth,
  })
  server.on('request', handler)
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const origin = 'http://127.0.0.1:' + server.address().port
  async function post(path, body = {}) {
    const result = await fetch(origin + path, {
      method: 'POST',
      headers: { ...headers, origin, 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(90000),
      redirect: 'error',
    })
    const data = await result.json()
    if (!result.ok) {
      const why = /钥匙串/.test(data.error) ? '，请检查钥匙串授权' : ''
      throw new CheckFailure(path + ' 请求失败 HTTP ' + result.status + why)
    }
    return data
  }
  const stats = (report.asr = { frames: 0, partials: 0, finals: 0 })
  let before
  try {
    report.stage = 'credentials'
    const status = await post('/status')
    check(status.aliyun && hasGroup(status), '请先在正式版配置百炼、OpenAI、Gemini 和 DeepSeek')
    for (const provider of ['aliyun', 'openai']) {
      const result = await post('/prepare', { provider })
      check(result.ready, '请检查所需钥匙串授权')
    }
    before = await post('/usage')
    check(before.durable, '本机计量不可写，取消发送')
    report.stage = 'asr'
    const finals = await listen(origin, headers, pcm, stats)
    report.stage = 'outline'
    const request = outlineRequest(finals)
    const answer = await post('/outline', request)
    report.outline = fieldSummary(answer)
    check(report.outline.fieldDraft, '无现场提炼审计，不能认定模型路径成功')
    check(report.outline.ok, '未通过提炼核验或只收到原文摘录')
    report.stage = 'projection'
    report.projection = projectionSummary(request, answer)
    check(report.projection.published, '未提交公开节点')
    if (scene) check(report.projection.bound && report.projection.changed, '没有可验证的模型画面变化')
  } finally {
    try {
      stats.seconds = stats.frames / 10
      const rate = speechRates.find(([name]) => name === '阿里 Fun-ASR')[1]
      stats.estimatedCNY = Number(((stats.seconds * rate) / 3600).toFixed(7))
      if (before) {
        const after = await post('/usage')
        report.usage = usageDelta(before, after)
        report.durable = after.durable
        report.usageScope = '本机同期增量，可能含并发请求。百炼按已发送时长另估，不计入三家用量。'
      }
    } finally {
      server.close()
      server.closeAllConnections()
    }
  }
  report.stage = 'meter'
  check(
    report.durable && report.usage.openai.calls > report.usage.openai.failed,
    '本机没有成功的整理模型调用记录',
  )
  report.stage = 'complete'
}

async function main() {
  const args = process.argv.slice(2)
  const enabled = args.length === 1 && ['--live', '--live-scene'].includes(args[0])
  const report = { mode: enabled ? 'live' : 'dry-run', scope, ok: false, stage: 'sample' }
  try {
    check(
      !args.length || enabled || (args.length === 1 && args[0] === '--dry-run'),
      '只支持 --dry-run、--live 或 --live-scene',
    )
    const pcm = sample()
    report.pcmBytes = pcm.length
    if (enabled) await live(pcm, report)
    else report.stage = 'decoded-only'
    report.ok = true
  } catch (error) {
    report.error = error instanceof CheckFailure ? error.message : '执行失败，请检查当前阶段的环境或连接'
    process.exitCode = 1
  }
  console.log(JSON.stringify(report, null, 2))
}

if (import.meta.main) await main()
