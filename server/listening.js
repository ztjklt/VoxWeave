// A separate review queue is optional. Drafts always share the live decoder.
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
  deferReview = localPreview,
  holdReviewOnPause = () => false,
  finalPending = () => false,
  restrictDraft,
}) {
  // 100 ms frames. A local preview still needs four voiced frames below.
  const firstDraft = localPreview ? 5 : 8
  let draft = [],
    generation = 0,
    aliasGeneration = 0,
    rendering = false,
    continuation,
    voiced = 0,
    quiet = 0,
    remaining = Infinity,
    next = firstDraft,
    early = false,
    slowDrafts = 0,
    lastAt,
    previousFrames = 0,
    longest = '',
    previous = ''
  let group = [],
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
      at = firstAt,
      to = lastEnd
    group = []
    duration = 0
    // At stop the now-idle primary decoder may take a waiting group.
    // Share exactly one read. Only the ordered review queue may publish.
    let result, answer, delivered = false
    const decode = (read = run) => result ??= Promise.resolve()
      .then(() => read(pcm, 'review'))
      .then((value) => { answer = value })
    function publishReady() {
      if (!answer || delivered || !active()) return false
      delivered = true
      const text = answer.text?.trim()
      if (text) send({ review: text, at, to })
      return true
    }
    pendingReview = {
      decode,
      publishReady,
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
  const closing = () => {
    const quietFrames = previous && slowDrafts >= 2 ? 1 : 2
    return quiet >= quietFrames || remaining < 8
  }
  return {
    // A vocabulary change invalidates spelling evidence, not speech.
    // Preserve this turn's PCM, its ID, privacy decisions and final queue.
    resetAliases() {
      aliasGeneration++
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
      // Wait for real speech, not just the pre-roll. Stop speculating in
      // the silence before a final, which uses this same serial worker.
      if (draft.length < next - (early && voice ? 1 : 0) || voiced < 4 || closing() || rendering) return
      rendering = true
      const id = generation, aliases = aliasGeneration
      enqueue(async () => {
        try {
          if (id !== generation || aliases !== aliasGeneration || !active() || closing()) return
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
          const { text } = await run(pcm, 'draft', prior, hint)
          if (aliases !== aliasGeneration) {
            // A withdrawn spelling cannot be shown or reused. An explicit
            // privacy cue in the same audio must still constrain its final.
            if (text && active()) restrictDraft?.('local-' + id, text)
            return
          }
          if (localPreview) {
            const elapsed = performance.now() - started
            slowDrafts = elapsed > 800 ? Math.min(2, slowDrafts + 1) : 0
            // While the first words settle, a fast decoder has a frame
            // of headroom even at a 400 ms cadence. Only advance voiced
            // audio. Keep the initial sample and longer turns unchanged.
            if (id === generation && frames <= 10 && elapsed <= 300) early = true
          }
          const partial = text?.trim()
          if (!active() || !partial || partial === prior) return
          if (localPreview && (collapsedPrefix(prior, partial) || instantEcho(prior, partial, added))) return
          // The local queue is serial. An already running decode can finish
          // just after the cut, while its own final is still waiting behind it.
          // Never start a stale decode or seed the next turn with its text.
          if (id === generation) {
            previous = partial
            if (localPreview && !hint && !from && partial.length >= longest.length)
              longest = partial.slice(0, 192)
            previousFrames = frames
          } else if (!localPreview || id + 1 !== generation || !finalPending()) return
          send({ partial, replace: true, id: 'local-' + id, ...(Number.isFinite(at) ? { at } : {}) })
        } finally {
          rendering = false
        }
      })
    },
    discard() {
      // A rejected noise burst never enters the review queue or seeds a draft.
      generation++
      draft = []
      voiced = quiet = previousFrames = 0
      next = firstDraft
      early = false
      previous = longest = ''
      continuation = undefined
    },
    commit(pcm, at, to, breath = 0) {
      const id = 'local-' + generation++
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
