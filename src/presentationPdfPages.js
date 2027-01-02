import { materialError } from './materialHint.js'
import { indexPageRender } from './pagePhrases.js'
import { maxSections } from './presentationMaterials.js'

async function drawPage(pdf, n, createCanvas) {
  const page = await pdf.getPage(n)
  const size = page.getViewport({ scale: 1 })
  const viewport = page.getViewport({ scale: 1800 / Math.max(size.width, size.height) })
  const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height))
  canvas.width = Math.ceil(viewport.width)
  canvas.height = Math.ceil(viewport.height)
  await page.render({ canvas, viewport, annotationMode: 0 }).promise
  page.cleanup()
  return canvas
}

export async function indexPdfPages(pdf, createCanvas = () => document.createElement('canvas')) {
  if (!Number.isSafeInteger(pdf.numPages) || pdf.numPages < 1)
    throw materialError('PDF 没有可读取的页面，请重新选择完整的 PDF 文件。')
  if (pdf.numPages > maxSections)
    throw materialError('共 ' + pdf.numPages + ' 页，请拆成每批不超过 ' + maxSections + ' 页。')
  const sections = [],
    warnings = []
  for (let page = 1; page <= pdf.numPages; page++) {
    let text = ''
    try {
      const p = await pdf.getPage(page)
      const items = await p.getTextContent()
      text = items.items
        .map((t) => (t.str || '') + (t.hasEOL ? '\n' : ''))
        .join('')
        .trim()
      p.cleanup()
    } catch {
      warnings.push('第 ' + page + ' 页文字层读取失败。')
    }
    const title =
      text
        .split(/[。\n]/u)[0]
        .trim()
        .slice(0, 48) || '第 ' + page + ' 页'
    if (!text) warnings.push('第 ' + page + ' 页无文字层，将作为图片，请核对或补充文字。')
    const render = async () => (await drawPage(pdf, page, createCanvas)).toDataURL('image/jpeg', 0.92)
    indexPageRender(render, page, text)
    sections.push({ id: crypto.randomUUID(), page, title, text, share: false, images: [{ title, render }] })
  }
  return { sections, warnings }
}
