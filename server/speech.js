import { WebSocket } from 'ws'
import { channel } from 'node:diagnostics_channel'
import { aliasSource, backgroundReviewSupported, createWorker, localNonSpeech, localQuality } from './local.js'
import { audioWindow, chooseTranscript } from './secondPass.js'
import { createClauseStream, mathSignal } from './shortClauses.js'
import { listening } from './listening.js'
import { connectFun } from './funAsr.js'
import { recognize } from './providers.js'
import { lostVocabulary, narrowAliases, restrictedReading, retainedPrompt, speechHints, vocabularyBook } from './speechPrivacy.js'
import { explicitRemoval, noRecord, noRecordInReadings, privateWithdrawal, withholdNextScreen, privacyRemoval } from '../src/withdrawal.js'
import { screenTurns } from '../src/nextScreen.js'
import { posterContext, posterPreviewPending, posterStatusReport, protectedPosterRequest, withdrawLastPoster } from '../src/posterVeto.js'
import { finalPosterRemoval, requestedOriginal } from '../src/engine/posterRemoval.js'
import { sessionSpellings } from '../src/phonetics.js'
import { privateTerm, termBudget } from '../src/terms.js'

import { buildAsrContext, parseContextFrame, publicRow, reviewContext } from './asrContext.js'
import { disambiguate, findAmbiguity } from './disambiguate.js'
import { detectRepair } from './asrRepair.js'
import { correctionCue, earlyCorrection } from '../src/engine/spokenCommands.js'
import { animationPlan } from './animation.js'
import { createDirector, shouldWait, WAIT_AFTER_MS } from './animationDirector.js'

// Opt-in measurements for a local rehearsal. No recording, transcript,
// glossary, filename or speaker identity goes into this channel.
const decodeTimes = channel('zhiyu.speech.decode')
const lateGapTimes = channel('zhiyu.speech.late-gap')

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
// If only the last 10 ms carries the onset, the next packet has not
// arrived yet. Require an actual rise rather than DC or a sharp click.
// A short period of a low voice need not cross zero within this frame.
function sustainedEdge(buf) {
  let peak = 0, sum = 0, power = 0, tail = 0
  for (let i = buf.length - 480; i < buf.length; i += 2) {
    const value = buf.readInt16LE(i)
    sum += value
    peak = Math.max(peak, Math.abs(value))
    power += value ** 2
    if (i >= buf.length - 240) tail += value ** 2
  }
  const variance = power / 240 - (sum / 240) ** 2
  return variance > silencePower && tail * 4 >= power && peak ** 2 < 16 * power / 240
}
// The opening utterance can finish before there is enough data for the
// relative background estimate. Only trust a clean, deep breath between
// two clear foregrounds. This is not a second fixed deadline: sustained
// speech, clipped onsets and ambiguous dips all use the original rules.
function openingBreath(history, packet, buf) {
  if (history.length < 250 || history.at(-1) > 48) return false
  const head = packet.findIndex(value => value > 48)
  if (head < 0 || !history.slice(head - 25).every(value => value <= 48)) return false
  if (packet.slice(head).filter(value => value >= 58).length < 2) {
    // A syllable can begin in the last 10–20 ms. Averaging the entire
    // packet with the preceding pause can bury an audible onset.
    // Demand a modulated edge above the speech floor and a clear rise
    // from the room tone. A click or DC step does not count as a voice.
    if (head < packet.length - 2 || !sustainedEdge(buf)) return false
    const bed = history.slice(head - 25).concat(packet.slice(0, head))
    const baseline = bed.reduce((sum,v) => sum+v, 0) / bed.length
    if (packet.at(-1) < 58 && packet.at(-1) - baseline < 12) return false
  }
  const lead = history.slice(0, head - 25).sort((a, b) => a - b)
  const peak = lead[Math.floor(lead.length * 0.9)]
  const middle = lead[Math.floor(lead.length * 0.5)]
  return peak >= 70 && middle >= 60 && peak - middle >= 3
}
// A quiet interval can straddle the rounded energy threshold by a dB
// or two. Do not let that single ripple become the onset. Keep the same
// minimum duration, and require either a clear return or a deeper,
// longer valley before a quieter return. The packet stays indivisible.
function roomToneReturn(history, packet, buf, floor, length) {
  if (history.at(-1) > floor + 2) return false
  const head = packet.findIndex(value => value > floor + 2)
  if (head < 0) return false
  const bed = history.slice(head - length).concat(packet.slice(0, head))
  let ripple = 0
  for (const value of bed) {
    if (value > floor + 2 || (value > floor && ++ripple > 3)) return false
  }
  const strong = floor + 8
  const lead = history.slice(head - length - 50, head - length)
  if (lead.filter(value => value >= strong).length < 5) return false
  const middle = bed.sort((a, b) => a - b)[Math.floor(length / 2)]
  if (middle >= floor) return false
  const soft = length >= 30 && middle <= floor - 4
  const minimum = soft ? Math.max(floor + 5, middle + 9) : strong
  let voiced = 0, peak = 0
  for (let i = head; i < packet.length; i++) {
    if (packet[i] <= floor + 2 || !sustainedEdge(buf.subarray(0, (i + 1) * 480))) break
    peak = Math.max(peak, packet[i])
    voiced++
  }
  return peak >= minimum && (voiced >= 2 || head === packet.length - 1)
}
// Between turns a steady room tone can stay above the silence gate.
// Before a full four seconds of history, require a longer break than
// the normal foreground rule AND a modulated return. No timeout cuts.
function resumedSpeech(history, packet, buf) {
  if (history.length < 250 || history.at(-1) > 63) return false
  // Estimate the foreground before the pause, never from the new onset.
  const lead = history.slice(0, -30).sort((a,b) => a-b)
  const high = lead[Math.floor(lead.length * .9)]
  const middle = lead[Math.floor(lead.length * .5)]
  if (high < 70 || middle < 60 || high - middle < 4) return false
  const floor = Math.min(61, high - 17)
  if (roomToneReturn(history, packet, buf, floor, 30)) return true
  const head = packet.findIndex(value => value > floor)
  if (head < 0 || !history.slice(head - 30).every(v => v <= floor)) return false
  const strong = floor + 8
  if (history.slice(head - 80, head - 30).filter(v => v >= strong).length < 5) return false
  let voiced = 0, rise = false
  for (let i=head; i<packet.length; i++) {
    if (packet[i] <= floor || !sustainedEdge(buf.subarray(0,(i+1)*480))) continue
    voiced++
    if (packet[i] >= strong) rise = true
  }
  return rise && (voiced >= 2 || head === packet.length-1)
}

// A low music bed may never fall below the absolute silence threshold.
// After four seconds of local speech look for a sustained dip relative
// to the last four seconds, followed by an onset in this new packet.
// The short-lived history contains only 10 ms energy bins.
function relativePause(history, packet, opening, buf) {
  if (history.length < 400)
    return opening ? openingBreath(history, packet, buf) : resumedSpeech(history, packet, buf)
  const ordered = [...history].sort((a, b) => a - b)
  const peak = ordered[360]
  const threshold = Math.min(61, peak - 17)
  const head = packet.findIndex((value) => value > threshold)
  if (head < 0 || threshold < 49) return false
  if (history.slice(head - 21).every(value => value <= threshold)) return true
  if (peak >= 70 && ordered[200] >= 60 && peak - ordered[200] >= 4 &&
      (roomToneReturn(history, packet, buf, threshold, 21) ||
       roomToneReturn(history, packet, buf, threshold, 30))) return true
  // A shorter breath can be useful before a hard cut, but only between
  // two foregrounds. Do not turn a steady tone, an isolated impulse, or
  // a dip in a quiet speaker into a new turn. Never cut inside a packet.
  if (peak < 70 || !history.slice(head - 16).every(value => value <= threshold)) return false
  const middle = ordered[200]
  if (middle < 60 || peak - middle < 4) return false
  const strong = threshold + 8
  if (history.slice(head - 56, head - 16).filter(value => value >= strong).length < 3) return false
  // At a packet edge the louder vowel can land in the next packet.
  // Require a deep continuous trough plus a voiced, clearly audible edge.
  // No later packet is needed and no part of the onset has to be replayed.
  if (head >= 8 && threshold >= 54 && packet[head] >= 62 &&
      history.slice(head - 16).concat(packet.slice(0, head)).every(v => v <= threshold - 9) &&
      packet.slice(head).every((v, i) => v >= 62 && sustainedEdge(buf.subarray(0, (head + i + 1) * 480))))
    return true
  let onset = 0, sustain = 0
  for (let i = head; i < packet.length; i++) {
    if (packet[i] <= threshold || !sustainedEdge(buf.subarray(0, (i + 1) * 480))) continue
    if (packet[i] >= strong) onset++
    sustain++
  }
  return onset > 0 && (sustain >= 2 || head === packet.length - 1)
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
  let voiced = 0, opening = true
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
      opening = false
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
      let voice = meanPower > threshold ** 2
      const edge = packet && opening && history.length >= 250 && history.length < 400 &&
        packet.at(-1) > 48 && history.at(-1) <= 48 && sustainedEdge(buf)
      if (packet && (voice || edge) && limit === maxFrames && relativePause(history, packet, opening, buf)) {
        finish()
        voice = true
      }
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
  const keywords = termBudget(speechHints(String(hints || '')).replace(/[<>]/g, ' ')).terms.slice(0, 20)
  const guided = (context?.keywords || []).filter(k => !privateTerm(k) && !restrictedReading(k) && !/[<>\r\n]/.test(k)).slice(0, 20)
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
  hints = speechHints(hints)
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
  let spellings = provider === 'aliyun' && hints ? sessionSpellings(hints) : null
  let spellingRevision = 0
  // Captions already hide a turn after a privacy cue. Preserve that
  // decision for the authoritative local record too, even if a later
  // partial or a spelling correction dropped the cue. No text is cached.
  const withheld = new Map()
  // A restriction from any other reading can only hide the turn. The
  // optional one-shot veto below never carries speech or a material ID.
  const mixedVeto = new Set()
  // A final on another provider ID cannot settle an outstanding draft.
  // This only narrows immediate controls. Keep all transcript decisions
  // (including withheld readings) attached to their original IDs.
  let draftTurn, previousPosterContext, previousTurnEnd, previousPosterSpeaker
  let previousRequest = false
  const screen = screenTurns()
  const partialEnds = new Map()
  const hiddenIntervals = []
  let context = buildAsrContext({ hints })
  let openedWith
  let vocabulary = { hints, custom: '', preset: '' }
  let vocabularyEpoch = 0
  let preview, previewEpoch = 0, previewBusy
  // Server-only experiment on an existing lane. A ticket holds the listener's
  // callback for this turn, without copying the PCM or storing draft words.
  const tailPreview = offline && options.preview === true && env?.ZHIYU_TAIL_PREVIEW === '1'
  let tailTicket, voicedThrough = 0, tailRunning = false
  const cpuTurns = new WeakSet()
  // The independent recognizer sends only a restriction bit, not its words.
  // Until the primary final distinguishes "this" from "next", keep later
  // drafts off the projector. Never convert this guess into a lasting veto.
  const sealedPreviews = new Set()
  function stopPreview() {
    const lane = preview
    tailTicket = undefined
    tailRunning = false
    preview = undefined
    try { lane?.stop?.() } catch {}
    // A completed read may already be delivering its restriction bit.
    // Give those promise callbacks precedence over a broken stop hook.
    if (lane && previewBusy?.release) setImmediate(previewBusy.release)
  }
  function previewReady() {
    try { return preview?.available() === true }
    catch { stopPreview(); return false }
  }
  // No text or lexical callback is stored on the turn. A vocabulary reset
  // may narrow its disclosure decision, never reopen it.
  function restrictPreview(turn) {
    return omit => {
      if (typeof omit !== 'boolean' || done) return
      turn.previewWithheld = turn.previewWithheld || omit
      clearAnimation()
    }
  }
  const unsentAudio = new Set()
  const pendingAliases = new Set()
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
  // Retain only a bounded, literal command fragment for this turn. It may
  // grow, never change or shrink. Only a complete, identical-prefix final
  // can act. A fragment already restricted on its own still has to pass
  // the stronger check in restrictDraft, including a definite object.
  const vetoPrefixes = new Map()
  const prefix = /^[请麻烦先现在暂时马上刚才的这那一张幅页原图片照截图表，,把将不许要再用别得允许准禁止勿继续直接对外展示显播放大公开投屏幕影画布映出来上下去到了吧撤回掉除拿移隐藏收起关闭选错反说讲放 \t]{1,64}$/u
  function restrictDraft(id, partial, unfinished = false, direct = false) {
    if (!restrictedReading(partial)) return
    invalidateGaps()
    if (!direct || !withdrawLastPoster(partial)) mixedVeto.add(id)
    if (!screen.draft(id, partial, unfinished))
      withheld.set(id, withheld.get(id) || noRecord.test(partial))
    clearAnimation()
  }
  const reviewOmitted = '本段包含禁记要求，已略过复听结果。'
  const containsOmitted = ({ at, to }) => hiddenIntervals.some(([start, end]) => to > start && at < end)
  // A local re-listen can finish before its cloud final. Hold the text
  // only in this stream, without blocking new drafts or retaining PCM.
  const pendingReadings = []
  let cloudThrough = 0
  function releaseReadings(through) {
    cloudThrough = Math.max(cloudThrough, through)
    while (pendingReadings.length && pendingReadings[0].to <= cloudThrough)
      send(pendingReadings.shift())
  }
  const draftWarning = '临时听写未完成，仍在尝试逐句定稿。'
  let draftFailed = false
  const send = (data) => {
    if (options.accountActive && !options.accountActive()) return
    if (data.partial && previewBusy?.deliveringTail && previewBusy.pause.id === data.id && !previewBusy.current()) return
    if (draftFailed && (data.partial || data.final)) {
      draftFailed = false
      data = { ...data, clearCaptureNotice: draftWarning }
    }
    if (directFun && data.id && typeof data.partial === 'string') {
      const collision = draftTurn && draftTurn.id !== data.id
      if (collision) mixedVeto.add(draftTurn.id)
      if (collision || !data.partial.trim()) mixedVeto.add(data.id)
      if (!draftTurn || collision) draftTurn = { id: data.id, invalid: mixedVeto.has(data.id) }
      // A reset remains disqualifying even if the next hypothesis happens
      // to start with an earlier restricted fragment.
      if (!data.partial.trim() || !data.replace || data.private || data.replayed || data.checking ||
          data.partial.length > 64 || !data.partial.startsWith(draftTurn.prefix || '')) draftTurn.invalid = true
      if (!draftTurn.invalid && prefix.test(data.partial)) draftTurn.prefix = data.partial
      else if (!withdrawLastPoster(data.partial)) draftTurn.invalid = true
    }
    if (data.id && data.partial) {
      // Streaming deltas can split a privacy cue across adjacent frames.
      const partial = data.replace ? data.partial : (partialEnds.get(data.id) || '') + data.partial
      if (!data.replace) partialEnds.set(data.id, partial.slice(-24))
      const direct = !data.checking && !data.private && !data.replayed
      const prior = vetoPrefixes.get(data.id)
      if (!direct || (prior && !partial.startsWith(prior)) ||
          (!withdrawLastPoster(partial) && !prefix.test(partial))) mixedVeto.add(data.id)
      if (!mixedVeto.has(data.id)) vetoPrefixes.set(data.id, partial)
      restrictDraft(data.id, partial, data.replace && !data.checking && !data.private, direct)
    }
    if (data.id && data.partial && withheld.has(data.id)) data = { ...data, private: true }
    // Don't enter the permanent per-ID restriction map while speaker identity
    // is unknown. A pending order hides the preview, not the local transcript.
    else if (data.partial && !data.private && (screen.holds(data.id) ||
        posterPreviewPending(data.partial, previousPosterContext) ||
        [...sealedPreviews].some(turn => turn.previewWithheld === false)))
      data = { ...data, private: true, screenPending: true }
    if (data.omittedReview || (data.review && (noRecordInReadings(data.review) || containsOmitted(data))))
      data = { warning: reviewOmitted, at: data.at, to: data.to }
    if (data.review && !offline && data.to > cloudThrough) {
      pendingReadings.push(data)
      return
    }
    if (client.readyState !== WebSocket.OPEN) return
    if (data.partial && previewBusy?.quick && !data.private && previewBusy.turn === extra.turn &&
        safeReading(data.partial))
      previewBusy.shown = data.id
    client.send(JSON.stringify(data))
    if (data.gapReview && data.review && !data.warning && offline) decision('released', data.at, data.to)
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
    stopPreview()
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
  let outstanding
  const end = (deadline = false) => {
    const discard = deadline && offline && reviews && jobs === reviews
    // All primary turns have now passed the normal publication filters.
    // Only report a number over the capture socket. Outstanding reviews
    // still own their original deadlines, ordering and cancellation.
    if (!done && finishing && !deadline && offline && options.preview && allowReview &&
        !pending && reviews > 0 && reviews === jobs && reviews !== outstanding) {
      outstanding = reviews
      send({ reviewRemaining: reviews })
    }
    if (finishing && pending === 0 && (!jobs || discard) && dashDrained && !done) {
      if (!deadline && (animationPumping || animationQueue.length)) return
      if (discard) {
        // An earlier slow read may be holding up results that are
        // already complete. At the deadline skip gaps, retaining order.
        let delivered = 0
        for (const item of waitingReviews) if (item.publishReady()) delivered++
        missed += reviews - delivered
      }
      if (!offline && allowReview) releaseReadings(Infinity)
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
  // Only names introduced by an actual substitution can invalidate the
  // director's running subject. Literal speech needs no vocabulary grant.
  const animationNames = new Set()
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
            const current = () => animationOn && item.owner === director && !done &&
              (!options.accountActive || options.accountActive())
            if (!current()) continue
            const paid = env.ZHIYU_ANIMATION_AI === '1' && now >= nextPaidAt
            const plannerEnv = paid ? await plannerEnvironment() : localOnly
            if (!current()) continue
            if (paid) nextPaidAt = Date.now() + 3000
            // A planner never needs a decoder prompt. Only local ASR had
            // public recent rows for animation, and only while still current.
            let scope = {}
            if (item.snapshot === context && !reviewClosed) {
              if (!paid) scope = item.snapshot
              else if (item.snapshot.recent) scope = reviewContext(item.snapshot)
            }
            const out = await director.next(plannerEnv, item.text, scope, { theme: item.theme })
            if (!current()) continue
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
    animationNames.clear()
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
  // A possible retraction can discard an optional gap suggestion. It
  // cannot withdraw a sentence, expand a command or alter ordinary reviews.
  let gapEpoch = 0
  // Single-turn reads remain ordinary reviews after stop. A subsequent
  // correction revokes only their pending single-sentence shortcut.
  let shortRevision = 0
  let staged = new WeakMap()
  let yieldLateGap
  function invalidateGaps() {
    yieldLateGap?.()
    gapEpoch++
    staged = new WeakMap()
  }
  // A speaker can disown an earlier statement without supplying a
  // replacement number. Only withdraw unissued optional suggestions. A
  // standalone first-person repair is not a command to erase a record.
  const selfRevision = /^(?:我(?:们)?(?:刚才|前面|之前)?|(?:刚才|前面|之前)(?:我(?:们)?)?)(?:(?:说|讲)(?:错|反)了|(?:要|想|得)?改口(?:了|一下)?)$/u
  const voidStatement = /^(?:刚才(?:的|那|这)?|上)一?(?:句(?:话)?|段(?:话)?)(?:先|就)?(?:作废|不算|说错了|说反了)$/u
  function possibleRetraction(text) {
    if (typeof text !== 'string' || !text) return false
    const compact = text.replace(/[\s\p{Cf}]/gu, '')
    return /撤回|收回|删掉|取消展示/u.test(compact) ||
      compact.split(/[，,。！!；;：:]/u).some(part => selfRevision.test(part) || voidStatement.test(part))
  }
  let afterCue = false
  let reviewClosed = false
  const capture = () => ({ snapshot: context, epoch: animationOn ? animationEpoch : null, spellingRevision })
  const retainedSpelling = turn => turn.beforeAlias && turn.allowedAliases?.correct(turn.beforeAlias)
  function emitFinal(item, captured, counted = false) {
    const { snapshot, epoch, through } = captured
    const issued = reviewEpoch
    const owner = director
    // File imports run without partials, so there is no draft ID to inherit.
    // Attach an immutable turn ID before any asynchronous disambiguation.
    if (!item.id) item = { ...item, id: 'final-' + fileTurn++ }
    if (captured.reading?.omitted) withheld.set(item.id, true)
    const following = screen.pending
    if (screen.finish(item, captured.screenOrder, captured.omitted || withheld.get(item.id)))
      item = { ...item, private: true }
    // Capture the decision before optional work queues this final. A later
    // utterance may already have consumed the one-shot order when it drains.
    if (following || screen.pending) item = { ...item, screenNext: screen.pending }
    const matchingDraft = draftTurn?.id === item.id
    const sameTurn = !draftTurn || matchingDraft
    if (!sameTurn) mixedVeto.add(draftTurn.id)
    const prefixText = vetoPrefixes.get(item.id) || ''
    const disputed = !sameTurn || mixedVeto.has(item.id) || posterStatusReport(item.final) ||
      (prefixText && !item.final?.startsWith(prefixText)) ||
      (Number.isFinite(previousTurnEnd) && item.at < previousTurnEnd)
    // A plain 撤下 used to bypass the live veto checks: the public journal
    // would later replay those words as a new order. Keep a disputed order
    // local, including after save and reopen. Never carry a picture name.
    // An incomplete display prohibition is one utterance split in two.
    // Never extend it to a new speaker or an unrelated later presentation.
    const sameSpeaker = previousPosterSpeaker === item.speaker
    const adjacent = sameSpeaker &&
      !(Number.isFinite(previousTurnEnd) && item.at - previousTurnEnd > 3.5)
    const contextForPoster = adjacent ? previousPosterContext : undefined
    // A complete second sentence is never a bridge from a partial. Keep
    // the ordinary short-command and limited-prefix paths independent.
    const terminal = previousRequest && !finishing && !metaSpeakers.length &&
      adjacent && !contextForPoster && !draftTurn && !prefixText && !disputed &&
      Number.isFinite(item.to) && item.to > item.at && !restrictedReading(item.final) &&
      finalPosterRemoval(item.final)
    previousRequest = directFun && options.preview === true && !options.rehearsal &&
      Number.isFinite(item.to) && item.to > item.at && item.at >= 0 && !item.private && !item.heard &&
      !withheld.has(item.id) && !captured.beforeAlias && !captured.conflict && !!requestedOriginal(item.final)
    const order = withdrawLastPoster(item.final) || terminal
    const protectRequest = protectedPosterRequest(item.final, contextForPoster) ||
      protectedPosterRequest(item.heard, contextForPoster)
    previousPosterContext = posterContext(item.final, contextForPoster) || posterContext(item.heard, contextForPoster)
    previousTurnEnd = item.to
    previousPosterSpeaker = item.speaker
    // A spoken removal is a local control even when it contains no
    // privacy words. Masking the text does not authorize the operation.
    const hidden = withheld.has(item.id) || restrictedReading(item.final) || restrictedReading(item.heard) ||
      item.private || protectRequest || order || withdrawLastPoster(item.heard)
    const removal = captured.removal || [item.final, item.heard].some(text => text &&
      (explicitRemoval.test(text.trim()) || privateWithdrawal({ text, private: hidden })))
    let restricted = hidden || removal || item.speakerReview != null || item.captionCheck
    // Preserve a local transcript even when the sentence or the earlier
    // reading cannot be passed to an optional semantic service.
    // These optional consumers run before the canvas can check a spoken
    // edit. Never let them infer disclosure from a raw or alternate final.
    const cue = correctionCue(item.final) || correctionCue(item.heard)
    const localEdit = cue || earlyCorrection(item.final, afterCue) || earlyCorrection(item.heard, afterCue)
    afterCue = cue
    const shareable = !restricted && !localEdit && publicRow({ ...item, text: item.final }) &&
      (!item.heard || publicRow({ text: item.heard }))
    const current = sameTurn && sameSpeaker && hidden && options.preview === true && !options.rehearsal && !allowReview &&
      !item.private && !item.replayed && !item.imported && !item.heard && !item.speakerReview &&
      !item.captionCheck && !item.repair && !item.gapRestored && !item.screenNext && !following &&
      !captured.omitted && !captured.beforeAlias && !captured.conflict && !withheld.get(item.id) &&
      order && item.final.startsWith(prefixText)
    const veto = current && !disputed
    // Not an instruction. Identify a directly observed, unfinished
    // restriction only on the active, single-track live connection.
    // The renderer must independently prove timing, authority and target.
    const limitedPrefix = current && !veto && matchingDraft && !draftTurn.invalid && directFun && !finishing &&
      !metaSpeakers.length && options.accountActive?.() === true &&
      prefixText && item.final.startsWith(draftTurn.prefix) &&
      restrictedReading(prefixText) && !withdrawLastPoster(prefixText) &&
      Number.isFinite(item.to) && item.to > item.at && item.to <= clock / 10
    draftTurn = undefined
    mixedVeto.delete(item.id)
    vetoPrefixes.delete(item.id)
    if (hidden) {
      item = { ...item, private: true, ...(veto && { posterVeto: true }), ...(limitedPrefix && { limitedPrefix: true }) }
      if (withheld.get(item.id) || noRecord.test(item.final) || noRecord.test(item.heard || '')) {
        item = { ...item, final: '', heard: undefined }
        hiddenIntervals.push([item.at, item.to ?? through ?? clock / 10])
      }
    }
    withheld.delete(item.id)
    partialEnds.delete(item.id)
    if (offline && options.preview && allowReview &&
        (restricted || localEdit || possibleRetraction(item.final) || possibleRetraction(item.heard))) {
      shortRevision++
      invalidateGaps()
    }
    if (restricted || localEdit) {
      reviewEpoch++
      clearAnimation()
      // The next turn can already be waiting before the presenter refreshes
      // the public outline. Keep explicit vocabulary, not the retired prose.
      if (removal) applyContext(vocabulary)
    }
    const emit = (fixed) => {
      pendingAliases.delete(captured)
      if (done) return
      if (captured.reading?.omitted && item.final) {
        // A single-turn re-listen can finish during optional correction.
        restricted = true
        fixed = undefined
        item = { ...item, private: true, final: '', heard: undefined }
        hiddenIntervals.push([item.at, through])
        reviewEpoch++
        clearAnimation()
      }
      const retained = retainedSpelling(captured)
      if (retained && item.final && retained !== item.final) {
        item = { ...item, final: retained, heard: item.heard === retained ? undefined : item.heard }
        fixed = undefined
      }
      let accepted = fixed
        ? { ...item, final: fixed.text, heard: item.heard || fixed.audit.heard, audit: fixed.audit }
        : item
      // A complete turn can wait behind a previous ambiguity check.
      // A later term list must neither rewrite it nor learn from it.
      if (spellings && captured.spellingRevision === spellingRevision) {
        const normalized = spellings(restricted ? '' : accepted.final)
        if (!restricted && normalized.changes?.length && !restrictedReading(normalized.text) &&
            !explicitRemoval.test(normalized.text.trim()))
          accepted = { ...accepted, final: normalized.text, heard: accepted.heard || item.final, spellings: normalized.changes }
      }
      if (restricted) recentFinals.length = 0
      const msg = restricted ? item : annotateFinal(accepted)
      send(msg)
      if (!offline && allowReview && Number.isFinite(through)) releaseReadings(through)
      if (shareable && owner === director && epoch === animationEpoch && !msg.repair && !earlyCorrection(msg.final) &&
          (!retained || publicRow({ text: msg.final }))) {
        if (captured.beforeAlias) {
          for (const name of snapshot.aliases.values())
            if (name && msg.final.includes(name) && !captured.beforeAlias.includes(name)) animationNames.add(name)
        }
        for (const { name } of msg.spellings || []) if (snapshot.terms.includes(name)) animationNames.add(name)
        scheduleAnimation(msg.final, msg.id, msg.at, msg, snapshot)
      }
      if (counted) {
        pending--
        if (liveReview && Number.isInteger(item.ack)) {
          finalizedThrough = item.ack / 10
          if (releaseFinal && finalizedThrough >= releaseFinal.to) releaseFinal.resolve()
        }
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
      // Only here is the preceding ordered final known. A discarded start
      // must not be sent first and marked for review afterwards.
      if (ambiguity && !detectRepair(item.final, recentFinals)) {
        try {
          const cloud = env.ZHIYU_ASR_AI === '1'
          const current = () => !done && !reviewClosed && !captured.reading?.omitted && issued === reviewEpoch &&
            (!options.accountActive || options.accountActive()) &&
            (!cloud || snapshot === context) && (!captured.allowedAliases || !captured.beforeAlias ||
              retainedSpelling(captured) === item.final)
          if (current()) {
            const modelEnv = cloud ? await plannerEnvironment() : localOnly
            if (current()) {
              const scope = cloud ? reviewContext(snapshot) : snapshot === context ? snapshot : { ...snapshot, recent: [] }
              fixed = await disambig(modelEnv, item.final, scope)
            }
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
      // run-task reads these fields synchronously when the socket opens.
      // Pin exactly what was used then, including any earlier withdrawal.
      const opening = () => {
        if (!openedWith) {
          openedWith = context
          lastHintsSent = vocabulary.hints
        }
        return openedWith
      }
      dash = connectFun(
        env,
        {
          get hotwords() { return opening().hotwords },
          get terms() { return opening().terms },
          get funContext() { return opening().funContext },
        },
        {
          liveCanvas: directFun && options.preview === true,
          shortTurns: !!short,
          send(item) {
            send(item)
            if (withheld.has(item.id) || screen.holds(item.id) ||
                (item.partial && posterPreviewPending(item.partial, previousPosterContext))) short?.reset?.(item.id)
            else if (item.partial) short?.partial?.(item, clock * 100)
          },
          ready() {
            ready()
            if (context !== openedWith && !done && !finishing) updateFunContext()
          },
          fail,
          sentence(item, start, stop) {
            const captured = capture()
            if (Number.isFinite(stop) && stop > start) captured.through = stop / 1000
            if (!audio || short) {
              if (short) short.reset(item.id)
              const complete = Number.isFinite(start) && Number.isFinite(stop) && stop > start
              // The final never waits behind a speculative decode. Re-listen to
              // the original interval separately for the presenter's math audit.
              const hidden = withheld.has(item.id) || screen.holds(item.id) || restrictedReading(item.final) ||
                protectedPosterRequest(item.final, previousPosterContext)
              const issued = vocabularyEpoch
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
                  if (disabled || done || issued !== vocabularyEpoch) return
                  const answer = await timedReview(clip)
                  const proof = answer?.heard ?? answer?.text
                  if (proof && !done && issued === vocabularyEpoch && !restrictedReading(proof))
                    send({ id: item.id, independent: proof })
                })
                .catch(disableReview)
                .finally(() => {
                  jobs--
                  end()
                })
              return
            }
            const issued = vocabularyEpoch
            const pcm = !disabled && item.final && audio.slice(start, stop)
            if (item.final) send({ partial: item.final, id: item.id, replace: true, checking: !!pcm })
            // Queue even fallbacks so a later sentence cannot overtake a slow decode.
            jobs++
            reviewQueue = reviewQueue
              .then(async () => {
                if (done) return
                if (pcm && !disabled && issued === vocabularyEpoch) {
                  try {
                    const { text, heard, omitted } = await timedReview(pcm)
                    if (omitted) withheld.set(item.id, true)
                    else {
                      restrictDraft(item.id, heard)
                      restrictDraft(item.id, text)
                    }
                    if (issued === vocabularyEpoch && !withheld.has(item.id)) {
                      const final = chooseTranscript(item.final, text?.trim(), vocabulary.hints)
                      if (final !== item.final) item = { ...item, heard: item.final, final }
                    }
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
  function updateFunContext() {
    // continue-task only changes text. Instant hotwords remain as shown
    // in the original connection receipt until a fresh run-task.
    if (dash?.setContext?.(context) && lastHintsSent !== vocabulary.hints) {
      lastHintsSent = vocabulary.hints
      send({ hintsSent: context.terms })
    }
  }
  // Refresh decoding context on the same connection. OpenAI Realtime accepts
  // session.update mid-session; Fun-ASR accepts continue-task; local workers
  // read the new prompt on their next JSON-line request.
  function applyContext(frame) {
    frame = { ...frame, hints: speechHints(frame.hints), custom: speechHints(frame.custom) }
    // Withdrawing a deck also withdraws its confirmed names, including those
    // learned in a previous sentence. A recent/outline refresh is not a reset.
    if (provider === 'aliyun' && frame.hints !== vocabulary.hints) {
      spellingRevision++
      spellings = frame.hints ? sessionSpellings(frame.hints) : null
    }
    // Only explicit user vocabulary changes invalidate local drafts. A
    // regular recent-turn, outline or theme refresh may occur mid-word.
    const changed = frame.hints !== vocabulary.hints || frame.custom !== vocabulary.custom
    const next = changed && vocabularyBook(frame)
    const revoked = changed && lostVocabulary(vocabularyBook(vocabulary), next)
    if (offline && changed) {
      previewEpoch++
      tailTicket = undefined
      invalidateGaps()
      try {
        preview?.invalidate?.(previewBusy?.restrict, !!previewBusy && previewBusy.turn !== extra.turn)
      } catch { stopPreview() }
      extra.resetAliases()
    }
    if (revoked) {
      vocabularyEpoch++
      for (const turn of pendingAliases) narrowAliases(turn, next)
      if ([...animationNames].some(name => !next.names.has(name))) clearAnimation()
      pendingReadings.length = 0
      if (!offline) extra?.resetAliases()
      short?.reset?.()
    }
    vocabulary = { hints: frame.hints, custom: frame.custom, preset: frame.preset }
    context = buildAsrContext(frame, { local: offline })
    for (const task of unsentAudio) {
      task.decoder = retainedPrompt(task.decoder, context, offline)
      if (revoked) {
        task.witness = ''
        task.gapEvidence = undefined
      }
    }
    local?.setContext?.(context)
    second?.setContext?.(offline ? context : buildAsrContext(frame, { local: true }))
    if (finishing || done || (options.accountActive && !options.accountActive())) return
    updateFunContext()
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
  const reviewTimeout = Error('review timeout')
  let cancelTimedReview
  // An empty witnessed short turn only changes its existing optional
  // re-listen. Never put draft words or alias substitutions into this read.
  async function readReview(target, pcm, short) {
    const answer = short
      ? await target.run(pcm, 'review', '', '', { shortReview: true }, { prompt: '', correct: text => text })
      : await target.run(pcm, 'review')
    return [answer?.heard, answer?.text, answer?.gapReview, answer?.uncertainText].some(noRecordInReadings)
      ? { omitted: true } : answer
  }
  async function timedReview(pcm, limit = 8000, short = false, stagedJob) {
    let timer
    try {
      if (stagedJob) stagedJob.deadline = performance.now() + limit + 2000
      const reading = readReview(second, pcm, short)
      if (stagedJob) stagedJob.reading = reading
      return await Promise.race([
        reading,
        new Promise((_, reject) => {
          if (offline) cancelTimedReview = () => reject(Error('session closed'))
          timer = setTimeout(() => {
            reject(reviewTimeout)
            if (!offline) second.stop()
          }, limit)
        }),
      ])
    } finally {
      clearTimeout(timer)
      if (offline) cancelTimedReview = undefined
    }
  }
  // A review can take several seconds just as the speaker resumes. On
  // capable Apple silicon Macs keep that work off the MPS caption queue.
  // Never initialise a second model for files, short turns or cloud ASR.
  const liveReview = offline && twoPass
  const separateReview = liveReview &&
    (options.reviewWorker || (!options.worker && backgroundReviewSupported() && createWorker))
  const shared = liveReview && !separateReview
  let usePrimary = !separateReview
  let reviewed = false, replaced = false, backgroundId = 0
  let finalizedThrough = 0, releaseFinal, releaseStop, deferredWarning
  const waitingReviews = new Set()
  const stopped = liveReview && new Promise(resolve => { releaseStop = resolve })
  // Single-worker devices still need long reviews. Prefer an actual
  // five-second rest, or the original one-second gap after a long break.
  // If speech resumes, give the first partial a chance before taking the
  // worker. Bound the wait by audio frames even if no draft is emitted.
  let waitForOpening, lastCut = 0, previousBreak = 0
  function checkOpening() {
    if (!waitForOpening) return
    const pauseFrames = previousBreak >= 50 ? 10 : 50
    const ready = input.speaking ? extra.turn.provisional : clock - lastCut >= pauseFrames
    if (!done && !finishing && !ready && clock < waitForOpening.until) return
    waitForOpening.resolve()
    waitForOpening = undefined
  }
  function releaseReviewWaiters() {
    checkOpening()
    clearTimeout(deferredWarning)
    releaseStop?.()
  }
  function parkReviews() {
    if (usePrimary) return
    usePrimary = true
    if (!done && !finishing) deferredWarning = setTimeout(() => {
      if (!done && !finishing)
        send({ warning: '后台复听暂不可用，已保留的片段将在停收后复听。逐句听写继续。' })
    }, 1000)
  }
  async function canReplace(closed) {
    let timer
    const cancelled = stopped.then(() => false)
    const limit = ms => new Promise(resolve => { timer = setTimeout(() => resolve(false), ms) })
    const current = () => !done && !finishing && (!options.accountActive || options.accountActive())
    const completed = task => task.then(() => true, () => false)
    try {
      // A confirmed child exit and a free caption decoder are independent.
      // Never relax the exit check just because a foreground final is slow.
      if (!await Promise.race([completed(closed), cancelled, limit(1000)])) return false
      clearTimeout(timer)
      // Give queued speech priority without taking the primary worker. A
      // new final may have joined while we were waiting. Share one deadline
      // across those turns, so an overloaded session still parks reviews.
      const deadline = limit(8000)
      while (current()) {
        const primary = queue
        if (!await Promise.race([completed(primary), cancelled, deadline])) return false
        if (primary === queue) return !pending && current()
      }
      return false
    } finally {
      clearTimeout(timer)
    }
  }
  function retireBackground() {
    invalidateGaps()
    const old = second
    second = undefined
    backgroundId++
    old?.stop()
    return old?.closed
  }
  const audit = channel('zhiyu.speech.audit')
  const auditSpan = (read, at, to) => audit.hasSubscribers
    ? { read, fromFrame: Math.round(at * 10), toFrame: Math.round(to * 10) } : undefined
  const decision = (outcome, at, to) => {
    if (audit.hasSubscribers) audit.publish({
      outcome, fromFrame: Math.round(at * 10), toFrame: Math.round(to * 10), endFrame: clock,
    })
  }
  // Only the ordered live review lane uses this marker. Concurrent primary
  // finals and stop-time drains carry their own boundaries. Never retain PCM.
  let reviewSpan
  function details(mode, source, answer) {
    const span = mode === 'background' || mode === 'review' ? reviewSpan : source
    if (!span) return
    const result = !answer ? undefined : answer.omitted ? 'omitted' :
      answer.private || answer.hidden || answer.withdrawn || answer.withheld ||
      answer.visibility === 'private' ? 'protected' : answer.gapReview ? 'held' :
      answer.uncertainText || answer.captionCheck ? 'uncertain' : answer.text ? 'text' : 'empty'
    return { audit13: { ...span, ...localQuality(answer), result } }
  }
  const measured = async (mode, queued, run, preempt = true, source) => {
    // Real work preempts recovery, but an on-time read can still supply
    // a privacy cue while the primary decoder is finalizing this turn.
    if (preempt && mode !== 'draft-cpu') {
      try { preview?.beforePrimary?.() } catch { stopPreview() }
    }
    if (!decodeTimes.hasSubscribers) return run()
    const start = performance.now()
    const frame = clock
    let outcome = 'ok', answer
    try {
      answer = await run()
      if ((mode === 'draft' || mode === 'draft-cpu') && answer === false) outcome = 'skipped'
      return answer
    } catch (error) {
      outcome = error === reviewTimeout ? 'timeout' : done ? 'closed' : 'failed'
      throw error
    } finally {
      decodeTimes.publish({
        mode, frame, queuedMs: Math.round(start - queued), elapsedMs: Math.round(performance.now() - start),
        endFrame: clock, atMs: Math.round(performance.timeOrigin + start), outcome,
        ...(mode === 'draft-cpu' && previewBusy?.pause?.submitted && { tailPreview: true }),
        ...(audit.hasSubscribers && details(mode, source, answer)),
      })
    }
  }
  // Never retry a failed background read on the live serial decoder.
  // A single-worker device has no independent option. Keep its pause
  // scheduling but let all finals already queued at that point go first.
  async function localReview(pcm, queued, short, optional = false, stagedSpan) {
    if (optional && (!second || finishing)) return
    while (!usePrimary && (second || !finishing) && !done) {
      const stagedJob = stagedSpan && !replaced && typeof second?.closed?.then === 'function'
        ? { generation: backgroundId } : undefined
      try {
        if (!second) {
          const id = ++backgroundId
          second = separateReview(vocabulary.hints, false, () => {}, () => {
            if (backgroundId === id) parkReviews()
          }, true)
          if (usePrimary || done) {
            retireBackground()
            break
          }
          second.setContext?.(context)
        }
        const spanMs = pcm.byteLength / 48
        const budget = reviewed && !finishing
          ? Math.min(60000, Math.max(28000, 3 * spanMs))
          : 28000
        const answer = await measured('background', queued,
          () => timedReview(pcm, optional ? 8000 : budget, short, stagedJob), !optional)
        reviewed = true
        return answer
      } catch (error) {
        if (optional && error !== reviewTimeout) return
        // The measured job already timed out at eight seconds. Keep that
        // outcome even if this same pending read finishes in a spare slot.
        if (stagedJob?.reading && stagedJob.generation === backgroundId &&
            !reviews && !pending && currentGap(stagedSpan)) {
          try { return await finishLateGap(stagedJob, stagedSpan) }
          catch { /* The original timeout still owns the normal exit check. */ }
        }
        if (stagedJob && stagedJob.generation !== backgroundId) return
        const closed = retireBackground()
        // One local-only retry after a timeout. A hard failure, an
        // unconfirmed exit, a second timeout or a stop cannot spawn again.
        if (error === reviewTimeout && !replaced && typeof closed?.then === 'function' && !finishing && !done) {
          replaced = true
          reviewed = false
          if (await canReplace(closed)) {
            if (optional) return
            queued = performance.now()
            continue
          }
        }
        parkReviews()
      }
    }
    if (optional) return
    if (shared && !finishing && !done) {
      await queue
      await new Promise(resolve => {
        waitForOpening = { until: clock + 60, resolve }
        checkOpening()
      })
    } else if (!finishing && !done) await stopped
    if (done || (options.accountActive && !options.accountActive())) return {}
    queued = performance.now()
    const retry = queue.then(() => done ? {} : measured('review', queued, () => readReview(local, pcm, short)))
    queue = retry.catch(() => {})
    return retry
  }
  // Never loan a primary slot, start a model, count a stop job or interrupt
  // a preview for these checks. A later regular group owns the next slot.
  let checkingGap = false, idleFrom
  const safeReading = text => !text || (typeof text === 'string' && !possibleRetraction(text) && !restrictedReading(text) &&
    !correctionCue(text) && !earlyCorrection(text) &&
    text.split(/[\r\n]+/u).every(line => publicRow({ text: line })))
  const clearReading = answer => answer && !answer.private && !answer.omitted && !answer.gapReview &&
    !answer.withdrawn && !answer.withheld && !answer.hidden && answer.visibility !== 'private' &&
    !answer.uncertainText && !answer.captionCheck && answer.speakerReview == null &&
    safeReading(answer.text) && safeReading(answer.heard)
  const currentGap = ({ ticket, at, to }) => !done && !finishing && !reviewClosed && !disabled && !usePrimary && second &&
    ticket.aliasEpoch === previewEpoch && ticket.epoch === gapEpoch && !screen.pending && !containsOmitted({ at, to }) &&
    client.readyState === WebSocket.OPEN && (!options.accountActive || options.accountActive())
  // No new request. This grace period applies only to a warm pre-read,
  // never an ordinary or post-group review. A new final, a regular group
  // or a revoked grant ends it immediately. A timeout still retires only
  // that background worker and uses the original replacement allowance.
  async function finishLateGap({ reading, deadline }, span) {
    let timer, outcome
    const started = performance.now()
    const remaining = Math.min(2000, Math.floor(deadline - started))
    if (remaining <= 0) throw reviewTimeout
    const interrupt = new Promise((_, reject) => {
      const abort = reason => {
        if (outcome) return
        outcome = reason
        reject(reviewTimeout)
      }
      yieldLateGap = () => abort('preempted')
      timer = setTimeout(() => abort('timeout'), remaining)
    })
    try {
      const answer = await Promise.race([reading, interrupt])
      if (outcome) return
      if (performance.now() >= deadline || pending || reviews || !currentGap(span)) {
        outcome = 'discarded'
        return
      }
      outcome = 'completed'
      return answer
    } finally {
      clearTimeout(timer)
      yieldLateGap = undefined
      if (lateGapTimes.hasSubscribers) lateGapTimes.publish({
        endFrame: clock, elapsedMs: Math.round(performance.now() - started), outcome: outcome ?? 'failed',
      })
    }
  }
  function deliverGap(span, text) {
    if (text && currentGap(span)) send({ review: text, at: span.at, to: span.to, gapReview: true })
  }
  async function reviewGaps(windows, stage = false) {
    for (const span of windows) {
      const { pcm, ticket } = span
      if (reviews) break
      if (!currentGap(span) || ticket.attempted || (stage && pending)) continue
      reviewSpan = auditSpan(stage ? 'warm' : 'post', span.at, span.to)
      ticket.attempted = true
      checkingGap = true
      let answer
      try { answer = await localReview(pcm, performance.now(), true, true, stage ? span : undefined) }
      finally { checkingGap = false; idleFrom = clock }
      if (!currentGap(span) || !clearReading(answer) || !answer.text?.trim()) continue
      const text = answer.text.trim()
      if (stage) {
        staged.set(ticket, text)
        decision('cached', span.at, span.to)
      } else deliverGap(span, text)
    }
  }
  // Only a turn already joined to an earlier turn is known not to need
  // the single-turn decoder. Borrow a warm slot after a full idle second,
  // never wait for it or retain another copy of the input. The normal
  // group still decides whether any staged text may reach the presenter.
  function stageGap(turn, at, to, pcm) {
    if (!turn?.recheck || !Number.isFinite(turn.joinedAt) || !reviewed || !second || usePrimary ||
        done || finishing || checkingGap || pending || reviews || !Number.isFinite(idleFrom) ||
        clock - idleFrom < 10 || finalizedThrough < to || containsOmitted({ at: turn.joinedAt, to })) return
    const span = { at, to, pcm, ticket: turn.recheck }
    reviewQueue = reviewQueue.then(() => reviewGaps([span], true)).catch(() => {})
  }
  async function publishReview(item, queued) {
    // A fast re-listen can miss a privacy cue that its slower final hears.
    // Wait only on the review lane. Never publish or retain such a span.
    if (!done && finalizedThrough < item.to) {
      await new Promise(resolve => { releaseFinal = { to: item.to, resolve } })
      releaseFinal = undefined
    }
    if (done || (options.accountActive && !options.accountActive())) return
    if (containsOmitted(item)) {
      send({ warning: reviewOmitted, at: item.at, to: item.to })
      return
    }
    reviewSpan = auditSpan(item.single?.shortReview ? 'single' : 'group', item.at, item.to)
    await item.decode(pcm => localReview(pcm, queued, item.single?.shortReview))
    idleFrom = clock
    if (!item.publishReady((turn, answer) => turn.shortRevision === shortRevision &&
        turn.shortAliases === previewEpoch && clearReading(answer))) {
      if (!done) missed++
    } else if (!finishing && second && !usePrimary) {
      const windows = []
      for (const span of item.shortWindows(clearReading)) {
        if (!span.ticket.attempted) windows.push(span)
        else {
          const text = staged.get(span.ticket)
          staged.delete(span.ticket)
          deliverGap(span, text)
        }
      }
      if (reviews === 1 && windows.length) reviewQueue = reviewQueue.then(() => reviewGaps(windows)).catch(() => {})
    }
  }
  const previewAllowed = () => !done && !finishing && !disabled && client.readyState === WebSocket.OPEN &&
    (!options.accountActive || options.accountActive())
  const previewPressure = () => pending > 0 || reviews > 0 || !!finalQueue ||
    animationPumping || animationQueue.length > 0 || jobs > (previewBusy ? 1 : 0)
  const tailIdle = id => sessionReady && !previewPressure() && !checkingGap && !sealedPreviews.size &&
    !screen.holds(id) && !withheld.has(id) && !reviewClosed
  function independentDraft(fn, pause) {
    const lane = preview, epoch = previewEpoch, token = extra.turn, correct = context.correct
    const lastPublicId = tailTicket?.id
    tailTicket = undefined
    const current = () => lane === preview && epoch === previewEpoch && previewAllowed() && extra.turn === token &&
      (!pause || (pause.end === voicedThrough && tailIdle(pause.id)))
    const job = { turn: token, restrict: restrictPreview(token), pause, current }
    // The CPU lane gets PCM only. Neither a previous guess nor a breath
    // hint is a prompt, a spelling grant, or evidence for the final.
    const read = async (pcm, prior, _hint) => {
      if (pause && !previewReady()) return {}
      if (!current() || localNonSpeech(pcm)) return {}
      // Keep only the strongest restriction, never a second transcript.
      // An adapter may report original words separately from its normalizer.
      const restrictReading = value => {
        if (typeof value !== 'string' || !restrictedReading(value)) return false
        job.restrict(noRecord.test(value))
        return true
      }
      try {
        // A broken stop hook must not leave the final waiting forever.
        const closed = new Promise(resolve => { job.release = () => resolve({}) })
        // This is the actual snapshot, possibly newer than the enqueue frame.
        if (tailPreview && !pause) job.through = clock
        if (pause) pause.submitted = true
        const task = lane.run(pcm, raw => {
          if (!job.release || restrictReading(raw) || !current()) return ''
          if (pause && (!safeReading(raw) || posterPreviewPending(raw, previousPosterContext))) {
            pause.blocked = true
            return ''
          }
          if (explicitRemoval.test(raw.trim())) return ''
          return correct(raw)
        })
        if (pause) {
          // Releasing the final's privacy check does not free a busy decoder.
          // Track the real read until it settles on the lane's own deadline.
          tailRunning = true
          const free = () => { tailRunning = false }
          Promise.resolve(task).then(free, free)
        }
        const answer = await Promise.race([task, closed])
        if (typeof answer?.withheld === 'boolean') job.restrict(answer.withheld)
        restrictReading(answer?.heard)
        // Obsolete output may only narrow this turn's disclosure.
        if (!current() || (pause && (pause.blocked || !clearReading(answer) ||
            posterPreviewPending(answer.text, previousPosterContext))))
          restrictReading(answer?.text)
        else if (token.previewWithheld === undefined && typeof answer?.text === 'string' && answer.text) {
          cpuTurns.add(token)
          if (pause) job.deliveringTail = true
          else if (tailPreview && !token.tailClosed && performance.now() - queued <= 200) {
            job.quick = true
            // Equal text suppresses a send, but the read still covered new PCM.
            if (answer.text.trim() === prior) job.shown = lastPublicId
          }
          return { text: answer.text }
        }
      } catch {
        if (lane === preview) stopPreview()
      } finally {
        job.release = undefined
      }
      return {}
    }
    previewBusy = job
    const queued = performance.now()
    void Promise.resolve().then(() => measured('draft-cpu', queued, () =>
      pause && !current() ? false : fn(read)))
      .catch(() => { if (lane === preview) stopPreview() })
      .finally(() => {
        if (job.shown && token.previewWithheld === undefined && current())
          tailTicket = { fn, turn: token, id: job.shown, through: job.through }
        previewBusy = undefined
        jobs--
        end()
      })
  }
  const extra = directFun ? null : listening({
    run: (pcm, mode, ...args) => {
      if (mode === 'draft' && tailRunning) return {}
      if (audio) return timedReview(pcm)
      if (mode === 'review') return readReview(local || second, pcm)
      if (mode === 'draft' && cpuTurns.has(extra.turn)) return local.run(pcm, mode, '', '')
      return (local || second).run(pcm, mode, ...args)
    },
    send,
    active: () => !done && !disabled,
    preview: (offline && options.preview) || geminiDraft,
    review: allowReview,
    localPreview: offline && options.preview,
    previewReady,
    // On file imports, seal the final before releasing its own group to
    // the shared decoder. Live sessions have their own ordered lane.
    deferReview: offline && (!options.preview || shared),
    holdReviewOnPause: () => !!separateReview && !second && !usePrimary,
    finalPending: () => pending > 0 && !finishing,
    restrictDraft,
    noteLateDraft(turn, text, heard) {
      // Retain only the generation of this observation. A CPU preview,
      // stale grant or superseding correction cannot supply evidence.
      if (!cpuTurns.has(turn) && safeReading(text) && safeReading(heard))
        turn.lateDraftEpoch = gapEpoch
    },
    enqueue: (fn, mode, item) => {
      if (done || disabled) return
      // A slow bonus read must not push a resumed draft onto the primary.
      // Let the listener release its own reservation through the no-op above.
      if (tailRunning && (!mode || mode === 'draft') && fn.length > 0) {
        void fn().catch(() => {})
        return
      }
      const review = liveReview && mode === 'review'
      // Cold starts have one waiter. Reserve one slot for the deferred
      // group on a single decoder. Six sealed spans occupy <8.1 MB.
      const reviewLimit = shared && !finishing ? 5 : (reviewed || usePrimary || replaced ? 6 : 2)
      if (review && reviews >= reviewLimit) {
        if (!missed) send({ warning: '长段复听已积压，部分片段无法复听。逐句听写继续。' })
        missed++
        return
      }
      if (review) {
        yieldLateGap?.()
        reviews++
        waitingReviews.add(item)
      }
      jobs++
      // Older listeners supply a zero-argument closure bound to the primary.
      // Such a closure must stay on the serial queue even if a lane is warm.
      if ((!mode || mode === 'draft') && fn.length > 0 && !previewBusy && previewReady()) {
        independentDraft(fn)
        return
      }
      if (!review) tailTicket = undefined
      const primary = offline && !review
      const queued = performance.now()
      const next = (primary ? queue : reviewQueue)
        .then(() => {
          if (!review) return measured(mode || 'draft', queued, fn)
          waitingReviews.delete(item)
          return publishReview(item, queued)
        })
        .catch(() => {
          if (!offline) return disableReview()
          if (mode === 'review') missed++
          else if (!done && !draftFailed) {
            draftFailed = true
            send({ warning: draftWarning, captureNotice: true })
          }
        })
        .finally(() => {
          if (review) reviews--
          jobs--
          end()
        })
      if (primary) queue = next
      else reviewQueue = next
    },
  })
  function draftFrame(buf, voice, remaining) {
    if (tailPreview && voice) voicedThrough = clock + 1
    extra.frame(buf, voice, remaining, clock / 10)
    // The listener advances only voiced packets to four frames. At the first
    // quiet packet one to three voiced packets may still be unread. Reuse its
    // current-turn snapshot and all its closing, echo and replacement checks.
    if (!tailTicket || voice || clock !== voicedThrough || clock <= tailTicket.through ||
        remaining < 3 || previewBusy || tailTicket.turn !== extra.turn || !previewAllowed() ||
        !tailIdle(tailTicket.id) || !previewReady()) return
    const { fn, turn, id } = tailTicket
    tailTicket = undefined
    turn.tailClosed = true
    jobs++
    independentDraft(fn, { id, end: voicedThrough })
  }
  const input = directFun ? null : segmenter(
    (buf, voice, remaining) => {
      if (upstream) {
        tell({ type: 'input_audio_buffer.append', audio: buf.toString('base64') })
        byteCount += buf.length
      }
      if (offline || (!upstream && !dash) || allowReview) frames.push(buf)
      if (provider !== 'whisper') draftFrame(buf, voice, remaining)
    },
    (at, to, breath) => {
      yieldLateGap?.()
      lastCut = Math.round(to * 10)
      const pcm = Buffer.concat(frames)
      const turn = local && options.preview ? extra.turn : undefined
      const witnessed = turn && !cpuTurns.has(turn)
      const witness = witnessed ? extra.draftWitness() : ''
      const gapEvidence = witnessed ? extra.gapWitness() : undefined
      const aliasEpoch = previewEpoch
      frames = []
      if (!dash && ++pending > 8 && !offline)
        return fail('转写积压，请检查网络后重试', 'asr_backpressure')
      const captured = capture()
      captured.through = to
      if (!offline && allowReview && !dash) captured.reading = extra.turn
      const { snapshot, epoch } = captured
      const localId = extra.commit(pcm, at, to, breath)
      tailTicket = undefined
      // A borrowed breath can contain a packet from the preceding turn.
      if (tailPreview && breath) extra.turn.tailClosed = true
      if (turn?.draftPending || turn?.previewWithheld === false) sealedPreviews.add(turn)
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
          !turn?.draftPending && !tail.turn?.draftPending &&
          turn?.previewWithheld === undefined && tail.turn?.previewWithheld === undefined &&
          !turn?.provisional && !tail.turn?.provisional && !withheld.has(localId) && !withheld.has(tail.localId) &&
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
        const task = { pcm, to, snapshot, decoder: snapshot, epoch, localId, witness, gapEvidence, turn }
        unsentAudio.add(task)
        if (offline) {
          tail = task
          if (snapshot.aliases.size) {
            captured.vocabulary = vocabulary
            pendingAliases.add(captured)
          }
        }
        const queued = performance.now()
        queue = queue
          .then(async () => {
            unsentAudio.delete(task)
            if (done) return
            if (tail === task) tail = undefined
            const { pcm, to, witness, gapEvidence } = task
            if (local) {
              const book = captured.allowedAliases || snapshot
              const permitted = task.decoder === snapshot && book === snapshot ? undefined
                : { prompt: task.decoder.prompt, correct: book.correct }
              // A final syllable immediately before stop may be shorter
              // than the local decoder's 400 ms minimum. Pad only its
              // decoding copy, not the source clock, review PCM or ack.
              const audio = (provider === 'whisper' || (options.preview && finishing)) && pcm.length < 19200
                ? Buffer.concat([pcm], 19200)
                : pcm
              const reading = await measured('final', queued, () =>
                local.run(audio, 'final', witness, undefined, gapEvidence, snapshot, permitted),
              true, auditSpan('final', at, to))
              // Only this turn's independent job can delay its privacy decision.
              // The lane owns the deadline. Serial drafts never take this path.
              // A bonus read can narrow disclosure until the primary returns,
              // but must never wait out the independent deadline on this queue.
              if (previewBusy?.pause && previewBusy.turn === turn) previewBusy.release?.()
              if (turn?.draftPending) await turn.draftPending
              sealedPreviews.delete(turn)
              if (done) return
              if (turn?.previewWithheld !== undefined) {
                mixedVeto.add(localId)
                withheld.set(localId, withheld.get(localId) || turn.previewWithheld)
              }
              if (options.accountActive && !options.accountActive()) return client.close()
              const { text, speaker, speakerReview, uncertainText, heard, gapReview, gapRestored } = reading
              if (uncertainText || gapReview || speakerReview || reading.private) captured.conflict = true
              captured.beforeAlias = aliasSource(reading)
              const lostRestriction = (withheld.has(localId) || restrictedReading(heard)) &&
                text && !restrictedReading(text)
              const omit = withheld.get(localId) || [heard, text, gapReview, uncertainText].some(noRecordInReadings)
              if (lostRestriction && !omit && withholdNextScreen(heard)) captured.screenOrder = true
              if (omit) {
                captured.omitted = true
                hiddenIntervals.push([at, to])
                captured.removal = [text, heard].some(value => privateWithdrawal({ text: value, private: true, speakerReview }))
              }
              // A disputed reference to the previous or next turn cannot
              // authorize either edit. Signal a temporary pause separately:
              // even a no-record reading must not transmit its wording.
              if (!text && typeof gapReview === 'string') {
                const lines = gapReview.split(/[\r\n]+/u).map(line => line.trim()).filter(Boolean)
                if (new Set(lines).size > 1 && lines.some(line =>
                  withholdNextScreen(line) || privacyRemoval.test(line) || privateWithdrawal({text:line}))) {
                  clearAnimation()
                  send({ checkProjection: true })
                }
              }
              if (lostRestriction)
                send({
                  ...(omit ? {} : { review: retainedSpelling(captured) || text, gapReview: true }), at, to,
                  warning: '本段出现过发布限制，未将有分歧的听写送入画布。',
                })
              else if (gapReview && !omit) {
                const visibleConflict = !speakerReview && !withheld.has(localId) && !screen.holds(localId) &&
                  [text, heard, gapReview].filter(Boolean).every(value =>
                    typeof value === 'string' && !restrictedReading(value) &&
                    value.split(/[\r\n]+/u).every(line => publicRow({ text: line })))
                send({
                  review: gapReview, at, to, gapReview: true,
                  ...(visibleConflict && { reviewReason: 'conflict' }),
                  warning: '这一段两次听写有分歧，候选内容已留在「长段复听」，请核对。',
                })
              } else if (!text && !uncertainText && !omit && !withheld.has(localId) &&
                       (turn?.provisional || (gapEvidence && pcm.length >= 6 * 48000))) {
                // Report only that substantial draft evidence existed for this
                // turn. The presenter must not infer silence or recover its words.
                const lateDraft = turn?.lateDraftEpoch === gapEpoch && aliasEpoch === previewEpoch &&
                  pcm.length >= 19200 && pcm.length < 6 * 48000
                const witnessedDraft = (gapEvidence ? safeReading(gapEvidence.text) : lateDraft) &&
                  clearReading(reading) && !screen.holds(localId)
                const hadDraft = witnessedDraft && turn?.provisional && aliasEpoch === previewEpoch
                if (liveReview && turn && pcm.length < 6 * 48000) {
                  turn.shortReview = true
                  turn.shortRevision = shortRevision
                  turn.shortAliases = aliasEpoch
                  // A substantial serial witness can request a separate read,
                  // never supply its text, spelling, role or disclosure.
                  if (separateReview && witnessedDraft)
                    turn.recheck = { aliasEpoch, epoch: gapEpoch }
                }
                send({ emptyFinal: true, at, to, ...(hadDraft && { hadDraft: true }), warning: liveReview
                  ? '这段话未能定稿，请核对原声或长段复听。'
                  : '这段话未能定稿，请核对原声。' })
              }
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
              if (turn?.recheck) {
                decision('eligible', at, to)
                stageGap(turn, at, to, pcm)
              }
            } else {
              if (options.accountActive && !options.accountActive()) return client.close()
              const text = await (options.recognize || recognize)(env, pcm, task.decoder.prompt)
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
      observe: draftFrame,
      discard: () => { tailTicket = undefined; extra.discard() },
    } : offline && options.preview,
    offline && options.preview,
  )
  // Only a trusted server factory can opt in a certified local installation.
  // An injected primary never starts a real model as a side effect.
  if (offline && options.preview === true && previewAllowed()) {
    try {
      if (options.worker) preview = options.previewWorker
      else if (typeof options.createLocalPreview === 'function' && backgroundReviewSupported())
        preview = options.createLocalPreview()
      if (preview && ['available', 'run', 'stop'].some(key => typeof preview[key] !== 'function'))
        stopPreview()
      preview?.watch?.(previewAllowed, previewPressure)
    } catch { stopPreview() }
  }
  client.on('message', (buf, binary) => {
    if (options.accountActive && !options.accountActive()) return client.close()
    if (done) return
    if (finishing) {
      // No more audio is accepted, but a permission change can still
      // invalidate a correction waiting for the previous final to drain.
      if (!binary && buf.toString().startsWith('context:')) {
        reviewClosed = true
        const parsed = parseContextFrame(buf.toString())
        if (parsed) applyContext(parsed)
      }
      return
    }
    if (binary && buf.length === 4800) {
      audio?.push(buf)
      dash?.frame(buf)
      const talking = shared && input.speaking
      input?.frame(buf)
      if (shared && !talking && input.speaking && lastCut && clock - lastCut >= 10)
        previousBreak = clock - lastCut
      clock++
      checkOpening()
      if ((options.preview || allowReview) && clock % 10 === 0) {
        // Silence can be discarded only after every prior final. Keep pre-roll.
        const ack = offline && options.preview && !pending && !input.speaking ? clock - 3 : undefined
        send({ elapsed: clock / 10, ack })
      }
      if (input && clock % 10 === 0 && !input.speaking) extra.tick(clock / 10)
      try { preview?.observe?.(sessionReady && !input?.speaking && !jobs) } catch { stopPreview() }
    } else if (!binary && !clock && options.preview && sessionReady && buf.toString() === 'screen:next') {
      // Only before the first PCM packet, and only to narrow disclosure.
      screen.resume()
      send({ screenAccepted: true })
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
      stopPreview()
      input?.finish()
      finishing = true
      invalidateGaps()
      if (checkingGap) {
        cancelTimedReview?.()
        retireBackground()
      }
      extra?.finish()
      releaseReviewWaiters()
      // On stop, finish all pending finals first. If the independent
      // decoder has a backlog, lend it the primary worker until caught
      // up. Ignore items already claimed by the ordered review queue.
      // A failure is handled by that same queue when it awaits the read.
      if (reviewed && !usePrimary && reviews >= 3) {
        queue = queue.then(async () => {
          for (const item of waitingReviews) {
            if (done || disabled || usePrimary || (options.accountActive && !options.accountActive())) break
            if (containsOmitted(item)) continue
            const queued = performance.now()
            await item.decode(pcm => measured('drain', queued, () => readReview(local, pcm, item.single?.shortReview),
              true, auditSpan(item.single?.shortReview ? 'single' : 'group', item.at, item.to)))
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
    invalidateGaps()
    stopPreview()
    short?.stop?.()
    clearInterval(waitTimer)
    animationQueue.length = 0
    unsentAudio.clear()
    pendingAliases.clear()
    pendingReadings.length = 0
    clearTimeout(timeout)
    done = true
    releaseReviewWaiters()
    releaseFinal?.resolve()
    cancelTimedReview?.()
    local?.stop()
    if (liveReview) retireBackground()
    else second?.stop()
    dash?.close()
    upstream?.close()
  })
}
