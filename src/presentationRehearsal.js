// Reuse the live ASR path without creating a canvas, enabling animation,
// retaining audio or sending the editable document to an outline model.
export function beginRehearsal({ open, service, approved = false, hints, report, finish, onInput }) {
  if (!['whisper', 'aliyun'].includes(service) || (service === 'aliyun' && approved !== true))
    throw Error('请先确认本次收音使用的服务')
  let connection,
    timer,
    done = false
  function end(error) {
    if (done) return
    done = true
    clearTimeout(timer)
    finish(error)
  }
  function timeout() {
    end('试音已超时，请重试')
    connection?.cancel()
  }
  function stop() {
    if (done) return
    clearTimeout(timer)
    timer = setTimeout(timeout, 15000)
    connection?.stop()
  }
  function receive(item) {
    if (done) return
    if (item.meta?.decoding) report({ decoding: item.meta.decoding })
    if (item.ready) {
      clearTimeout(timer)
      timer = setTimeout(stop, 10000)
      report({ state: 'listening' })
    }
    if (item.stopping) report({ state: 'stopping' })
    if (item.private || item.withdrawn || item.captionCheck || item.repair || item.speakerReview) {
      report({ restricted: true })
    } else if (item.final) {
      report({ final: item.final, heard: item.heard, spellings: item.spellings })
    } else if (item.partial) report({ partial: item.partial })
  }
  timer = setTimeout(timeout, 30000)
  try {
    connection = open(
      service,
      hints,
      receive,
      end,
      { current: null },
      false,
      undefined,
      () => ({ hints, recent: [], outline: [] }),
      false,
      { rehearsal: true, ...(onInput && { onInput: state => !done && onInput(state) }) },
    )
  } catch {
    clearTimeout(timer)
    queueMicrotask(() => end('试音启动失败，请检查本机收音设置。'))
  }
  return {
    stop,
    cancel() {
      if (done) return
      done = true
      clearTimeout(timer)
      connection?.cancel()
    },
  }
}
