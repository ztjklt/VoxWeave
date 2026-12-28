import React, { useLayoutEffect, useRef, useState } from 'react'
import { CityGrove } from './CityGrove.jsx'
import { sceneLead } from './sceneEvidence.js'
import { railIntroduction, wetlandBackdrop } from './fieldStory.js'
import { publicRecap, publicTown, recapScope, storyCue, townToPlan } from './storyCue.js'
import { wetlandCaughtUp, wetlandCue } from './wetlandCue.js'
import { WetlandLead } from './StoryScene.jsx'

function useWetlandLead(channel, scene, blocked, stories) {
  const [frame, setFrame] = useState(null)
  const published = useRef(null)
  const backdrop = useRef(null)
  const validate = useRef(null)
  const release = useRef(null)
  const card = useRef(null)
  const [finished, setFinished] = useState(null)
  const caughtUp = wetlandCaughtUp(frame, scene?.story)
  const handoff = caughtUp && finished === frame
  useLayoutEffect(() => {
    published.current = scene?.story
  }, [scene])
  useLayoutEffect(() => {
    backdrop.current = wetlandBackdrop(stories)
    validate.current?.(backdrop.current)
  }, [stories])
  useLayoutEffect(() => {
    if (!caughtUp) {
      setFinished(null)
      return
    }
    // A fast local summary can arrive before the last tree falls. Keep
    // the original SVG visible until its finite movements have completed.
    // Never wait for a decorative loop, a stopped animation or a new cue.
    const svg = card.current?.querySelector('.wet-plate')
    const motions = svg?.getAnimations({ subtree: true }).filter((a) =>
      a.playState === 'running' && Number.isFinite(a.effect?.getComputedTiming().endTime) &&
      a.effect?.target?.matches('.wet-crown, .wet-stump, .wet-channel, .wet-brown, .wet-grade, .wet-flag, .wet-flying')
    ) || []
    if (!motions.length) {
      setFinished(frame)
      return
    }
    let active = true
    const finish = () => { if (active) setFinished(frame) }
    const limit = setTimeout(finish, 2600)
    Promise.allSettled(motions.map((a) => a.finished)).then(finish)
    return () => {
      active = false
      clearTimeout(limit)
    }
  }, [caughtUp, frame])
  useLayoutEffect(() => {
    if (!handoff) return
    // Let the new card finish its camera move before revealing it. A
    // privacy clear or a new proposal always supersedes this handover.
    const timer = setTimeout(() => release.current?.(frame), 600)
    return () => clearTimeout(timer)
  }, [handoff, frame])
  useLayoutEffect(() => {
    setFrame(null)
    if (blocked) return
    const state = wetlandCue()
    let pending, expiry, last
    release.current = (shown) => {
      if (last !== shown) return
      clearTimeout(expiry)
      clearTimeout(pending)
      last = state.clear()
      setFrame(null)
    }
    validate.current = (background) => {
      if (last?.origin && !state.revalidate(background)) release.current(last)
    }
    const stop = channel.subscribe((event) => {
      if (!(event.text || event.clear || event.hold)) return
      const next = state.update(event, published.current, Date.now(), backdrop.current)
      if (last === next && !event.hold) return
      const changed =
        !next ||
        !last ||
        next.serial !== last.serial ||
        JSON.stringify(next.accent) !== JSON.stringify(last.accent)
      last = next
      clearTimeout(expiry)
      if (next)
        expiry = setTimeout(
          () => {
            clearTimeout(pending)
            last = state.clear()
            setFrame(null)
          },
          Math.max(0, next.until - Date.now()),
        )
      if (!changed) return
      clearTimeout(pending)
      if (!next || event.final) setFrame(next)
      else pending = setTimeout(() => setFrame(next), 120)
    })
    return () => {
      release.current = null
      validate.current = null
      stop()
      clearTimeout(pending)
      clearTimeout(expiry)
    }
  }, [channel, blocked])
  return { frame: !blocked && frame, caughtUp: handoff, card }
}

// While a point is being written, an illustration can keep up with a
// new subject. It is disposable, local to the currently visible captions,
// and never persists a claim in the public graph.
export function StoryCue({ channel, world, title, scene, incoming, railLead, motion }) {
  const [cue, setCue] = useState(null)
  const context = useRef({})
  const cancel = useRef(null)
  const waitingForMap = useRef(null)
  const shown = scene?.story?.subject
  // Only bridge the exact two dated headings the audience can already
  // see. A withdrawn source, a correction or a third topic clears now.
  const published = world.byId.get(world.activeId)
  const pair = cue?.kind === 'policy' && cue.id !== world.activeId &&
    world.byId.get(cue.id)?.label.startsWith(cue.prior.year + cue.prior.office) &&
    published?.kind === 'note' && published.label.startsWith(cue.next.year + cue.next.office) &&
    /发文加强|规管|管控|监管/u.test(published.label)
  const sameArt = cue && !cue.revisit && cue.kind === shown &&
    (cue.kind !== 'town' || (cue.protection === 'keep' ? scene.story.protection === 'keep' : scene.story.route))
  const coveringMove = pair || townToPlan(world, cue, published)
  const handoff = motion && !scene?.ending && !!cue && (sameArt || coveringMove)
  const done = scene?.ending || (cue && (cue.kind === shown || (cue.id && !world.byId.has(cue.id)) ||
    ((cue.kind === 'policy' || cue.kind === 'recap') && cue.id !== world.activeId) ||
    (cue.kind === 'recap' && !title) || (cue.revisit && !publicTown(world, cue))))
  const wetland = useWetlandLead(channel, scene, !!(scene?.ending || (cue && !done)), world.stories)
  useLayoutEffect(() => {
    context.current = { world, shown, title }
    if (done && !handoff) cancel.current?.()
    if (waitingForMap.current && waitingForMap.current !== world.activeId &&
        !handoff && world.stories?.get(world.activeId)?.subject !== cue?.kind) cancel.current?.(cue)
  }, [world, shown, title, done, handoff, cue])
  useLayoutEffect(() => {
    if (!handoff) return
    const t = setTimeout(() => cancel.current?.(cue), 600)
    return () => clearTimeout(t)
  }, [handoff, cue])
  useLayoutEffect(() => {
    let pending, expiry, current, final, serial, recap, lead, scope, anchor, continued
    const clear = (target) => {
      if (target && current !== target) return
      waitingForMap.current = null
      clearTimeout(pending)
      clearTimeout(expiry)
      if (incoming.current === current?.kind) incoming.current = null
      final = current = null
      setCue(null)
    }
    // A final illustration can arrive one turn ahead of the local map.
    // Bridge that turn only while its original public focus is unchanged.
    // No text or private token is kept. Silence alone cannot extend it.
    const expire = () => {
      if (final && continued && anchor && context.current.world.activeId === anchor &&
          (current?.kind === 'town' || current?.kind === 'grove')) {
        waitingForMap.current = anchor
        expiry = setTimeout(clear, 4200)
        return
      }
      clear()
    }
    clear()
    cancel.current = clear
    const stop = channel.subscribe((e) => {
      if (e.hold && current && serial === e.serial) {
        clearTimeout(expiry)
        expiry = setTimeout(expire, Math.max(0, e.expires - Date.now()) + (final ? 4800 : 0))
        return
      }
      if (e.clear || (e.text && e.expires <= Date.now())) {
        recap = lead = scope = undefined
        railLead.current = null
        return clear()
      }
      if (!e.text) return
      // The route may be named immediately before the town drawing
      // mounts. Retain a single grammatical hint, never the utterance.
      if (railLead.current && e.serial !== railLead.current.serial + 1)
        railLead.current = null
      if (e.final && !e.clipped && Number.isSafeInteger(e.serial) && railIntroduction(e.text))
        railLead.current = { serial: e.serial, until: e.expires + 4000 }
      if (scope?.serial !== e.serial) {
        scope = { serial: e.serial, blocked: lead?.until > Date.now() }
        lead = null
      }
      if (e.final && !e.clipped && sceneLead(e.text) === '据说。') lead = { until: e.expires + 4000 }
      recap = recapScope(recap, e, Date.now())
      const view = context.current
      const proposal = storyCue(e, view.world, !!recap, current) ??
        publicRecap(e, recap, view.title, view.world.activeId)
      // A new, explicit recap may point back to a public title after
      // discussing a hypothetical. It cannot introduce another action.
      const mark = scope.blocked && !['topic', 'recap'].includes(proposal?.kind) ? null : proposal
      if (!mark || context.current.shown === mark.kind) {
        if (
          final && current?.kind !== 'policy' && current?.kind !== 'recap' &&
          e.serial !== serial &&
          !/更正|口误|说错|作废|撤回|撤销|收回|取消|改口|并非|不是|误传|不对|换个话题|下一个话题|回到主题|下面(?:我们)?(?:再|来)?(?:讲|聊|谈)|湿地|河涌|红树/u.test(e.text)
        ) {
          continued = true
          return
        }
        return clear()
      }
      if (e.serial !== serial || mark.kind !== current?.kind || mark.id !== current?.id ||
          mark.protection !== current?.protection || mark.revisit !== current?.revisit ||
          mark.venues !== current?.venues ||
          (mark.kind === 'policy' && (mark.next.year !== current.next.year || mark.next.office !== current.next.office))) {
        clearTimeout(pending)
        waitingForMap.current = null
        serial = e.serial
        current = mark
        final = false
        pending = setTimeout(() => {
          incoming.current = current.kind
          setCue(current)
        }, 135)
      }
      if (e.final) {
        clearTimeout(pending)
        final = true
        continued = false
        anchor = context.current.world.activeId
        incoming.current = current.kind
        setCue(current)
      }
      clearTimeout(expiry)
      expiry = setTimeout(expire, Math.max(0, e.expires - Date.now()) + (e.final ? 4800 : 0))
    })
    return () => {
      stop()
      clearTimeout(pending)
      clearTimeout(expiry)
      incoming.current = cancel.current = waitingForMap.current = railLead.current = null
    }
  }, [channel, incoming, railLead])
  // A different branch can publish the same drawing while the spoken
  // cue is covering it. Skip its entrance so the shoreline never vanishes
  // halfway through the cross-fade.
  const leadingWetland = !!wetland.frame
  useLayoutEffect(() => {
    if (!leadingWetland) return
    incoming.current = 'wetland'
    return () => {
      if (incoming.current === 'wetland') incoming.current = null
    }
  }, [incoming, leadingWetland])
  if (wetland.frame) return <WetlandLead frame={wetland.frame} motion={motion} caughtUp={wetland.caughtUp} card={wetland.card} />
  if (!cue || (done && !handoff)) return null
  const town = cue.kind === 'town'
  const keeping = cue.protection === 'keep'
  const note = cue.revisit ? (cue.venues ? (keeping ? '图书馆与纪念馆暂不拆迁' : '图书馆与纪念馆') : '回看街区规划')
    : keeping ? '暂不拆迁' : town ? '线路拟穿过历史街区' : '树木可能被砍伐'
  const topic = cue.kind === 'recap' ? title : cue.kind === 'topic' && world.byId.get(cue.id)?.label
  return (
    <aside className="story-cue" data-story-transient data-cue={cue.kind}
      data-covering-move={coveringMove && handoff || undefined}
      data-complete={handoff || undefined} key={cue.kind}>
      {cue.kind === 'policy' ? (
        <div className="story-policy">
          <div><small>{cue.prior.year}</small><strong>{cue.prior.office}</strong></div>
          <div><small>{cue.next.year} · 听写预览</small><strong>{cue.next.office}</strong></div>
        </div>
      ) : topic ? (
        <div className="story-cue-topic">
          <small>回到主题</small>
          <strong>{topic}</strong>
        </div>
      ) : (
        <div className="story-cue-grid">
          <section>
            <small>听写预览</small>
            <strong>{cue.revisit || (keeping ? '拟保留建筑' : town ? '线路规划' : '树木保护')}</strong>
            <span>{note}</span>
          </section>
          <figure>
            <div className="story-drawing">
              <CityGrove subject={cue.kind} motion={motion} route={town && !keeping && !cue.revisit}
                revisit={!!cue.revisit} protection={cue.protection} signal={keeping ? 'plan' : town ? undefined : 'risk'} />
            </div>
            <figcaption>示意 · {keeping ? '保留范围' : cue.revisit ? '街区风貌' : town ? '线路规划' : '潜在影响'}</figcaption>
          </figure>
        </div>
      )}
    </aside>
  )
}
