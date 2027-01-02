// This worker receives only a PNG and runs Tesseract in a private, in-memory
// filesystem. The engine and its Chinese model are bundled at build time.
import createCore from 'tesseract.js-core/tesseract-core-lstm.js'
import engine from 'tesseract.js-core/tesseract-core-lstm.wasm?url&inline'
import language from '@tesseract.js-data/chi_sim/4.0.0_best_int/chi_sim.traineddata.gz?url&inline'
import { sensitivePrint, sparseSensitive, uncertainLabel } from './materialPrivacy.js'
import { inspectSmallPrint, rereadPrintLine } from './smallPrint.js'
import { checkBlankRaster } from './materialPrintCheck.js'
import { pixelWarning } from './blankRuling.js'
import { confirmedHeading, printedLayout } from './printStrokes.js'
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
    const readings = [], observations = []
    const images = Array.isArray(data) ? data : data.images
    let sensitive = false
    let uncertain = false
    let paragraphInk = false
    let layout
    const read = (image, mode = 3) => {
      core.FS.writeFile('/input', new Uint8Array(image))
      const api = new core.TessBaseAPI()
      if (api.Init('/', 'chi_sim', 1) !== 0) throw Error()
      if (data.inspect) api.SetPageSegMode(mode)
      if (api.SetImageFile(1, 0) !== 0 || api.Recognize(null) !== 0) throw Error()
      const text = api
        .GetUTF8Text()
        .trim()
        .replace(/(?<=\p{Script=Han}) +(?=\p{Script=Han})/gu, '')
        .replace(/ +(?=[，。！？；：、])/gu, '')
        .replace(/(?<=[，。！？；：、]) +(?=\p{Script=Han})/gu, '')
      const confidence = api.MeanTextConf()
      let enlarged
      if (data.inspect && text && mode === 3) {
        if (image === images[0]) layout = printedLayout(api.GetTSVText(0))
        else if (layout?.single && layout.retryLines?.length === 0 && confidence >= 90)
          enlarged = printedLayout(api.GetTSVText(0))
      }
      api.End()
      const length = text.replace(/\s+/gu, '').length
      if (data.inspect && (mode === 11 ? sparseSensitive(text, readings) : sensitivePrint(text))) sensitive = true
      if (data.inspect && uncertainLabel(text, confidence)) uncertain = true
      if (data.verifyLine) observations.push({ text })
      return { text, confidence, length, enlarged }
    }
    for (const image of images) {
      const result = read(image)
      const { text, confidence, length } = result
      if (length) paragraphInk = true
      if (length && /[\p{L}\p{N}]/u.test(text)) readings.push(result)
      if (data.inspect && (!length || (length >= 5 && confidence >= 80))) break
      if (length >= 8 && confidence >= 90) break
    }
    // Sparse mode also sees isolated corner text which a paragraph pass can
    // miss. Use it only to block a suggestion, never to add terms or captions.
    const sparse = data.inspect && !sensitive ? read(images[0], 11) : undefined
    // A false alarm from one tiny line can be resolved only on a native,
    // independently captioned still. Report the checked score, never the
    // recovered words. Any conflicting or incomplete read stays private.
    const inspectWarning = async warning => {
      if (data.inspect && data.verifyLine && !sensitive && !uncertain) {
        try {
          const confidence = await rereadPrintLine(images[0], observations.slice(), read)
          if (!sensitive && !uncertain && confidence >= 90)
            return self.postMessage({ lineChecked: true, confidence, sensitive: false })
        } catch {
          // A failed extra read cannot replace the original warning.
        }
      }
      if (sensitive || uncertain) return self.postMessage({ empty: true, sensitive, unclear: true })
      self.postMessage(warning)
    }
    // A blank paragraph can hide a small, low-contrast warning. Single-line
    // mode can invent characters. Use it solely to withhold, never to caption.
    if (data.inspect && !sensitive && !readings.length) {
      const { strip, possible } = await inspectSmallPrint(images[0])
      const forced = strip ? read(strip, 7) : undefined
      const hold = () => inspectWarning(pixelWarning({ sensitive, uncertain, paragraphInk, sparse, strip, forced }))
      if (sensitive || uncertain || possible) return hold()
      const letters = /[\p{L}\p{N}].*[\p{L}\p{N}]/su.test(forced?.text || '')
      // Only a zero-confidence string of repetitive letters on an otherwise
      // blank read can be a grid artifact. Never discount numbers or prose.
      if (letters && (paragraphInk || sparse?.text || forced.confidence !== 0 ||
          !/^\p{L}{5,}$/u.test(forced.text) || !/(\p{L})\1{4}/u.test(forced.text)))
        return inspectWarning({ empty: true, sensitive, unclear: true })
      const { suspect, grid } = await checkBlankRaster(images[0], letters)
      if (suspect || (letters && !grid)) return hold()
    }
    if (uncertain && !sensitive) return self.postMessage({ empty: true, sensitive, unclear: true })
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
    if (data.inspect && data.verifyLine && !sensitive && best?.confidence < 80)
      return inspectWarning({ text: best.text, confidence: best.confidence, sensitive })
    // A confident heading is not assurance about a separate unread footer.
    // Compare only with line boxes from the same raster, not a resampled page.
    if (data.inspect && !sensitive && best?.confidence >= 80 && layout?.lines.length) {
      const retry = confirmedHeading(layout, readings[0].text, best) ? undefined : layout.retryLines
      const { possible } = await inspectSmallPrint(images[0], layout.lines, retry, read)
      if (sensitive || uncertain || possible) return inspectWarning({ empty: true, sensitive, unclear: true })
    }
    self.postMessage(best ? { text: best.text, confidence: best.confidence, sensitive } : { empty: true, sensitive })
  } catch {
    self.postMessage({ error: true })
  }
}
