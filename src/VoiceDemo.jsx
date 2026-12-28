import React, { useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Pause, Play, RotateCcw } from 'lucide-react'
import { drafts, microphoneLevel } from './listen.js'
import { voiceRehearsal } from './voiceRehearsal.js'
import './voiceRehearsal.css'

export { bookFair } from './voiceRehearsal.js'
export { wetlandStory } from './wetlandStory.js'

export function VoiceDemo({
  channel,
  live,
  advance,
  camera,
  stage,
  paused,
  onBlocked,
  controller,
  onPlaying,
  onSeek,
  onDraft,
  reading,
}) {
  const {
    label,
    description,
    audio: src,
    lines,
    timeline,
    build,
    overview,
    duration,
    original,
    after,
  } = voiceRehearsal(live.voiceDemo)
  const [playing, play] = useState(false)
  const [chapter, show] = useState(0)
  const [error, warn] = useState(false)
  const [ended, finish] = useState(false)
  const audio = useRef(null),
    progress = useRef(null),
    engine = useRef(null)
  const latest = useRef()
  const draft = useRef('')
  const chapters = useRef(null)
  latest.current = { live, advance, reading, paused, onSeek }
  const done = ended || chapter === lines.length
  useEffect(() => {
    if (!stage) chapters.current?.children[chapter]?.scrollIntoView({ inline: 'nearest', block: 'nearest' })
  }, [chapter, stage])
  function toggle() {
    if (!audio.current.paused) return audio.current.pause()
    if (paused) return onBlocked()
    if (done) engine.current.seek(0)
    engine.current.run()
  }
  function jump(i) {
    if (paused) return onBlocked()
    engine.current.seek(i)
    if (i === lines.length) audio.current.pause()
    else engine.current.run()
  }
  useImperativeHandle(controller, () => ({
    toggle,
    attachProjection: () => engine.current?.attachProjection(),
    step: (delta) => jump((chapter + delta + lines.length + 1) % (lines.length + 1)),
  }))
  useEffect(() => {
    if (reading) onDraft(draft.current)
  }, [reading, onDraft])
  useEffect(() => {
    onPlaying(playing)
  }, [playing, onPlaying])
  useEffect(() => {
    const player = audio.current
    const reset = () => drafts(channel, () => latest.current.live)
    let merge = reset(),
      index = 0,
      timer,
      settle,
      publishDue = false,
      atOverview = false,
      hypothesis,
      newProjection = false,
      holdLine,
      context,
      analyser,
      pcm,
      fitted = false
    function tick() {
      if (latest.current.paused) return
      const time = player.currentTime * 1000
      while (index < timeline.length && timeline[index].at <= time) {
        const cue = timeline[index++]
        if (cue.item) {
          // The signed excerpts contain complete, public hypotheses. Treat
          // the next packet as the new projector's start, without replaying
          // an older packet or changing the live microphone privacy rule.
          if (newProjection && (cue.item.replace || cue.item.final)) {
            merge = reset()
            newProjection = false
          }
          hypothesis = cue.item.partial ? cue.item : undefined
          draft.current = merge(cue.item) || cue.item.final || ''
        }
        if (cue.step != null) {
          if (!original || cue.item?.final) draft.current = ''
          latest.current.advance(build(cue.step))
        }
        if (latest.current.reading) onDraft(draft.current)
      }
      if (analyser) {
        analyser.getFloatTimeDomainData(pcm)
        channel.level(microphoneLevel(pcm))
      }
      if (!original && time >= overview && !fitted) {
        fitted = true
        if (!camera.current?.current.mode && !camera.current?.current.selecting) camera.current?.fit()
      }
      show(
        !original && time >= overview
          ? lines.length
          : Math.max(
              0,
              lines.findLastIndex(([start]) => time >= start),
            ),
      )
      progress.current.value = time
    }
    const stop = () => {
      clearInterval(timer)
      clearInterval(holdLine)
      play(false)
      channel.level(0)
      if (original && !player.ended && !atOverview && player.currentTime && channel.hold()) {
        holdLine = setInterval(() => {
          if (!channel.hold()) clearInterval(holdLine)
        }, 1600)
      }
    }
    const start = () => {
      finish(false)
      clearInterval(holdLine)
      clearTimeout(settle)
      publishDue = false
      play(true)
      clearInterval(timer)
      timer = setInterval(tick, 40)
      tick()
    }
    function seek(i) {
      clearInterval(holdLine)
      clearTimeout(settle)
      publishDue = false
      atOverview = i === lines.length
      finish(false)
      const at = lines[i]?.[0] ?? overview
      const cue = original && !atOverview ? timeline.findLast((c) => c.item && c.at < at) : null
      const target = cue?.item?.partial && at - cue.at < 4200 ? cue.item : undefined
      // A forward cut inside one expanding utterance must not clear its
      // earlier actions. Otherwise the filled channel briefly opens up
      // while the debounce for the tree-felling clause is running.
      const continuous =
        target?.replace &&
        hypothesis &&
        hypothesis.id === target.id &&
        at >= player.currentTime * 1000 &&
        target.partial.startsWith(hypothesis.partial)
      if (!continuous) {
        channel.clear()
        newProjection = false
        draft.current = ''
        onDraft('')
        merge = reset()
      }
      hypothesis = target
      fitted = false
      player.currentTime = at / 1000
      index = timeline.findIndex((c) => c.at >= at)
      if (index < 0) index = timeline.length
      if (original) {
        latest.current.onSeek?.()
        // Jump straight to the hypothesis already on screen at the target.
        // Do not run through earlier utterances or replay their actions.
        if (target) {
          draft.current = merge(target) || ''
          if (latest.current.reading) onDraft(draft.current)
        }
      }
      latest.current.advance(build(original ? (atOverview ? (after ?? at) : at) : i))
      if (i === lines.length) camera.current?.fit()
      else camera.current?.follow()
      show(i)
      progress.current.value = at
    }
    function publish() {
      if (!publishDue || latest.current.paused || !player.ended || atOverview) return
      publishDue = false
      latest.current.advance(build(after))
    }
    const complete = () => {
      if (!original || atOverview) return
      clearInterval(holdLine)
      tick()
      if (draft.current) {
        channel.clear()
        hypothesis = undefined
        draft.current = ''
        onDraft('')
      }
      finish(true)
      if (after)
        settle = setTimeout(
          () => {
            publishDue = true
            publish()
          },
          Math.max(0, after - player.currentTime * 1000),
        )
    }
    engine.current = {
      seek,
      publish,
      attachProjection() {
        if (original && hypothesis) newProjection = true
      },
      run() {
        if (!context && window.AudioContext) {
          context = new AudioContext()
          analyser = context.createAnalyser()
          analyser.fftSize = 2048
          pcm = new Float32Array(analyser.fftSize)
          context.createMediaElementSource(player).connect(analyser).connect(context.destination)
        }
        context?.resume()
        warn(false)
        player.play().catch((e) => {
          if (e.name !== 'AbortError') warn(true)
        })
      },
    }
    player.addEventListener('playing', start)
    player.addEventListener('pause', stop)
    player.addEventListener('ended', complete)
    return () => {
      player.removeEventListener('playing', start)
      player.removeEventListener('pause', stop)
      player.removeEventListener('ended', complete)
      clearInterval(holdLine)
      clearTimeout(settle)
      clearInterval(timer)
      player.pause()
      context?.close()
      channel.clear()
      onDraft('')
      onPlaying(false)
    }
  }, [channel, camera, onDraft, onPlaying, lines, timeline, build, overview, original, after])
  useEffect(() => {
    if (paused) audio.current.pause()
    else engine.current?.publish()
  }, [paused])
  return (
    <div
      className="voice-demo"
      hidden={stage}
      role="group"
      aria-label={label}
      data-voice-story={live.voiceDemo === true ? 'book' : live.voiceDemo}
    >
      <audio src={src} ref={audio} preload="auto" />
      <button type="button" className="voice-run" onClick={toggle}>
        {playing ? <Pause size={15} /> : done ? <RotateCcw size={15} /> : <Play size={15} />}
        {playing
          ? '暂停'
          : original
            ? done
              ? '重新回放'
              : audio.current?.currentTime
                ? '继续回放'
                : '播放原声'
            : done
              ? '重新试讲'
              : audio.current?.currentTime
                ? '继续试讲'
                : '播放试讲'}
      </button>
      <span role="status" data-error={error || undefined}>
        {error ? (
          '声音加载失败，请重试'
        ) : (
          <>
            {live.voiceDemo === 'wetland' && <strong>虚构故事</strong>}
            <span>{description}</span>
          </>
        )}
      </span>
      <div ref={chapters} role="group" aria-label="试讲章节">
        {[...lines.map((l) => l[2]), '全图'].map((name, i) => (
          <button
            type="button"
            key={name}
            aria-current={chapter === i ? 'step' : undefined}
            onClick={() => jump(i)}
          >
            {name}
          </button>
        ))}
      </div>
      <progress ref={progress} max={duration} value={0} aria-label="试讲进度" />
    </div>
  )
}
