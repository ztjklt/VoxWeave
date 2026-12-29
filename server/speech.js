import { WebSocket } from 'ws'
import { channel } from 'node:diagnostics_channel'
import { backgroundReviewSupported, createWorker } from './local.js'
import { audioWindow, chooseTranscript } from './secondPass.js'
import { createClauseStream, mathSignal } from './shortClauses.js'
import { listening } from './listening.js'
import { connectFun } from './funAsr.js'
import { recognize } from './providers.js'
import { privateTurn } from './topicEvents.js'
import { explicitRemoval } from '../src/withdrawal.js'
import { sessionSpellings } from '../src/phonetics.js'
import { privateTerm, termBudget } from '../src/terms.js'

import { buildAsrContext, parseContextFrame, publicRow, reviewContext } from './asrContext.js'
import { disambiguate, findAmbiguity } from './disambiguate.js'
import { detectRepair } from './asrRepair.js'
import { animationPlan } from './animation.js'
import { createDirector, shouldWait, WAIT_AFTER_MS } from './animationDirector.js'

// Opt-in measurements for a local rehearsal. No recording, transcript,
// glossary, filename or speaker identity goes into this channel.
const decodeTimes = channel('zhiyu.speech.decode')

// Each frame is 100 ms of 24 kHz mono PCM16. Keep a little pre-roll for plosives.
// A solo file can use longer phrases than the interactive mic. Keep
// speaker-aware audio in short windows, so voice changes remain detectable.
export function phraseWindow(provider, live) {
  // A deliberate pause in an imported interview often lasts less than
  // a second. Split at that breath while preserving long continuous speech.
  if (provider === 'whisper' && !live) return [4, 230]
  if (provider === 'whisper' && live) return [8, 125]
  return [provider === 'whisper-speakers' ? 4 : 6, 125]
}
// Local Whisper is single-slot and CPU-bound. Merge adjacent queued segments
// instead of cutting the session when the decoder falls behind.
const MAX_LOCAL_PENDING = 6
const MAX_MERGE_BYTES = 125 * 4800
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

// A short answer can be only two or three packets. Before discarding it
// as an energy spike, look for periodic voicing in the 80–400 Hz range.
// Zero-mean autocorrelation excludes DC and isolated clicks. The decoder
// still decides whether any word is present; no text is inferred here.
function periodicVoice(buf) {
  if (buf.length !== 4800) return false
  const samples = new Float32Array(800)
  let sum = 0
  for (let i = 0; i < samples.length; i++) sum += samples[i] = buf.readInt16LE(6 * i)
  const mean = sum / samples.length
  let energy = 0
  for (let i = 0; i < samples.length; i++) energy += (samples[i] -= mean) ** 2
  if (energy < samples.length * silencePower) return false
  for (let lag = 20; lag <= 100; lag++) {
    let correlation = 0
    for (let i = lag; i < samples.length; i++) correlation += samples[i] * samples[i - lag]
    if (correlation >= 0.6 * energy) return true
  }
  return false
}

export function segmenter(push, commit, pause = 6, maxFrames = 125, liveLocal = false, adaptive = false) {
  // Plain Whisper can reject short noise bursts and trim the quiet tail.
  // Keep streaming the draft independently; never duplicate speech as pre-roll.
  const options = typeof liveLocal === 'object' ? liveLocal : {}
  if (typeof liveLocal === 'object') {
    liveLocal = !!options.liveLocal
    adaptive = !!options.adaptive
  }
  const { trimTail = false, minFrames = 0, observe, discard } = options
  const history = [], floor = [], chunk = []
  let voiced = 0
  const append = (buf, voice, remaining) => {
    if (trimTail) chunk.push(buf)
    else push(buf, voice, remaining)
    observe?.(buf, voice, remaining)
  }
  let leading = [],
    lastVoiced,
    trailingBins = 0,
    quietWindow = [],
    limit = maxFrames,
    spoken = 0,
    quiet = 0,
    elapsed = 0,
    start = 0
  function finish(early = false, stop = false) {
    const trim = trimTail ? quiet : 0
    const shortVoice = trimTail && voiced >= 2 && voiced < minFrames &&
      chunk.slice(chunk.length - spoken, chunk.length - trim).some(periodicVoice)
    if (spoken && (voiced >= minFrames || shortVoice || (stop && quiet === 0))) {
      // For very brief replies preserve the original 400 ms of end context
      // for decoding, outside the final timestamp and next 300 ms pre-roll.
      const release = shortVoice ? Math.min(4, Math.max(0, trim - 3)) : 0
      for (const frame of chunk.slice(0, chunk.length - trim + release)) push(frame)
      commit(start, (elapsed - trim) / 10, early ? pause + 1 : 0)
    } else if (spoken) discard?.()
    leading = trim ? chunk.slice(-Math.min(trim, 3)) : []
    chunk.length = 0
    voiced = 0
    // After an early cut retain the next deadline for continuous speech.
    // Only the following turn may borrow the saved time (at most 1 s).
    limit = early ? maxFrames + (maxFrames - spoken) : maxFrames
    spoken = quiet = trailingBins = 0
    lastVoiced = undefined
    history.length = 0
    quietWindow = []
  }
  return {
    finish: () => finish(false, true),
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
      if (options.adaptive) {
        floor.push(Math.sqrt(meanPower))
        if (floor.length > 20) floor.shift()
      }
      const threshold = floor.length ? Math.max(280, Math.min(600, ...floor) * 2.2) : 280
      const voice = meanPower > threshold ** 2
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
      for (const chunk of leading) append(chunk, false)
      leading = []
      append(buf, voice, limit - spoken - 1)
      if (voice) voiced++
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

export function transcriptionSettings(hints, context) {
  const keywords = termBudget(String(hints || '').replace(/[<>]/g, ' ')).terms.slice(0, 20)
  const guided = (context?.keywords || []).filter(k => !privateTerm(k) && !/[<>\r\n]/.test(k)).slice(0, 20)
  return {
    model: 'gpt-live-transcribe',
    languages: ['zh-cn', 'en'],
    delay: 'low',
    prompt: context?.prompt || '以普通话为主的中文访谈、辩论或演讲，偶尔出现英文专有名词。使用简体中文。',
    // A valid empty update revokes the original keywords as well. Do not
    // repopulate them from the first handshake.
    ...(Array.isArray(context?.keywords) ? { keywords: guided } : keywords.length ? { keywords } : {}),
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
  let spellingHints = hints
  let spellings = provider === 'aliyun' && hints ? sessionSpellings(hints) : null
  // Captions already hide a turn after a privacy cue. Preserve that
  // decision for the authoritative local record too, even if a later
  // partial or a spelling correction dropped the cue. No text is cached.
  const withheld = new Map()
  const partialEnds = new Map()
  const noRecord = /(?:别|不要|请勿)记录/u
  const hiddenIntervals = []
  const openedWith = buildAsrContext({ hints })
  let context = openedWith
  let previewHints = hints || '', previewCustom = ''
  let lastHintsSent = hints
  let upstream,
    frames = [],
    pending = 0,
    tail,
    backpressure = false,
    finishing = false,
    queue = Promise.resolve(),
    done = false
  let finalCount = 0
  const recentFinals = []
  // Flag false starts without ever rewriting or dropping the spoken text.
  const annotateFinal = (msg) => {
    if (typeof msg?.final !== 'string' || !msg.final || msg.replayed) return msg
    const repair = detectRepair(msg.final, recentFinals)
    recentFinals.push(msg.final)
    if (recentFinals.length > 8) recentFinals.shift()
    return {
      ...msg,
      ...(repair ? { repair } : {}),
      ...(!msg.speaker && (!directFun || options.title !== undefined || options.speakers) ? { speakerNote } : {}),
    }
  }
  function restrictDraft(id, partial) {
    if (!privateTurn(partial)) return
    withheld.set(id, withheld.get(id) || noRecord.test(partial))
    clearAnimation()
  }
  const send = (data) => {
    if (options.accountActive && !options.accountActive()) return
    if (data.id && data.partial) {
      // Streaming deltas can split a privacy cue across adjacent frames.
      const partial = data.replace ? data.partial : (partialEnds.get(data.id) || '') + data.partial
      if (!data.replace) partialEnds.set(data.id, partial.slice(-24))
      restrictDraft(data.id, partial)
    }
    if (data.id && data.partial && withheld.has(data.id)) data = { ...data, private: true }
    if (data.review && (noRecord.test(data.review) ||
        hiddenIntervals.some(([start, end]) => data.to > start && data.at < end)))
      data = { warning: '本段包含禁记要求，已略过复听结果。', at: data.at, to: data.to }
    if (client.readyState !== WebSocket.OPEN) return
    client.send(JSON.stringify(data))
    // Keep the canvas in step with finalized turns during long sessions.
    // A progress frame is advisory only: it never carries or replaces text.
    if (typeof data?.final === 'string' && data.final && !data.replayed) {
      finalCount++
      if (finalCount % 3 === 0)
        client.send(JSON.stringify({ progress: { finals: finalCount, at: clock / 10, pending } }))
    }
  }
  const fail = (message, code) => {
    if (done) return
    done = true
    send({ error: message, ...(code ? { code } : {}) })
    client.close()
  }
  let timeout = setTimeout(() => fail('语音服务连接超时'), 15000)
  const startedAt = new Date().toISOString()
  const speakerMode = provider === 'whisper-speakers' ? 'voice-separated' : 'not-separated'
  const speakerNote = speakerMode === 'voice-separated' ? '按声纹区分发言人' : '未区分发言人'
  const metaSpeakers = (Array.isArray(options.speakers) ? options.speakers : []).slice(0, 8)
  const sessionTitle = String(options.title || '').trim().slice(0, 40)
  let sessionReady = false
  const ready = () => {
    sessionReady = true
    clearTimeout(timeout)
    if (!directFun || options.title !== undefined || options.speakers) send({
      meta: { title: sessionTitle, startedAt, speakerMode, speakers: metaSpeakers, speakerNote,
        ...(provider === 'aliyun' && { decoding: { connected: true, terms: openedWith.terms, hotwords: Object.keys(openedWith.hotwords) } }),
      },
    })
    send({ ready: true })
  }
  const end = (deadline = false) => {
    const discard = deadline && offline && reviews && jobs === reviews
    if (finishing && pending === 0 && (!jobs || discard) && dashDrained && !done) {
      if (!deadline && (animationPumping || animationQueue.length)) return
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
  // Optional beats do not block finals. Stop drains them up to the session deadline.
  // One beat per finalized sentence, in order, driven by a session director so
  // the first sentence creates the stage and every later sentence evolves it.
  let animationOn = !options.rehearsal && (options.animation ?? env.ZHIYU_ANIMATION === '1')
  let animationTheme = options.theme
  const plan = options.planAnimation || animationPlan
  const newDirector = () => createDirector({ plan, allowFallback: !options.planAnimation })
  let director = newDirector()
  let nextPaidAt = 0
  async function plannerEnvironment() {
    try {
      await options.unlockPlanner?.()
      // Optional calls must not retry past their short live deadlines.
      return { ...env, retryDraft: false }
    } catch {
      return localOnly
    }
  }
  const localOnly = Object.freeze({ ZHIYU_ANIMATION_AI: '0' })
  const animationQueue = []
  let animationPumping = false,
    lastAnimationAt = 0
  const waitAfterMs = options.waitAfterMs ?? WAIT_AFTER_MS
  const waitTimer =
    waitAfterMs > 0
      ? setInterval(() => {
          if (done || !animationOn || finishing || !clock) return
          if (!director.beat) {
            const out = director.standby()
            if (out?.animation && client.readyState === WebSocket.OPEN)
              send({ animation: out.animation, id: 'standby', at: clock / 10, text: '' })
            return
          }
          if (shouldWait(Date.now(), lastAnimationAt, director.waitingSent, true, waitAfterMs)) {
            const out = director.waiting()
            if (out?.animation && client.readyState === WebSocket.OPEN)
              send({ animation: out.animation, id: 'wait-' + director.beat, at: clock / 10, text: '' })
          }
        }, Math.min(500, Math.max(80, Math.floor(waitAfterMs / 3))))
      : null
  waitTimer?.unref?.()
  function pumpAnimation() {
    if (animationPumping) return
    animationPumping = true
    Promise.resolve()
      .then(async () => {
        while (animationQueue.length && !done) {
          const item = animationQueue.shift()
          try {
            const now = Date.now()
            const paid = env.ZHIYU_ANIMATION_AI === '1' && now >= nextPaidAt
            const plannerEnv = paid ? await plannerEnvironment() : localOnly
            if (!animationOn || item.owner !== director || done) continue
            if (paid) nextPaidAt = Date.now() + 3000
            const out = await director.next(plannerEnv, item.text, item.snapshot, { theme: item.theme })
            if (!animationOn || item.owner !== director) continue
            if (!done && out?.animation && client.readyState === WebSocket.OPEN)
              send({ animation: out.animation, id: item.id, at: item.at, text: item.text })
          } catch {}
        }
      })
      .finally(() => {
        animationPumping = false
        if (!done && animationOn && animationQueue.length) pumpAnimation()
        if (finishing) end()
      })
  }
  function clearAnimation() {
    // In-flight planners may settle after a pause or revocation. Never let
    // their old subject become the next director's focus, even after re-enable.
    animationQueue.length = 0
    director = newDirector()
  }
  function scheduleAnimation(text, id, at, details, snapshot) {
    if (!animationOn || done || !text) return
    if (details?.review || details?.captionCheck || details?.private) return
    animationQueue.push({ text, id, at, snapshot, theme: animationTheme, owner: director })
    lastAnimationAt = Date.now()
    pumpAnimation()
  }
  // Keep optional corrections ordered even when a later cloud sentence
  // arrives before a previous homophone decision. Fast paths stay synchronous.
  const disambig = options.disambiguate || disambiguate
  let finalQueue
  let fileTurn = 0
  let animationEpoch = 0
  let reviewEpoch = 0
  let reviewClosed = false
  const capture = () => ({ snapshot: context, epoch: animationOn ? animationEpoch : null })
  function emitFinal(item, { snapshot, epoch }, counted = false) {
    const issued = reviewEpoch
    const owner = director
    // File imports run without partials, so there is no draft ID to inherit.
    // Attach an immutable turn ID before any asynchronous disambiguation.
    if (!item.id) item = { ...item, id: 'final-' + fileTurn++ }
    const hidden = withheld.has(item.id) || privateTurn(item.final) || privateTurn(item.heard || '') || item.private
    const restricted = hidden || explicitRemoval.test(item.final.trim()) || item.speakerReview != null || item.captionCheck
    // Preserve a local transcript even when the sentence or the earlier
    // reading cannot be passed to an optional semantic service.
    const shareable = !restricted && publicRow({ ...item, text: item.final }) &&
      (!item.heard || publicRow({ text: item.heard }))
    if (hidden) {
      item = { ...item, private: true }
      if (withheld.get(item.id) || noRecord.test(item.final) || noRecord.test(item.heard || '')) {
        item = { ...item, final: '', heard: undefined }
        hiddenIntervals.push([item.at, item.to ?? clock / 10])
      }
    }
    withheld.delete(item.id)
    partialEnds.delete(item.id)
    if (restricted) {
      reviewEpoch++
      clearAnimation()
      recentFinals.length = 0
    }
    const emit = (fixed) => {
      if (done) return
      let accepted = fixed
        ? { ...item, final: fixed.text, heard: item.heard || fixed.audit.heard, audit: fixed.audit }
        : item
      if (spellings) {
        const normalized = spellings(restricted ? '' : accepted.final)
        if (!restricted && normalized.changes?.length && !privateTurn(normalized.text) &&
            !explicitRemoval.test(normalized.text.trim()))
          accepted = { ...accepted, final: normalized.text, heard: accepted.heard || item.final, spellings: normalized.changes }
      }
      const msg = restricted ? item : annotateFinal(accepted)
      send(msg)
      if (shareable && owner === director && epoch === animationEpoch && !msg.repair)
        scheduleAnimation(msg.final, msg.id, msg.at, msg, snapshot)
      if (counted) {
        pending--
        if (offline && backpressure && pending <= 2) {
          backpressure = false
          send({ backpressure: false, pending })
        }
      }
      end()
    }
    const ambiguity = !options.rehearsal && shareable && findAmbiguity(item.final)
    if (!finalQueue && !ambiguity) return emit()
    jobs++
    const task = (finalQueue || Promise.resolve()).then(async () => {
      if (done) return
      let fixed
      if (ambiguity) {
        try {
          const cloud = env.ZHIYU_ASR_AI === '1'
          const current = () => !done && !reviewClosed && issued === reviewEpoch &&
            (!options.accountActive || options.accountActive()) &&
            (!cloud || snapshot === context)
          if (current()) {
            const modelEnv = cloud ? await plannerEnvironment() : localOnly
            if (current()) fixed = await disambig(modelEnv, item.final, cloud ? reviewContext(snapshot) : snapshot)
            if (!current()) fixed = undefined
          }
        } catch { /* A failed optional correction must never drop the original. */ }
      }
      emit(fixed)
    }).finally(() => {
      jobs--
      if (finalQueue === task) finalQueue = undefined
      end()
    })
    finalQueue = task
  }
  const result = (text, id, speaker, at, details, captureAtCommit) =>
    emitFinal({ final: text.trim(), id, speaker, at, ...details }, captureAtCommit, true)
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
      const { at, captured } = starts.shift()
      result(event.transcript || '', id, undefined, at, {}, captured)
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
        context,
        {
          liveCanvas: directFun && options.preview === true,
          shortTurns: !!short,
          send(item) {
            send(item)
            if (item.partial && !withheld.has(item.id)) short?.partial?.(item, clock * 100)
          },
          ready,
          fail,
          sentence(item, start, stop) {
            const captured = capture()
            if (!audio || short) {
              if (short) short.reset(item.id)
              const complete = Number.isFinite(start) && Number.isFinite(stop) && stop > start
              // The final never waits behind a speculative decode. Re-listen to
              // the original interval separately for the presenter's math audit.
              // File imports run without partials, so there is no draft ID to inherit.
    // Attach an immutable turn ID before any asynchronous disambiguation.
    if (!item.id) item = { ...item, id: 'final-' + fileTurn++ }
    const hidden = withheld.has(item.id) || privateTurn(item.final)
              emitFinal({ ...item, ...(complete ? { to: stop / 1000 } : {}) }, captured)
              if (hidden || !short || !complete || disabled || !mathSignal.test(item.final)) return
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
                if (!done) emitFinal(item, captured)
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
              transcription: transcriptionSettings(hints, context),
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
      if (e.type === 'session.updated' && !sessionReady) ready()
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
  // Refresh decoding context on the same connection. OpenAI Realtime accepts
  // session.update mid-session; Fun-ASR accepts continue-task; local workers
  // read the new prompt on their next JSON-line request.
  function applyContext(frame) {
    // Withdrawing a deck also withdraws its confirmed names, including those
    // learned in a previous sentence. A recent/outline refresh is not a reset.
    if (provider === 'aliyun' && frame.hints !== spellingHints) {
      spellingHints = frame.hints
      spellings = spellingHints ? sessionSpellings(spellingHints) : null
    }
    // Only explicit user vocabulary changes invalidate local drafts. A
    // regular recent-turn, outline or theme refresh may occur mid-word.
    if (offline && options.preview && (frame.hints !== previewHints || frame.custom !== previewCustom)) {
      previewHints = frame.hints
      previewCustom = frame.custom
      extra.resetAliases()
    }
    context = buildAsrContext(frame, { local: offline })
    local?.setContext?.(context)
    second?.setContext?.(offline ? context : buildAsrContext(frame, { local: true }))
    // run-task fixes the initial hotwords. continue-task only updates the
    // textual prompt. Acknowledge a send, never claim accuracy or acceptance.
    if (dash?.setContext?.(context) && lastHintsSent !== frame.hints) {
      lastHintsSent = frame.hints
      send({ hintsSent: context.terms })
    }
    if (upstream?.readyState === WebSocket.OPEN) {
      tell({
        type: 'session.update',
        session: {
          type: 'transcription',
          audio: {
            input: { transcription: transcriptionSettings(hints, context), turn_detection: null },
          },
        },
      })
    }
  }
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
        if (!second) {
          second = separateReview(hints, false, () => {}, revertReview, true)
          second.setContext?.(context)
        }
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
    restrictDraft,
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
      if (provider !== 'whisper') extra.frame(buf, voice, remaining, clock / 10)
    },
    (at, to, breath) => {
      const pcm = Buffer.concat(frames)
      const witness = local && options.preview ? extra.draftWitness() : ''
      const gapEvidence = local && options.preview ? extra.gapWitness() : undefined
      frames = []
      if (!dash && ++pending > 8 && !offline)
        return fail('转写积压，请检查网络后重试', 'asr_backpressure')
      const captured = capture()
      const { snapshot, epoch } = captured
      const localId = extra.commit(pcm, at, to, breath)
      if (upstream) {
        starts.push({ at, captured })
        durations.push(byteCount / 48000)
        byteCount = 0
        tell({ type: 'input_audio_buffer.commit' })
      } else if (!dash) {
        // Preserve speaker boundaries, timing witnesses and context snapshots.
        // A merge is safe only while neither piece has been decoded or shown.
        const mergeable = provider === 'whisper' && pending >= MAX_LOCAL_PENDING && tail &&
          tail.snapshot === snapshot && tail.epoch === epoch && !tail.witness && !witness && !tail.gapEvidence && !gapEvidence &&
          !withheld.has(localId) && !withheld.has(tail.localId) &&
          tail.pcm.length + pcm.length <= MAX_MERGE_BYTES
        if (offline && pending >= MAX_LOCAL_PENDING && !backpressure) {
          backpressure = true
          send({
            backpressure: true, pending,
            warning: mergeable ? '本机听写繁忙，已合并相邻语句，请稍候' : '本机听写繁忙，正在排队处理，请稍候',
          })
        }
        if (mergeable) {
          tail.pcm = Buffer.concat([tail.pcm, pcm])
          tail.to = to
          pending--
          return
        }
        const task = { pcm, to, snapshot, epoch, localId, witness, gapEvidence }
        if (offline) tail = task
        const queued = performance.now()
        queue = queue
          .then(async () => {
            if (done) return
            if (tail === task) tail = undefined
            const { pcm, to } = task
            if (local) {
              // A final syllable immediately before stop may be shorter
              // than the local decoder's 400 ms minimum. Pad only its
              // decoding copy, not the source clock, review PCM or ack.
              const audio = (provider === 'whisper' || (options.preview && finishing)) && pcm.length < 19200
                ? Buffer.concat([pcm], 19200)
                : pcm
              const { text, speaker, speakerReview, uncertainText, heard, gapReview, gapRestored } =
                await measured('final', queued, () => local.run(audio, 'final', witness, undefined, gapEvidence, snapshot))
              const lostRestriction = (withheld.has(localId) || (heard && privateTurn(heard))) &&
                text && !privateTurn(text)
              const omit = withheld.get(localId) || [heard, text, gapReview, uncertainText].some((s) => noRecord.test(s || ''))
              if (omit) hiddenIntervals.push([at, to])
              if (lostRestriction)
                send({
                  ...(omit ? {} : { review: text, gapReview: true }), at, to,
                  warning: '本段出现过发布限制，未将有分歧的听写送入画布。',
                })
              else if (gapReview && !omit)
                send({
                  review: gapReview, at, to, gapReview: true,
                  warning: '这一段两次听写有分歧，候选内容已留在「长段复听」，请核对。',
                })
              else if (!text && !uncertainText && gapEvidence && pcm.length >= 6 * 48000)
                send({ warning: '这一段未能定稿，请核对原声或长段复听。', at, to })
              if (uncertainText && !omit)
                send({
                  review: uncertainText,
                  captionCheck: true,
                  at,
                  to,
                  warning: '发现疑似无关字幕，已单独保留在「长段复听」，未送入画布。',
                })
              const details = {
                ...(omit || lostRestriction ? { private: true } : {}),
                ...(gapRestored && text && !omit && !lostRestriction ? { gapRestored: true } : {}),
                ...(provider === 'whisper-speakers' ? { to, speakerReview } : {}),
                ...(heard && !omit && !lostRestriction ? { heard } : {}),
              }
              result(
                omit || lostRestriction ? '' : text,
                localId,
                speaker,
                at,
                options.preview ? { ...details, ack: Math.round(to * 10) } : details,
                captured,
              )
            } else {
              const text = await (options.recognize || recognize)(env, pcm, snapshot.prompt)
              result(text, localId, undefined, at, {}, captured)
            }
          })
          .catch(() => fail(local ? '本机听写失败，请重试' : 'Gemini 听写失败，请检查网络、模型权限和余额'))
      }
    },
    ...(geminiDraft ? [10, 230] : phraseWindow(provider, options.preview)),
    provider === 'whisper' ? {
      liveLocal: !!options.preview,
      adaptive: true,
      minFrames: 4,
      trimTail: true,
      observe: (buf, voice, remaining) => extra.frame(buf, voice, remaining, clock / 10),
      discard: () => extra.discard(),
    } : offline && options.preview,
    offline && options.preview,
  )
  client.on('message', (buf, binary) => {
    if (options.accountActive && !options.accountActive()) return client.close()
    if (done) return
    if (finishing) {
      // No more audio is accepted, but a permission change can still
      // invalidate a correction waiting for the previous final to drain.
      if (!binary && buf.toString().startsWith('context:')) reviewClosed = true
      return
    }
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
    } else if (!binary && buf.toString().startsWith('context:')) {
      const parsed = parseContextFrame(buf.toString())
      if (parsed) {
        applyContext(parsed)
        if (parsed.theme) animationTheme = parsed.theme
      }
    } else if (!binary && (buf.toString() === 'animation:1' || buf.toString() === 'animation:0')) {
      animationOn = !options.rehearsal && buf.toString() === 'animation:1'
      if (!animationOn) {
        animationEpoch++
        clearAnimation()
      }
    } else if (!binary && buf.toString() === 'pace') {
      // File import paces frames with `pace` for both local Whisper and the
      // Fun-ASR fallback; cloud live streams are pushed continuously.
      if (local) queue.then(() => send({ more: true }))
      else if (dash) send({ more: true })
    }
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
      }, offline && pending >= MAX_LOCAL_PENDING ? pending * 20000 : 40000)
    } else fail('音频格式无效')
  })
  client.on('error', () => client.close())
  client.on('close', () => {
    short?.stop?.()
    clearInterval(waitTimer)
    animationQueue.length = 0
    clearTimeout(timeout)
    done = true
    local?.stop()
    second?.stop()
    dash?.close()
    upstream?.close()
  })
}
