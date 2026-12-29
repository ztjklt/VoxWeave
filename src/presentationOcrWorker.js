// This worker receives only a PNG and runs Tesseract in a private, in-memory
// filesystem. The engine and its Chinese model are bundled at build time.
import createCore from 'tesseract.js-core/tesseract-core-lstm.js'
import engine from 'tesseract.js-core/tesseract-core-lstm.wasm?url&inline'
import language from '@tesseract.js-data/chi_sim/4.0.0_best_int/chi_sim.traineddata.gz?url&inline'
import { sensitivePrint, sparseSensitive } from './materialPrivacy.js'
import { gunzipSync } from 'fflate'

function decode(inline) {
  if (!inline.startsWith('data:')) throw Error()
  return Uint8Array.from(atob(inline.slice(inline.indexOf(',') + 1)), (ch) => ch.charCodeAt(0))
}

self.onmessage = async ({ data }) => {
  try {
    const bytes = decode(language)
    const core = await createCore({
      wasmBinary: decode(engine),
      TesseractProgress: () => {},
      printErr: () => {},
    })
    core.FS.writeFile('/chi_sim.traineddata', gunzipSync(bytes))
    // Resampling a low-confidence page can improve glyph boundaries.
    const readings = []
    const images = Array.isArray(data) ? data : data.images
    let sensitive = false
    const read = (image, sparse = false) => {
      core.FS.writeFile('/input', new Uint8Array(image))
      const api = new core.TessBaseAPI()
      if (api.Init('/', 'chi_sim', 1) !== 0) throw Error()
      if (data.inspect) api.SetPageSegMode(sparse ? 11 : 3)
      if (api.SetImageFile(1, 0) !== 0 || api.Recognize(null) !== 0) throw Error()
      const text = api
        .GetUTF8Text()
        .trim()
        .replace(/(?<=\p{Script=Han}) +(?=\p{Script=Han})/gu, '')
        .replace(/ +(?=[，。！？；：、])/gu, '')
        .replace(/(?<=[，。！？；：、]) +(?=\p{Script=Han})/gu, '')
      const confidence = api.MeanTextConf()
      api.End()
      const length = text.replace(/\s+/gu, '').length
      if (data.inspect && (sparse ? sparseSensitive(text, readings) : sensitivePrint(text))) sensitive = true
      return { text, confidence, length }
    }
    for (const image of images) {
      const { text, confidence, length } = read(image)
      if (length && /[\p{L}\p{N}]/u.test(text)) readings.push({ text, confidence, length })
      if (data.inspect && (!length || (length >= 5 && confidence >= 80))) break
      if (length >= 8 && confidence >= 90) break
    }
    // Sparse mode also sees isolated corner text which a paragraph pass can
    // miss. Use it only to block a suggestion, never to add terms or captions.
    if (data.inspect && !sensitive) read(images[0], true)
    // A few very clear characters mustn't displace an entire paragraph.
    const longest = Math.max(...readings.map((r) => r.length))
    const candidates = readings.filter((r) => r.length >= 0.8 * longest)
    const score = (r) =>
      r.confidence +
      (candidates.some(
        (other) => other !== r && other.text.replace(/\s+/gu, '') === r.text.replace(/\s+/gu, ''),
      )
        ? 3
        : 0)
    const [best] = candidates.sort((a, b) => score(b) - score(a))
    self.postMessage(best ? { text: best.text, confidence: best.confidence, sensitive } : { empty: true, sensitive })
  } catch {
    self.postMessage({ error: true })
  }
}
