import { materialError } from './materialHint.js'
// The worker is embedded in the Vite chunk, including the self-contained page.
// A fresh worker for each index lets us tear down all page caches at once.
import { getDocument, PDFWorker } from 'pdfjs-dist/legacy/build/pdf.mjs'
import source from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?raw'
import { indexPdfPages } from './presentationPdfPages.js'

export async function indexPdf(data) {
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
  let port,
    worker,
    task,
    timeout,
    closed = false
  function dispose() {
    if (closed) return
    closed = true
    clearTimeout(timeout)
    task
      ?.destroy()
      .catch(() => {})
      .finally(() => {
        worker?.destroy()
        port?.terminate()
      })
    if (!task) {
      worker?.destroy()
      port?.terminate()
    }
    URL.revokeObjectURL(url)
  }
  try {
    port = new Worker(url, { type: 'module' })
    worker = new PDFWorker({ port })
    task = getDocument({
      data,
      worker,
      isEvalSupported: false,
      enableXfa: false,
      useWasm: false,
      maxImageSize: 32000000,
      useSystemFonts: true,
      disableAutoFetch: true,
    })
    const pdf = await Promise.race([
      task.promise,
      new Promise((_, reject) => {
        port.onerror = () => reject(materialError('本机无法启动 PDF 阅读器，请转换为图片后导入。'))
        timeout = setTimeout(() => reject(materialError('读取 PDF 超时，请拆分后重试。')), 30000)
      }),
    ])
    clearTimeout(timeout)
    return { ...(await indexPdfPages(pdf)), dispose }
  } catch (err) {
    dispose()
    throw err
  }
}
