// These are presenter states only. No audio, recognition text, service
// setting or deadlines are changed or retained here.
const waiting = new Map([
  ['连接中', ['连接中', '请稍候，确认输入后再开始讲话。', '取消连接']],
  ['确认输入', ['确认麦克风输入', '无需试说，确认后会提示你开始。', '停止']],
  ['检查输入', ['暂未收到输入', '请检查输入设备和静音设置，或停止后重新连接。', '停止']],
  ['等待确认', ['转写服务尚未确认', '请稍候，或停止后重新连接。', '停止']],
  ['重新连接', ['正在重新连接', '请暂停讲话，等恢复收音后再继续。', '停止']],
])
export function inputAction(state) {
  if (!state) return '开始收音'
  if (state === '收尾中') return state
  if (typeof state !== 'string') return '停止'
  if (state === '读取中' || state.startsWith('导入')) return '停止导入'
  if (state.startsWith('试跑中')) return '停止试跑'
  if (state.startsWith('正在收音')) return '停止收音'
  return waiting.get(state)?.[2] || '停止'
}

export function inputNotice(state) {
  const copy = waiting.get(state)
  if (copy) return {
    title: copy[0], detail: copy[1], action: copy[2],
    short: state === '确认输入' ? '确认中' : state,
  }
}

// All live transports report elapsed time in the input sample clock even
// during silence. Local reconnects offset the clock to the original stream.
// A delayed replay receipt cannot prove a fresh microphone frame arrived.
export function inputStartup(notify, schedule = setTimeout, clear = clearTimeout, now = () => performance.now()) {
  const timeout = 5000
  let sent = 0, awaiting = 0, connected = false, ended = typeof notify !== 'function'
  let state, timer, generation = 0, lastPacket
  const show = value => {
    if (state === value || ended) return
    state = value
    notify?.(value)
  }
  function reset() {
    generation++
    clear(timer)
    timer = undefined
    awaiting = 0
  }
  function blocked() {
    if (ended || !connected || state === '检查输入') return
    reset()
    show('检查输入')
  }
  // Do not reschedule on every audio frame. A stalled source can stay
  // nominally live, including on some virtual devices and after wake.
  function watch(delay = timeout) {
    const token = generation
    timer = schedule(() => {
      if (token !== generation || ended || !connected) return
      const remaining = lastPacket == null ? 0 : timeout - (now() - lastPacket)
      if (remaining <= 0) return blocked()
      if (state !== '正在收音') show('等待确认')
      if (token === generation && !ended && connected) watch(remaining)
    }, delay)
  }
  function check() {
    reset()
    lastPacket = undefined
    watch()
    show('确认输入')
  }
  return {
    connected() {
      if (ended || connected) return
      connected = true
      check()
    },
    reconnecting() {
      if (ended) return
      connected = false
      reset()
      show('重新连接')
    },
    blocked,
    packet(bytes, valid) {
      if (ended || bytes !== 4800) return
      sent++
      if (!connected || !valid) return
      const time = now()
      if (state === '检查输入' || (lastPacket != null && time - lastPacket >= timeout)) check()
      lastPacket = time
      if (state !== '正在收音' && !awaiting) awaiting = sent
    },
    progress(seconds) {
      if (ended || !connected || !awaiting || !Number.isFinite(seconds)) return
      const count = seconds * 10
      if (!Number.isSafeInteger(count) || count < 10 || count < awaiting || count > sent) return
      if (now() - lastPacket >= timeout) return blocked()
      reset()
      watch()
      show('正在收音')
    },
    stop() {
      ended = true
      notify = undefined
      reset()
    },
  }
}
