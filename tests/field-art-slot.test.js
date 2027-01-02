import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { compileFunction } from 'node:vm'
import { build } from 'esbuild'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { resolveFieldView } from '../src/fieldCamera.js'

const group = (item) => ({
  id: 'speaker',
  label: '培训资料',
  items: [
    { id: 'target', role: 'claim', cue: 15, text: '此处可以观察到银杏叶的脉络', ...item },
    { id: 'adjacent', role: 'claim', cue: 15, text: '采样后再分类' },
  ],
})
const map = (item, excerpt = false) => ({
  engineVersion: 2,
  theme: 'ink',
  sceneMode: 'auto',
  narrated: true,
  activeId: 'target',
  revision: 1,
  links: [],
  branches: [
    {
      id: 'nature',
      arc: true,
      label: excerpt ? '片段 1' : '植物',
      groups: [{ ...group(item), ...(excerpt && { label: '' }) }],
    },
  ],
})
const version = (state, kind) => ({
  artSlot: { state, kind, credit: kind === 'photo' ? '摄影者 · CC BY' : undefined },
  ...(state === 'ready' && {
    image: 'data:image/png;base64,AAA',
    ...(kind === 'illustration' && { generated: true, generatedBy: 'gemini' }),
  }),
})
function bounds(world) {
  return {
    points: world.nodes.map(({ id, x, y, w, h, label, font, listPart }) => ({
      id,
      x,
      y,
      w,
      h,
      label,
      font,
      listPart,
    })),
    focus: world.activeId,
    camera: resolveFieldView(world, null, 1440, 900),
    wires: world.wires.map(({ from, to, d }) => ({ from, to, d })),
    extent: world.extent,
  }
}

for (const kind of ['photo', 'illustration']) {
  test(kind + ' 在演讲、全图、无动效及片段回看里原位补图，命中与落空不改变相邻文字、线和取景', () => {
    for (const excerpt of [true, false]) {
      for (const options of [{ simpleMotion: true }, {}, { scenes: false }]) {
        let previous, checkpoint
        for (const [revision, state] of ['pending', 'ready', 'empty', 'pending'].entries()) {
          const graph = map(version(state, kind), excerpt)
          graph.revision += revision
          const before = structuredClone(graph)
          previous = stabilizeField(graph, previous)
          const world = layoutField(previous, options)
          const node = world.byId.get('target')
          assert.equal(node.visual, 'art')
          assert.equal(node.w, 556)
          assert.ok(node.h >= 217)
          assert.equal(node.listPart, undefined)
          assert.equal(node.folio, undefined)
          assert.equal(node.performance, undefined)
          assert.equal(world.activeId, 'target')
          assert.deepEqual(graph, before)
          const now = bounds(world)
          checkpoint ??= now
          assert.deepEqual(now, checkpoint)
        }
      }
    }
  })
}

test('聚焦的配图点不被旧表演重定向，切换到相邻点后迟到图不把观众拉回', () => {
  const before = map({ ...version('pending', 'photo'), performance: { id: 'adjacent' } })
  const cfg = { simpleMotion: true }
  assert.equal(layoutField(before, cfg).activeId, 'target')
  before.activeId = 'adjacent'
  const after = { ...map(version('ready', 'photo')), activeId: 'adjacent' }
  assert.deepEqual(bounds(layoutField(before, cfg)), bounds(layoutField(after, cfg)))
  const original = map({ image: 'data:image/png;base64,AAA', poster: true })
  assert.equal(layoutField(original, cfg).byId.get('target').folio, true)
  assert.ok(layoutField(map({}), cfg).byId.get('target').listPart)
})

// Render the full stage in memory so a slot swallowed by the narration,
// score, excerpt or public overview path fails here too.
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(new URL('../src/InfiniteStage.jsx', import.meta.url))],
  write: false,
  outdir: 'virtual',
  bundle: true,
  packages: 'external',
  loader: { '.css': 'empty' },
  platform: 'node',
  format: 'cjs',
  logLevel: 'silent',
})
const mod = { exports: {} }
compileFunction(outputFiles[0].text, ['module', 'require'])(mod, createRequire(import.meta.url))
function render(item, canvasMotion = 'simple', view) {
  const graph = map(item, true)
  return renderToStaticMarkup(
    createElement(mod.exports.InfiniteStage, { graph, canvasMotion, motion: true, view }),
  )
}

test('简洁演讲、详细和全图回看都保留原话与同一幅公开图片', () => {
  for (const mode of ['simple', 'classic']) {
    for (const view of [undefined, { fit: true }]) {
      for (const state of ['pending', 'ready', 'empty']) {
        const html = render(version(state, 'photo'), mode, view)
        assert.match(html, /此处可以观察到银杏叶的脉络/)
        assert.match(html, /field-slot-paper/)
        assert.equal(html.includes('data:image/png;base64,AAA'), state === 'ready')
        assert.equal(html.includes('摄影者 · CC BY'), state === 'ready')
      }
    }
  }
})

test('只有成功的公开图出现在节点，照片和示意图署名分开，等待或失败时不暴露旧图、旧来源或错误', () => {
  for (const state of ['pending', 'empty']) {
    const node = { ...version(state, 'photo'), image: 'private:stale' }
    const html = render(node)
    assert.match(html, /field-slot-wash/)
    assert.doesNotMatch(html, /<img|private:stale|摄影者|失败|错误|spinner|progressbar/)
    if (state === 'empty') assert.doesNotMatch(html, /绘制中|选图中/)
  }
  const photo = render(version('ready', 'photo'))
  assert.match(photo, /<img/)
  assert.match(photo, /摄影者 · CC BY/)
  assert.doesNotMatch(photo, /示意图|<animate/)
  const illustration = render(version('ready', 'illustration'))
  assert.match(illustration, /Gemini 示意图/)
  assert.doesNotMatch(illustration, /实景照片|摄影者/)
})

test('短实景名随原句断行，等待、采用和本机贴图的字面不变，旧的非内置素材不能冒充贴图', () => {
  const text = '这里是壶口瀑布'
  for (const state of ['pending', 'ready', 'fallback']) {
    const item = { ...version(state, 'photo'), text }
    item.artSlot.wrapAt = 3
    if (state === 'fallback') item.image = 'private:stale'
    const html = render(item)
    assert.match(html, /这里是<span class="field-photo-name">壶口瀑布<\/span>/)
    assert.doesNotMatch(html, /private:stale/)
    for (const bad of [1.3, -2, '两字', text.length]) {
      item.artSlot.wrapAt = bad
      assert.ok(render(item).includes(text))
    }
  }
})
