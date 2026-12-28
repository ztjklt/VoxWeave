import { WebSocket } from 'ws'
import { channel } from 'node:diagnostics_channel'
import { backgroundReviewSupported, createWorker } from './local.js'
import { audioWindow, chooseTranscript } from './secondPass.js'
import { createClauseStream, mathSignal } from './shortClauses.js'
import { listening } from './listening.js'
import { connectFun } from './funAsr.js'
import { recognize } from './providers.js'
import { privateTurn } from './topicEvents.js'

// Opt-in measurements for a local rehearsal. No recording, transcript,
// glossary, filename or speaker identity goes into this channel.
const decodeTimes = channel('zhiyu.speech.decode')

// Each frame is 100 ms of 24 kHz mono PCM16. Keep a little pre-roll for plosives.
// A solo file can use longer phrases than the interactive mic. Keep
// speaker-aware audio in short windows, so voice changes remain detectable.
export function phraseWindow(provider, live) {
  if (provider === 'whisper' && !live) return [15, 230]
  return [provider === 'whisper' || provider === 'whisper-speakers' ? 4 : 6, 125]
}
const silencePower = 280 ** 2
const breathPower = 175 ** 2
// A pause can straddle two voiced packets. Count consecutive 10 ms
// bins on their facing edges when checking for a pause.
// Each bin must qualify independently, so an intervening sound breaks it.
function quietEdge(buf, backwards, threshold = silencePower) {
  const bin = 480 // 10 ms of 24 kHz PCM16
  let quiet = 0
  for (let offset = 0; offset + bin <= buf.length; offset += bin) {
    const first = backwards ? buf.length - offset - bin : offset
    let power = 0
    for (let j = first; j < first + bin; j += 2) power += buf.readInt16LE(j) ** 2
    if (power > threshold * (bin / 2)) break
    quiet++
  }
  return quiet
}
// A low music bed may never fall below the absolute silence threshold.
// After four seconds of local speech look for a sustained dip relative
// to the last four seconds, followed by an onset in this new packet.
// The short-lived history contains only 10 ms energy bins.
function relativePause(history, packet) {
  if (history.length < 400) return false
  const peak = [...history].sort((a, b) => a - b)[360]
  const threshold = Math.min(61, peak - 17)
  const head = packet.findIndex((value) => value > threshold)
  if (head < 0 || threshold < 49) return false
  return history.slice(head - 21).every((value) => value <= threshold)
}

export function segmenter(push, commit, pause = 6, maxFrames = 125, liveLocal = false, adaptive = false) {
  const history = []
  let leading = [],
    lastVoiced,
    trailingBins = 0,
    quietWindow = [],
    limit = maxFrames,
    spoken = 0,
    quiet = 0,
    elapsed = 0,
    start = 0
  function finish(early = false) {
    if (spoken) commit(start, elapsed / 10, early ? pause + 1 : 0)
    // After an early cut retain the next deadline for continuous speech.
    // Only the following turn may borrow the saved time (at most 1 s).
    limit = early ? maxFrames + (maxFrames - spoken) : maxFrames
    spoken = quiet = trailingBins = 0
    lastVoiced = undefined
    history.length = 0
    leading = []
    quietWindow = []
  }
  return {
    finish,
    get speaking() {
      return spoken > 0
    },
    frame(buf) {
      let power = 0
      const packet = adaptive && liveLocal && buf.length === 4800 ? [] : null
      if (packet) {
        for (let i = 0; i < 4800; i += 480) {
          let bin = 0
          for (let j = i; j < i + 480; j += 2) bin += buf.readInt16LE(j) ** 2
          packet.push(Math.round(10 * Math.log10(1 + bin / 240)))
          power += bin
        }
      } else for (let j = 0; j < buf.length; j += 2) power += buf.readInt16LE(j) ** 2
      const meanPower = power / (buf.length / 2)
      const voice = meanPower > silencePower
      if (packet && voice && limit === maxFrames && relativePause(history, packet)) finish()
      // As a forced cut approaches, prefer a clean 150 ms breath to
      // splitting a word. Use the actual adjacent 10 ms bins, even if
      // a weak syllable made the surrounding packet average as quiet.
      // The incoming packet stays wholly on the new side of the cut.
      if (liveLocal && limit === maxFrames && spoken >= limit - 14) {
        const tail = quietEdge(buf, true, breathPower)
        if (spoken >= limit - 12 && trailingBins && (voice || tail === 0)) {
          const head = quietEdge(buf, false, breathPower)
          if (trailingBins + head >= 15 && (voice || head > 0)) finish()
        }
        trailingBins = tail === 10 ? trailingBins + 10 : tail
      }
      // A 100 ms packet can average below the threshold while containing
      // a short syllable. Such a packet cannot bridge two quiet edges.
      if (liveLocal && !voice && lastVoiced && quietEdge(buf, false) !== 10) lastVoiced = undefined
      if (liveLocal && voice) {
        // Commit *before* advancing time or delivering the new syllable.
        // Neither audio nor time overlaps the neighbouring turn.
        if (lastVoiced && quiet === pause - 1 && quietEdge(lastVoiced, true) + quietEdge(buf, false) >= 10)
          finish()
        lastVoiced = buf
      }
      const at = elapsed++ / 10
      if (!spoken && !voice) {
        leading.push(buf)
        if (leading.length > 3) leading.shift()
        if (leading.length === 3) limit = maxFrames
        else if (limit > maxFrames) limit--
        return
      }
      if (!spoken) start = at
      if (packet) {
        history.push(...packet)
        if (history.length > 400) history.splice(0, 10)
      }
      for (const chunk of leading) push(chunk, false)
      leading = []
      push(buf, voice, limit - spoken - 1)
      spoken++
      quiet = voice ? 0 : quiet + 1
      if (quiet >= pause || spoken >= limit) return finish()
      // Only advance an imminent hard cut. Allow one weak frame in the
      // pause, never two, a rising edge, or a distinct syllable.
      if (liveLocal && limit === maxFrames && spoken >= maxFrames - 10 - pause) {
        if (meanPower > 350 ** 2) quietWindow.length = 0
        else quietWindow.push(voice)
        if (quietWindow.length > pause + 1) quietWindow.shift()
        if (quiet >= 2 && quietWindow.length === pause + 1 && quietWindow.filter(Boolean).length === 1)
          finish(true)
      }
    },
  }
}

export function transcriptionSettings(hints) {
  const keywords = hints
    .replace(/[<>]/g, ' ')
    .split(/[,，、；;\r\n]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 20)
  return {
    model: 'gpt-live-transcribe',
    languages: ['zh-cn', 'en'],
    delay: 'low',
    prompt: '以普通话为主的中文访谈、辩论或演讲，偶尔出现英文专有名词。使用简体中文。',
    ...(keywords.length ? { keywords } : {}),
  }
}

export function connectSpeech(client, env, provider, hints, Remote = WebSocket, options = {}) {
  let local,
    second,
    dash,
    dashDrained = provider !== 'aliyun',
    jobs = 0,
    reviews = 0,
    missed = 0,
    clock = 0
  const offline = provider === 'whisper' || provider === 'whisper-speakers'
  // Fun-ASR supplies both drafts and finals. Only an explicit review opt-in
  // may fan this stream out to local segmentation, buffering or Whisper.
  const allowReview = provider === 'aliyun' ? options.review === true : options.review
  const directFun = provider === 'aliyun' && !allowReview
  // Captions already hide a turn after a privacy cue. Preserve that
  // decision for the authoritative local record too, even if a later
  // partial or a spelling correction dropped the cue. No text is cached.
  const withheld = new Map()
  let upstream,
    frames = [],
    pending = 0,
    finishing = false,
    queue = Promise.resolve(),
    done = false
  const send = (data) => {
    if (offline && options.preview && data.id && data.partial && privateTurn(data.partial))
      withheld.set(data.id, withheld.get(data.id) || /(?:别|不要|请勿)记录/u.test(data.partial))
    if (client.readyState === WebSocket.OPEN) client.send(JSON.stringify(data))
  }
  const fail = (message) => {
    if (done) return
    done = true
    send({ error: message })
    client.close()
  }
  let timeout = setTimeout(() => fail('语音服务连接超时'), 15000)
  const ready = () => {
    clearTimeout(timeout)
    send({ ready: true })
  }
  const end = (deadline = false) => {
    const discard = deadline && offline && reviews && jobs === reviews
    if (finishing && pending === 0 && (!jobs || discard) && dashDrained && !done) {
      if (discard) {
        // An earlier slow read may be holding up results that are
        // already complete. At the deadline skip gaps, retaining order.
        let delivered = 0
        for (const item of waitingReviews) if (item.publishReady()) delivered++
        missed += reviews - delivered
      }
      done = true
      if (missed) send({ warning: '定稿已收齐，有 ' + missed + ' 段长段复听未完成。' })
      send({ end: true, ...(missed && { incompleteReviews: missed }) })
      client.close()
    }
  }
  const result = (text, id, speaker, at, details) => {
    send({ final: text.trim(), id, speaker, at, ...details })
    pending--
    end()
  }
  const tell = (data) => upstream?.readyState === WebSocket.OPEN && upstream.send(JSON.stringify(data))
  const waiting = [],
    starts = [],
    results = new Map()
  let byteCount = 0
  const durations = []
  const flush = () => {
    while (waiting.length && results.has(waiting[0])) {
      const id = waiting.shift()
      const event = results.get(id)
      env.meter?.add({
        provider: 'openai',
        model: transcriptionSettings(hints).model,
        usage: event.usage,
        seconds: durations.shift(),
      })
      result(event.transcript || '', id, undefined, starts.shift())
      results.delete(id)
    }
  }
  const worker = options.worker || createWorker
  const twoPass = options.preview && allowReview
  const audio = twoPass && provider === 'aliyun' ? audioWindow() : null
  const geminiDraft = twoPass && provider === 'gemini'
  const short =
    options.clauses &&
    audio &&
    createClauseStream({
      audio,
      send,
      decode(pcm, current) {
        // No speculative queue. A pending final, long review or other short window wins.
        if (jobs || disabled || done || finishing) return
        jobs++
        const task = reviewQueue.then(() => (current() && !done && !disabled ? timedReview(pcm) : null))
        reviewQueue = task.catch(disableReview).finally(() => {
          jobs--
          end()
        })
        return task
      },
    })
  if (provider === 'aliyun') {
    try {
      dash = connectFun(
        env,
        hints,
        {
          liveCanvas: directFun && options.preview === true,
          shortTurns: !!short,
          send(item) {
            send(item)
            if (item.partial) short?.partial?.(item, clock * 100)
          },
          ready,
          fail,
          sentence(item, start, stop) {
            if (!audio || short) {
              if (short) short.reset(item.id)
              const complete = Number.isFinite(start) && Number.isFinite(stop) && stop > start
              // The final never waits behind a speculative decode. Re-listen to
              // the original interval separately for the presenter's math audit.
              send({ ...item, ...(complete ? { to: stop / 1000 } : {}) })
              if (!short || !complete || disabled || !mathSignal.test(item.final)) return
              const clip = audio.slice(
                Math.max(0, start - 200, stop - 27000),
                Math.min(stop + 200, clock * 100),
              )
              if (!clip || jobs >= 3) return
              jobs++
              reviewQueue = reviewQueue
                .then(async () => {
                  if (disabled || done) return
                  const answer = await timedReview(clip)
                  const proof = answer?.heard ?? answer?.text
                  if (proof && !done) send({ id: item.id, independent: proof })
                })
                .catch(disableReview)
                .finally(() => {
                  jobs--
                  end()
                })
              return
            }
            const pcm = !disabled && item.final && audio.slice(start, stop)
            if (item.final) send({ partial: item.final, id: item.id, replace: true, checking: !!pcm })
            // Queue even fallbacks so a later sentence cannot overtake a slow decode.
            jobs++
            reviewQueue = reviewQueue
              .then(async () => {
                if (done) return
                if (pcm && !disabled) {
                  try {
                    const { text } = await timedReview(pcm)
                    const final = chooseTranscript(item.final, text?.trim(), hints)
                    if (final !== item.final) item = { ...item, heard: item.final, final }
                  } catch {
                    disableReview()
                  }
                }
                if (!done) send(item)
              })
              .finally(() => {
                jobs--
                end()
              })
          },
          finish() {
            dashDrained = true
            if (!finishing) fail('百炼转写已结束，请重新开始收音')
            else end()
          },
        },
        Remote,
      )
    } catch {
      return fail('请确认百炼工作空间和密钥')
    }
  } else if (provider === 'openai') {
    upstream = new Remote('wss://api.openai.com/v1/realtime?intent=transcription', {
      headers: { Authorization: 'Bearer ' + env.OPENAI_API_KEY },
    })
    upstream.on('open', () =>
      tell({
        type: 'session.update',
        session: {
          type: 'transcription',
          audio: {
            input: {
              format: { type: 'audio/pcm', rate: 24000 },
              transcription: transcriptionSettings(hints),
              turn_detection: null,
            },
          },
        },
      }),
    )
    upstream.on('message', (raw) => {
      let e
      try {
        e = JSON.parse(raw)
      } catch {
        return fail('语音服务响应无效')
      }
      if (e.type === 'session.updated') ready()
      if (e.type === 'input_audio_buffer.committed') {
        waiting.push(e.item_id)
        flush()
      }
      if (e.type === 'conversation.item.input_audio_transcription.delta')
        send({ partial: e.delta, id: e.item_id })
      if (e.type === 'conversation.item.input_audio_transcription.completed') {
        results.set(e.item_id, e)
        flush()
      }
      if (e.type === 'error' || e.type?.endsWith('.failed'))
        fail('实时转写失败，请检查 OpenAI 模型权限和余额')
    })
    upstream.on('error', () => fail('无法连接 OpenAI 转写服务'))
    upstream.on('close', () => fail('实时转写连接已断开'))
  } else if (offline) {
    local = worker(hints, provider === 'whisper-speakers', ready, fail)
  } else ready()
  let reviewQueue = Promise.resolve()
  // Cloud providers return immediately. Optional re-listening stays on this Mac.
  let disabled = false
  function disableReview() {
    if (disabled || done) return
    disabled = true
    send({ warning: '本机辅助听写暂不可用，云端转写仍在继续' })
  }
  if (allowReview && !offline) second = worker(hints, false, () => {}, disableReview)
  async function timedReview(pcm, limit = 8000) {
    let timer
    try {
      return await Promise.race([
        second.run(pcm, 'review'),
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            reject(Error('review timeout'))
            second.stop()
          }, limit)
        }),
      ])
    } finally {
      clearTimeout(timer)
    }
  }
  // A review can take several seconds just as the speaker resumes. On
  // capable Apple silicon Macs keep that work off the MPS caption queue.
  // Never initialise a second model for files, short turns or cloud ASR.
  const separateReview = offline && twoPass &&
    (options.reviewWorker || (!options.worker && backgroundReviewSupported() && createWorker))
  let usePrimary = false
  let reviewed = false
  const waitingReviews = new Set()
  const revertReview = () => { usePrimary = true }
  const measured = (mode, queued, run) => {
    if (!decodeTimes.hasSubscribers) return run()
    const start = performance.now()
    const frame = clock
    return Promise.resolve(run()).finally(() => decodeTimes.publish({
      mode, frame, queuedMs: Math.round(start - queued), elapsedMs: Math.round(performance.now() - start),
      endFrame: clock, atMs: Math.round(performance.timeOrigin + start),
    }))
  }
  async function localReview(pcm) {
    if (!usePrimary && (second || !finishing)) {
      try {
        second ||= separateReview(hints, false, () => {}, revertReview, true)
        // A warm worker can temporarily take longer than real time when
        // the Mac is busy. Do not turn one slow 25 s span into primary
        // queue contention for the rest of the talk. A cold start keeps
        // its shorter timeout. Stopping has an independent deadline.
        const spanMs = pcm.byteLength / 48 // mono PCM16 at 24 kHz
        const budget = reviewed && !finishing
          ? Math.min(60000, Math.max(28000, 3 * spanMs))
          : 28000
        const answer = await timedReview(pcm, budget)
        reviewed = true
        return answer
      } catch {
        second?.stop()
        revertReview()
      }
    }
    // If the optional worker is unavailable, retry the *same* PCM once,
    // in order. Never run two calls on the primary worker concurrently.
    if (done) return {}
    const retry = queue.then(() => done ? {} : local.run(pcm, 'review'))
    queue = retry.catch(() => {})
    return retry
  }
  const extra = directFun ? null : listening({
    run: (pcm, mode, ...args) => {
      if (mode === 'review' && separateReview) return localReview(pcm)
      return audio ? timedReview(pcm) : (local || second).run(pcm, mode, ...args)
    },
    send,
    active: () => !done && !disabled,
    preview: (offline && options.preview) || geminiDraft,
    review: allowReview,
    localPreview: offline && options.preview,
    deferReview: () => offline && options.preview && (!separateReview || usePrimary),
    holdReviewOnPause: () => !!separateReview && !second && !usePrimary,
    finalPending: () => pending > 0 && !finishing,
    enqueue: (fn, mode, item) => {
      if (done || disabled) return
      const review = separateReview && mode === 'review'
      // Several slow but successful reads in a row can leave four
      // groups waiting. Keep a fixed ceiling (<8.1 MB for 6 × 28 s).
      // An unproven worker or a failed reviewer only gets one waiter.
      const reviewLimit = reviewed && !usePrimary ? 6 : 2
      if (review && reviews >= reviewLimit) {
        missed++
        return
      }
      if (review) {
        reviews++
        waitingReviews.add(item)
      }
      jobs++
      const primary = offline && !review
      const queued = performance.now()
      const lane = review && !usePrimary ? 'background' : mode || 'draft'
      const next = (primary ? queue : reviewQueue)
        .then(() => {
          if (review) waitingReviews.delete(item)
          return measured(lane, queued, fn)
        })
        .catch(disableReview)
        .finally(() => {
          if (review) reviews--
          jobs--
          end()
        })
      if (primary) queue = next
      else reviewQueue = next
    },
  })
  const input = directFun ? null : segmenter(
    (buf, voice, remaining) => {
      if (upstream) {
        tell({ type: 'input_audio_buffer.append', audio: buf.toString('base64') })
        byteCount += buf.length
      }
      if (offline || (!upstream && !dash) || allowReview) frames.push(buf)
      extra.frame(buf, voice, remaining)
    },
    (at, to, breath) => {
      const pcm = Buffer.concat(frames)
      const witness = local && options.preview ? extra.draftWitness() : ''
      const gapEvidence = local && options.preview ? extra.gapWitness() : undefined
      frames = []
      if (!dash && ++pending > 8) return fail('转写积压，请检查网络后重试')
      if (upstream) {
        starts.push(at)
        durations.push(byteCount / 48000)
        byteCount = 0
        tell({ type: 'input_audio_buffer.commit' })
      } else if (!dash) {
        const queued = performance.now()
        queue = queue
          .then(async () => {
            if (done) return
            if (local) {
              // A final syllable immediately before stop may be shorter
              // than the local decoder's 400 ms minimum. Pad only its
              // decoding copy, not the source clock, review PCM or ack.
              const tail = options.preview && finishing && pcm.length < 19200
                ? Buffer.concat([pcm], 19200)
                : pcm
              const { text, speaker, speakerReview, uncertainText, heard, gapReview, gapRestored } =
                await measured('final', queued, () => local.run(tail, 'final', witness, undefined, gapEvidence))
              const lostRestriction = (withheld.has(localId) || (heard && privateTurn(heard))) &&
                text && !privateTurn(text)
              const omit = withheld.get(localId) || /(?:别|不要|请勿)记录/u.test(heard || '')
              withheld.delete(localId)
              if (lostRestriction)
                send({
                  ...(omit ? {} : { review: text, gapReview: true }), at, to,
                  warning: '本段出现过发布限制，未将有分歧的听写送入画布。',
                })
              else if (gapReview)
                send({
                  review: gapReview, at, to, gapReview: true,
                  warning: '这一段两次听写有分歧，候选内容已留在「长段复听」，请核对。',
                })
              else if (!text && !uncertainText && gapEvidence && pcm.length >= 6 * 48000)
                send({ warning: '这一段未能定稿，请核对原声或长段复听。', at, to })
              if (uncertainText)
                send({
                  review: uncertainText,
                  captionCheck: true,
                  at,
                  to,
                  warning: '发现疑似无关字幕，已单独保留在「长段复听」，未送入画布。',
                })
              const details = {
                ...(gapRestored && text && !lostRestriction ? { gapRestored: true } : {}),
                ...(provider === 'whisper-speakers' ? { to, speakerReview } : {}),
                ...(heard && !lostRestriction ? { heard } : {}),
              }
              result(
                lostRestriction ? '' : text,
                localId,
                speaker,
                at,
                options.preview ? { ...details, ack: Math.round(to * 10) } : details,
              )
            } else result(await (options.recognize || recognize)(env, pcm, hints), localId, undefined, at)
          })
          .catch(() => fail(local ? '本机听写失败，请重试' : 'Gemini 听写失败，请检查网络、模型权限和余额'))
      }
      const localId = extra.commit(pcm, at, to, breath)
    },
    ...(geminiDraft ? [10, 230] : phraseWindow(provider, options.preview)),
    offline && options.preview,
    offline && options.preview,
  )
  client.on('message', (buf, binary) => {
    if (done || finishing) return
    if (binary && buf.length === 4800) {
      audio?.push(buf)
      dash?.frame(buf)
      input?.frame(buf)
      clock++
      if ((options.preview || allowReview) && clock % 10 === 0) {
        // Silence can be discarded only after every prior final. Keep pre-roll.
        const ack = offline && options.preview && !pending && !input.speaking ? clock - 3 : undefined
        send({ elapsed: clock / 10, ack })
      }
      if (input && clock % 10 === 0 && !input.speaking) extra.tick(clock / 10)
    } else if (local && !binary && buf.toString() === 'pace') queue.then(() => send({ more: true }))
    else if (!binary && buf.toString() === 'stop') {
      if (options.preview || allowReview) send({ elapsed: clock / 10 })
      input?.finish()
      extra?.finish()
      finishing = true
      // On stop, finish all pending finals first. If the independent
      // decoder has a backlog, lend it the primary worker until caught
      // up. Ignore items already claimed by the ordered review queue.
      // A failure is handled by that same queue when it awaits the read.
      if (reviewed && !usePrimary && reviews >= 3) {
        queue = queue.then(async () => {
          for (const { decode } of waitingReviews) {
            if (done || disabled || usePrimary) break
            const queued = performance.now()
            await decode((pcm, mode) => measured('drain', queued, () => local.run(pcm, mode)))
          }
        }).catch(() => {})
      }
      dash?.finish()
      end()
      clearTimeout(timeout)
      if (!done) timeout = setTimeout(() => {
        end(true)
        if (!done) fail('等待最后一句转写超时')
      }, 40000)
    } else fail('音频格式无效')
  })
  client.on('error', () => client.close())
  client.on('close', () => {
    short?.stop?.()
    clearTimeout(timeout)
    done = true
    local?.stop()
    second?.stop()
    dash?.close()
    upstream?.close()
  })
}
