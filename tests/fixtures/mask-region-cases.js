// CLI adapter only. Run the two actual JSX functions with in-memory refs,
// canvas and pointer coordinates. Neither a browser nor a projection socket.
import { readFileSync } from 'node:fs'
import { transformSync } from 'esbuild'
import React from 'react'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { privateCopy } from '../../src/posterPrivacy.js'
import * as region from '../../src/posterRegion.js'
import * as reading from '../../src/posterReading.js'
import { activePresentation } from '../../src/presentation.js'
import { preparePresentation } from '../../src/presentationMaterials.js'
import { deskData } from '../../src/sessions.js'
import { appendExcerpt, transcriptRows } from '../../src/corrections.js'
import { identifyTopics } from '../../src/topicFlow.js'
import { stageView } from '../../src/editorial.js'
import { createShadow } from '../../src/engine/adapters.js'
import { projectStage } from '../../src/engine/project.js'
import { publisher, subscriber, publicationRights } from '../../src/engine/publication.js'

export const make = () => createCanvas(1, 1)
export async function decode(src) {
  const image = await loadImage(Buffer.from(src.split(',')[1], 'base64'))
  const canvas = createCanvas(image.width, image.height)
  canvas.getContext('2d').drawImage(image, 0, 0)
  return canvas
}

function component(file, start, end, name) {
  const source = readFileSync(new URL('../../src/' + file, import.meta.url), 'utf8')
  const snippet = source.slice(source.indexOf(start), source.indexOf(end)).replaceAll('export function ', 'function ')
  const { code } = transformSync(snippet, { loader: 'jsx', format: 'esm' })
  const parameters = {
    React, Check: () => null, Artwork: 'artwork', isGif: () => false, ...region, ...reading,
    document: { createElement: make },
    privateCopy: (img, boxes, cover) => privateCopy(img, boxes, cover, make),
  }
  return Function(...Object.keys(parameters), 'useRef', 'useState', 'useLayoutEffect', code + '\nreturn ' + name)
    .bind(null, ...Object.values(parameters))
}
const editor = component('PresentationDoc.jsx', 'function RegionEditor(', 'export function PresentationDoc(', 'RegionEditor')
const board = component('PosterEvidence.jsx', 'const locations =', 'function rect(', 'PosterEvidence')
function mount(factory, bitmap) {
  const cells = []
  let index, props
  const ref = initial => cells[index++] ??= { current: initial }
  const state = initial => {
    const cell = ref(initial)
    return [cell.current, v => { cell.current = typeof v === 'function' ? v(cell.current) : v }]
  }
  const effects = []
  const render = factory(ref, state, callback => effects.push(callback))
  function collect(node) {
    if (!node?.props) return
    const p = node.props
    if (p.ref) p.ref.current = node.type === 'img' ? bitmap : { querySelector: () => bitmap }
    props.push({ type: node.type, ...p })
    React.Children.forEach(p.children, collect)
  }
  return input => {
    index = 0
    props = []
    collect(render(input))
    for (const effect of effects.splice(0)) effect()
    return props
  }
}

export function edit(card, canvas) {
  const render = mount(editor, Object.assign(canvas, {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: canvas.width, height: canvas.height }),
    setPointerCapture() {},
  }))
  let saved, tree
  const update = () => { tree = render({ card, save: value => { saved = value }, cancel() {} }) }
  const image = () => tree.find(p => p.type === 'img')
  function click(label) {
    const button = tree.find(p => p.type === 'button' && React.Children.toArray(p.children).includes(label))
    if (!button || button.disabled) return false
    button.onClick()
    update()
    return true
  }
  function event(type, x, y, id = 1) {
    image()['on' + type]?.({ clientX: x, clientY: y, pointerId: id, isPrimary: id === 1, currentTarget: canvas })
    update()
  }
  function drag(a, b, end = b) {
    event('PointerDown', ...a)
    event('PointerMove', ...b)
    event('PointerUp', ...end)
    event('LostPointerCapture', ...end)
  }
  update()
  return { click, event, drag, preview: () => image().src, saved: () => saved }
}

export function display(node, canvas) {
  const render = mount(board, Object.assign(canvas, {
    naturalWidth: canvas.width, naturalHeight: canvas.height, complete: true,
    addEventListener() {}, removeEventListener() {},
  }))
  return view => {
    const props = { node, view, selected: true }
    render(props)
    const tree = render(props)
    const locator = tree.find(p => p.className === 'evidence-locator')?.style
    const images = tree.filter(p => p.type === 'artwork').map(p => p.src)
    if (!locator) return { images }
    const [x, y, w, h] = ['left', 'top', 'width', 'height'].map(k => parseFloat(locator[k]) / 100)
    return { images, area: [x, y, x + w, y + h] }
  }
}

export function frame(cards, text, previous) {
  const desk = deskData(JSON.parse(JSON.stringify({ presentation: preparePresentation({ cards }) })))
  const rows = text.split('|').map((line, i) => ({ text: line, recorded: true, begin: i * 2, to: '00:0' + (2 * i + 1) }))
  let agenda = { outline: [], sources: {} }
  rows.forEach((row, i) => { agenda = appendExcerpt(agenda.outline, agenda.sources, row, i) })
  const live = {
    ...agenda, id: 'local-mask-case', title: '位置核对', theme: 'ink', writer: 'excerpt', autoArt: false,
    records: transcriptRows(rows), outline: identifyTopics(agenda.outline), desk,
  }
  const shadow = createShadow(live.id)
  shadow.sync(live.records, [], { restoring: true })
  const projection = projectStage(stageView(live), shadow, { presentationCards: activePresentation(desk).cards }, previous)
  if (projection.failed) throw Error('projection failed')
  const rights = publicationRights(live, projection, shadow.rows, false)
  const sender = publisher(), receiver = subscriber('in-memory')
  sender.connect(receiver.challenge)
  const packet = structuredClone(sender.issue({ type: 'show', data: { infinite: { graph: projection.graph } } }))
  if (!receiver.accept(packet)) throw Error('frame rejected')
  const posters = packet.data.infinite.graph.branches.flatMap(b => b.groups.flatMap(g => g.items)).filter(n => n.poster)
  return { packet, posters, rights, projection, desk }
}
