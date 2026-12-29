// AudioWorklet running at 24 kHz. Recognition receives whole 100 ms frames.
class MicFrames extends AudioWorkletProcessor {
  constructor(options) {
    super()
    this.frame = new Int16Array(2400)
    this.used = 0
    this.meter = options?.processorOptions?.meter
    this.clock = options?.processorOptions?.clock
    this.samples = 0
    this.power = 0
    this.port.onmessage = () => {
      if (this.used) this.port.postMessage(this.frame.buffer)
      this.port.postMessage('stop')
    }
  }
  process(inputs) {
    const input = inputs[0]?.[0]
    if (!input) return true
    for (let i = 0; i < input.length; i++) {
      const sample = Math.round(Math.min(1, Math.max(-1, input[i])) * 32767)
      this.frame[this.used++] = sample
      // Send only the RMS to the local animation every 50 ms. This avoids
      // copying half-frames or scanning PCM again on the main thread.
      if (this.meter) {
        this.power += sample * sample
        if (this.used === 1200 || this.used === 2400) {
          const rms = Math.sqrt(this.power / 1200)
          this.samples += 1200
          // Only the local meter receives counters. No extra postMessage,
          // copies or changes to recognition input.
          this.port.postMessage(this.clock
            ? { rms, frame: currentFrame + i + 1, samples: this.samples }
            : rms)
          this.power = 0
        }
      }
      if (this.used === 2400) {
        this.port.postMessage(this.frame.buffer, [this.frame.buffer])
        this.frame = new Int16Array(2400)
        this.used = 0
      }
    }
    return true
  }
}
registerProcessor('mic-frames', MicFrames)
