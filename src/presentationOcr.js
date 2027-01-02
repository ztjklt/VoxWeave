import workerUrl from './presentationOcrWorker.js?worker&url'
import { finishBlank, nativePrintSource } from './blankRuling.js'

export async function recognizeScan(src, signal, { inspect = false, captioned = false } = {}) {
  signal?.throwIfAborted()
  const image = new Image()
  image.src = src
  await image.decode()
  async function sample(scale) {
    signal?.throwIfAborted()
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d')
    context.imageSmoothingQuality = 'high'
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const file = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
    return file.arrayBuffer()
  }
  const longest = Math.max(image.naturalWidth, image.naturalHeight)
  const scale = Math.min(1, (inspect ? 1800 : 2600) / longest)
  const verifyLine = inspect && captioned && nativePrintSource(src, image.naturalWidth, image.naturalHeight)
  const data = [await sample(scale)]
  if (longest >= 1000) data.push(await sample(scale * 0.6))
  data.push(await sample(scale * (longest < 800 ? 1.5 : 0.75)))
  signal?.throwIfAborted()
  const worker = new Worker(workerUrl, { type: 'module' })
  let timer, stop
  try {
    return await new Promise((resolve, reject) => {
      stop = () => reject(signal.reason)
      signal?.addEventListener('abort', stop, { once: true })
      timer = setTimeout(() => reject(Error('本机识别超时')), 45000)
      worker.onerror = () => reject(Error('本机识别组件未能启动'))
      worker.onmessage = ({ data }) => {
        if (signal?.aborted) return stop()
        if (data?.text) return resolve(data)
        if (verifyLine && data?.lineChecked === true && data.sensitive === false && !data.unclear &&
            !data.error && Number.isInteger(data.confidence) && data.confidence >= 90 && data.confidence <= 100)
          return resolve(data)
        if (inspect && data?.empty) return resolve(finishBlank(data, image))
        reject(Error('未读出文字'))
      }
      worker.postMessage(inspect ? { images: data, inspect: true, verifyLine } : data, data)
    })
  } finally {
    signal?.removeEventListener('abort', stop)
    clearTimeout(timer)
    worker.terminate()
  }
}
