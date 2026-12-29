// A private, opt-in observer in each renderer. There is no storage, network
// destination or global hook. A packet keeps its local ticket in a WeakMap,
// outside the object accepted by the projector. No strings from the meeting,
// microphone samples, provider IDs or absolute dates enter a measurement.
const milliseconds = (n) => Number.isFinite(n) && n >= 0 && n < 86400000 ? n : undefined
const serialOf = (n) => Number.isSafeInteger(n) && n > 0 ? n : undefined
// A receipt counts complete 100 ms input blocks. It is not an estimate of
// the speaker's last syllable. Keep it off the original message and its
// serialized copies. A peer cannot attach it by sending another JSON key.
export const localFrameReceipts = new WeakMap()
const reasons = new Set([
  'revoked', 'priorEdit', 'session', 'permission', 'stop', 'reconnect', 'withheld', 'emptyFinal', 'emptyDraft',
])

export function captionTiming(now = () => performance.now()) {
  const observers = new Set()
  const tickets = new WeakMap()
  let current, meter, input, lastCamera
  function record(kind, details) {
    if (!observers.size) return
    let audioMs
    // A closed audio context (or a broken test clock) may stop providing
    // samples. Preserve the render event without fabricating an audio time.
    if (input?.originMs != null) {
      try {
        audioMs = milliseconds(input.clock() - input.originMs)
      } catch {
        audioMs = undefined
      }
    }
    const row = Object.freeze({ kind, atMs: now(), audioMs, ...details })
    for (const observer of observers) {
      // Losing a diagnostic sink must not affect speech or publication.
      try {
        observer(row)
      } catch {
        observers.delete(observer)
      }
    }
  }
  return {
    observe(listener) {
      if (typeof listener !== 'function') throw TypeError('请提供时钟记录函数')
      observers.add(listener)
      return () => {
        observers.delete(listener)
        if (!observers.size) current = meter = lastCamera = undefined
      }
    },
    // The worklet and AudioContext share a 24 kHz sample clock. Track the
    // first *input* sample separately from context startup and permissions.
    // elapsed samples deliberately exclude holes in the input stream. A
    // nonzero skew is evidence of a gap, not an invitation to hide it.
    attach(clock) {
      if (!observers.size) return
      const source = { clock }
      input = source
      return {
        sample(frame, samples) {
          if (source !== input || !Number.isSafeInteger(frame) || !Number.isSafeInteger(samples) ||
              frame < samples || samples <= 0) return
          source.originMs ??= (frame - samples) / 24
          source.sampleMs = samples / 24
          source.skewMs = (frame - samples) / 24 - source.originMs
        },
        detach() {
          if (source === input) input = undefined
        },
      }
    },
    incoming(event, span) {
      if (!observers.size) return
      if (event.clear) {
        if (current) record('clear', {
          ...current, reason: reasons.has(span?.reason) ? span.reason : 'explicit',
        })
        current = meter = lastCamera = undefined
      } else if (event.level != null && current && !current.final) {
        meter = Object.freeze({ ...current, pulse: (meter?.pulse || 0) + 1 })
        tickets.set(event, meter)
        record('meter', { ...meter, sampleMs: input?.sampleMs, skewMs: input?.skewMs })
      } else if (event.text && serialOf(event.serial)) {
        const serial = serialOf(event.serial)
        const version = current?.serial === serial ? current.version + 1 : 1
        current = Object.freeze({ serial, version, final: event.final === true })
        meter = undefined
        tickets.set(event, current)
        const startMs = milliseconds(span?.startMs)
        const endMs = milliseconds(span?.endMs)
        const ackBoundaryMs = milliseconds(span?.ackBoundaryMs)
        record('packet', {
          ...current,
          clipped: event.clipped === true,
          startMs,
          endMs: startMs == null || endMs >= startMs ? endMs : undefined,
          ...(event.final && endMs == null && ackBoundaryMs > (startMs ?? 0) && ackBoundaryMs % 100 === 0
            ? { ackBoundaryMs }
            : {}),
          speakerAssigned: span?.speakerAssigned === true,
        })
      }
    },
    ticket(event) {
      return observers.size ? tickets.get(event) : undefined
    },
    frame(ticket, phase, visible, phrase) {
      if (!ticket || ticket !== current || !['commit', 'frame', 'afterFrame'].includes(phase)) return
      record(phase, {
        ...ticket,
        visible: visible === true,
        from: milliseconds(phrase?.from),
        until: milliseconds(phrase?.until),
        stable: milliseconds(phrase?.stable),
        lifted: phrase?.lifted === true,
      })
    },
    meterFrame(ticket, visible) {
      if (ticket && ticket === meter) record('meterFrame', { ...ticket, visible: visible === true })
    },
    camera(settled, manual, changed) {
      if (!current || (!changed && settled === lastCamera?.settled && manual === lastCamera?.manual)) return
      lastCamera = { settled: settled === true, manual: manual === true }
      record('camera', { ...current, ...lastCamera, changed: changed === true })
    },
  }
}
