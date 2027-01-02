// A dedicated preview can run beside the final, but can never replace it.
// They never enroll a speaker, and their text never enters the final-sentence channel.
function collapsedPrefix(previous, next) {
  const compact = (s) => s.replace(/[\s\p{P}]/gu, '')
  const prefix = compact(next)
  if (!prefix || prefix.length > 7 || /口误|改口|收回|说错|更正|取消|保密|撤回/u.test(prefix)) return false
  const original = compact(previous)
  return original.length >= Math.max(14, prefix.length * 3) && original.startsWith(prefix)
}

// A single speculative pass can echo the whole previous sentence after
// a conjunction. Wait for the next pass only if the new audio is far too
// short for that literal repetition. A final never goes through this test.
function instantEcho(previous, next, newFrames) {
  if (previous.length < 12 || next.length < 24) return false
  const compact = (s) => s.replace(/[\s\p{P}]/gu, '')
  const line = compact(previous)
  if (!/^[\p{Script=Han}]{12,}$/u.test(line) || line.length <= newFrames + 2) return false
  const full = compact(next)
  if (!full.startsWith(line) || !full.endsWith(line) || full.length < 2 * line.length) return false
  return /^(?:而且|然后|还有|这[跟和]|那[跟和]|以及|这个|就是)?$/u.test(full.slice(line.length, -line.length))
}

export function listening({
  run,
  send,
  enqueue,
  preview,
  review,
  active,
  localPreview = false,
  previewReady = () => false,
  deferReview = localPreview,
  holdReviewOnPause = () => false,
  finalPending = () => false,
  restrictDraft,
  noteLateDraft,
}) {
  // 100 ms frames. A local preview still needs four voiced frames below.
  const firstDraft = localPreview ? 5 : 8
  let draft = [],
    generation = 0,
    aliasGeneration = 0,
    rendering,
    turn = {},
    continuation,
    voiced = 0,
    quiet = 0,
    remaining = Infinity,
    next = firstDraft,
    early = false,
    slowDrafts = 0,
    quick = false,
    lastAt,
    previousFrames = 0,
    longest = '',
    previous = ''
  let group = [],
    shortTurns = [],
    bytes = 0,
    solo,
    duration = 0,
    firstAt = 0,
    lastEnd = 0,
    pendingReview
  function releaseReview() {
    if (!pendingReview) return
    enqueue(pendingReview.publish, 'review', pendingReview)
    pendingReview = null
  }
  function sealReview(hold = false) {
    if (!group.length) return
    // Live local finals share the same worker. Give them a chance to run
    // while speech continues. Retain at most one complete group in memory.
    releaseReview()
    const pcm = Buffer.concat(group),
      single = solo,
      candidates = shortTurns,
      at = firstAt,
      to = lastEnd
    group = []
    shortTurns = []
    bytes = 0
    solo = undefined
    duration = 0
    // At stop the now-idle primary decoder may take a waiting group.
    // Share exactly one read. Only the ordered review queue may publish.
    let result, answer, issued, delivered = false
    const decode = (read = run) => result ??= Promise.resolve()
      .then(() => {
        issued = aliasGeneration
        return read(pcm, 'review')
      })
      .then((value) => {
        answer = value
        // Only a one-turn group identifies the corresponding final. Carry
        // the restriction, never the review text, across the two queues.
        if (single && value?.omitted) single.omitted = true
      })
    function publishReady(offerShort = () => true) {
      if (!answer || delivered || !active() || issued !== aliasGeneration) return false
      delivered = true
      const text = answer.text?.trim()
      if (answer.omitted) send({ omittedReview: true, at, to })
      else if (text) send({ review: text, at, to, ...(single?.shortReview && offerShort(single, answer) && { gapReview: true }) })
      return true
    }
    pendingReview = {
      at, to, single,
      decode,
      publishReady,
      // A mixed group cannot be attributed to any one speaker. Expose
      // only a witnessed turn's own bytes after the long read is safe.
      // The wall clock is not a PCM offset: gaps can omit silence.
      shortWindows(allowed) {
        if (single || !delivered || issued !== aliasGeneration) return []
        const eligible = candidates.filter(({ turn }) => turn.shortReview && turn.recheck)
        if (!eligible.length || !allowed(answer)) return []
        return eligible.map(({ turn, at, to, offset, length }) => ({
          at, to, ticket: turn.recheck, pcm: pcm.subarray(offset, offset + length),
        }))
      },
      async publish() {
        if (!active()) return
        await decode()
        publishReady()
      },
    }
    if (!hold && !(typeof deferReview === 'function' ? deferReview() : deferReview)) releaseReview()
  }
  // Reserve the worker near a final. If drafts are slow and this turn
  // already has text, wait for speech to resume after the first quiet frame.
  const closing = (separate = false) => {
    const quietFrames = previous && slowDrafts >= 2 ? 1 : 2
    return quiet >= quietFrames || remaining < (separate && quick ? 3 : 8)
  }
  return {
    // A mutable marker, never a transcript. An in-flight preview can finish
    // after commit but before its own final on the serial decoder.
    get turn() { return turn },
    // A vocabulary change invalidates spelling evidence, not speech.
    // Preserve this turn's PCM, its ID, privacy decisions and final queue.
    resetAliases() {
      aliasGeneration++
      quick = false
      turn.provisional = false
      previous = longest = ''
      previousFrames = 0
      if (continuation) continuation.hint = ''
    },
    // Evidence for a bounded independent re-decode only. Never promote a
    // draft, and never reuse it as a prompt to confirm its own content.
    draftWitness() {
      return localPreview && previous.length >= 14 ? previous.slice(0, 96) : ''
    },
    gapWitness() {
      if (!localPreview) return
      // Old or truncated evidence can request a private re-listen only.
      const collapsed = previous.length < longest.length * .65
      const evidence = collapsed ? longest : previous
      if (evidence.length >= 14)
        return { text: evidence.slice(0, 192), reviewOnly: collapsed || evidence.length > 192 }
    },
    frame(buf, voice = true, untilCut = Infinity, now) {
      lastAt = now
      if (!preview) return
      draft.push(buf)
      remaining = untilCut
      if (voice) voiced++
      quiet = voice ? 0 : quiet + 1
      if (continuation && !voiced && quiet === 3) {
        // The gap has already supplied a fresh pre-roll.
        draft = draft.slice(-quiet)
        continuation = undefined
      }
      // Sample the last unprompted draft at the next lull. Never use the
      // resulting guesses to refresh their own hint, even on a slow worker.
      if (continuation && voiced && !voice && !continuation.until) continuation.until = draft.length + 20
      // Only a responsive, separate decoder can use the extra interval
      // before a forced cut. Recheck the actual lane when the queue runs.
      const ready = localPreview && previewReady()
      const advance = voice && (early || (ready && quick))
      if (draft.length < next - (advance ? 1 : 0) || voiced < 4 || closing(ready)) return
      // A final can be waiting for an older draft. Reserve the new turn's
      // first opportunity behind that final, even if no more audio arrives.
      // The serial queue still starts at most one decode at a time.
      if (rendering && (!localPreview || rendering === turn)) return
      const id = generation, aliases = aliasGeneration, token = turn
      rendering = token
      enqueue(async separateDraft => {
        const independent = localPreview && typeof separateDraft === 'function'
        let settled
        try {
          if (id !== generation || aliases !== aliasGeneration || !active() || closing(independent)) return false
          // A long review can occupy the decoder for several seconds.
          // Read the newest audio when it is free. If decoding itself is
          // slow, the very next frame can trigger another attempt.
          next = draft.length + 5
          early = false
          let from = 0,
            hint = ''
          if (continuation?.until) {
            if (draft.length <= continuation.until) hint = continuation.hint ??= previous
            // Once speech supplies context, keep just 100 ms of the breath.
            else from = continuation.frames - 1
          }
          const prior = previous
          const at = lastAt
          const frames = draft.length
          const added = frames - previousFrames
          const pcm = Buffer.concat(draft.slice(from))
          // Measure only the worker call. A long wait behind a final tells
          // us nothing about the cost of the next draft.
          const started = localPreview ? performance.now() : 0
          // Commit can overlap an independent read. Retain just a completion
          // signal on this turn, so a late privacy cue takes effect before
          // publication. The dedicated lane has its own bounded deadline.
          if (independent) token.draftPending = new Promise(resolve => { settled = resolve })
          const { text, heard } = independent
            ? await separateDraft(pcm, prior, hint)
            : await run(pcm, 'draft', prior, hint)
          // The raw reading may be the only one carrying a no-record cue.
          // Check it even if the corrected words repeat the previous draft.
          if (heard && active()) restrictDraft?.('local-' + id, heard)
          if (aliases !== aliasGeneration || (independent && id !== generation)) {
            // A withdrawn spelling cannot be shown or reused. An explicit
            // privacy cue in the same audio must still constrain its final.
            if (text && active()) restrictDraft?.('local-' + id, text)
            return
          }
          if (localPreview) {
            const elapsed = performance.now() - started
            quick = independent && elapsed <= 200
            slowDrafts = elapsed > 800 ? Math.min(2, slowDrafts + 1) : 0
            // While the first words settle, a fast decoder has a frame
            // of headroom even at a 400 ms cadence. Only advance voiced
            // audio. Keep the initial sample and longer turns unchanged.
            if (id === generation && frames <= 10 && elapsed <= 300) early = true
          }
          const partial = text?.trim()
          if (!active() || !partial || partial === prior || token.previewWithheld !== undefined) return
          // A stop or a further turn can make a late preview invisible.
          // Its privacy restriction still belongs to the pending final.
          if (id !== generation) restrictDraft?.('local-' + id, partial)
          if (localPreview && (collapsedPrefix(prior, partial) || instantEcho(prior, partial, added))) return
          // The local queue is serial. An already running decode can finish
          // just after the cut, while its own final is still waiting behind it.
          // Never start a stale decode or seed the next turn with its text.
          if (id === generation) {
            previous = partial
            if (localPreview && !hint && !from && partial.length >= longest.length)
              longest = partial.slice(0, 192)
            previousFrames = frames
          } else {
            if (!localPreview || id + 1 !== generation || !finalPending()) return
            // The serial worker finished after the cut but before its own
            // final. Only an unprompted, complete preview can request a
            // private check. Never write its text into the sealed decoder.
            if (!hint && !from && partial.length >= 14 && partial.length <= 192)
              noteLateDraft?.(token, partial, heard)
          }
          token.provisional = true
          send({ partial, replace: true, id: 'local-' + id, ...(Number.isFinite(at) ? { at } : {}) })
        } finally {
          if (settled) {
            delete token.draftPending
            settled()
          }
          if (rendering === token) rendering = undefined
        }
      })
    },
    discard() {
      // A rejected noise burst never enters the review queue or seeds a draft.
      generation++
      turn = {}
      quick = false
      draft = []
      voiced = quiet = previousFrames = 0
      next = firstDraft
      early = false
      previous = longest = ''
      continuation = undefined
    },
    commit(pcm, at, to, breath = 0) {
      const id = 'local-' + generation++
      const sealed = turn
      turn = {}
      quick = false
      // A confirmed breath is context only. Never duplicate speech, change
      // the speaker sample or add the overlap to a final or long review.
      continuation = localPreview && breath > 0 ? { frames: breath } : undefined
      draft = continuation ? draft.slice(-breath) : []
      voiced = quiet = 0
      next = firstDraft
      early = false
      previous = ''
      longest = ''
      previousFrames = 0
      if (review) {
        const secs = pcm.byteLength / 48000
        // Cut only at segment boundaries. Whisper takes up to 30s per window.
        const afterPause = at - lastEnd > 5
        if (group.length && (duration + secs > 28 || afterPause)) sealReview(afterPause && holdReviewOnPause())
        if (!group.length) firstAt = at
        solo = group.length ? undefined : sealed
        if (localPreview && secs >= .4 && secs < 6) {
          if (group.length) sealed.joinedAt = firstAt
          shortTurns.push({ turn: sealed, at, to, offset: bytes, length: pcm.byteLength })
        }
        bytes += pcm.byteLength
        lastEnd = to
        duration += secs
        group.push(pcm)
        if (duration >= 18) sealReview()
      }
      return preview ? id : undefined
    },
    tick(at) {
      // Keep the original interval across silence. A cold worker can wait
      // for another group; finish() drains a lone group on the live worker.
      const hold = holdReviewOnPause()
      if (group.length && at - lastEnd >= 5) sealReview(hold)
      if (!hold && at - lastEnd >= 1) releaseReview()
    },
    finish() {
      sealReview()
      releaseReview()
    },
  }
}
