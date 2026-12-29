import test from 'node:test'
import assert from 'node:assert/strict'
import { fieldIllustrations, plainHeadings } from '../src/fieldIllustrations.js'

function scene({ title = {}, note = {}, other = [], ...extra } = {}) {
  const nodes = [
    { id: 'section', kind: 'core', label: '录制视频', ...title },
    { id: 'topic', kind: 'group', arc: true, owner: 'section', label: '拍摄设备' },
    { id: 'first', kind: 'note', panel: true, w: 560, label: '拍摄使用了摄像机', inside: 'topic', owner: 'section', ...note },
    ...other,
  ]
  return { nodes, byId: new Map(nodes.map((n) => [n.id, n])), narration: true, ...extra }
}

test('有正文时让正文拿到同一物件，导航标题仍保留文本', () => {
  const world = scene()
  const before = JSON.stringify(world.nodes)
  const heads = plainHeadings(world)
  const art = fieldIllustrations(world.nodes, heads)
  assert.deepEqual([...heads].sort(), ['section', 'topic'])
  assert.equal(art.get('first')?.kind, 'film')
  assert.equal(art.size, 1)
  assert.equal(JSON.stringify(world.nodes), before)
})

test('没有对象的正文不从标题借一幅图，正文更正后不复用上图', () => {
  const original = scene()
  const next = scene({ note: { label: '目前仍须核对' } })
  assert.equal(fieldIllustrations(original.nodes, plainHeadings(original)).size, 1)
  assert.equal(fieldIllustrations(next.nodes, plainHeadings(next)).size, 0)
})

test('其他仍在场的对象不因新观点留白或切换主题而被撤下', () => {
  const previous = scene()
  const earlier = previous.nodes.at(-1)
  const world = scene({ note: { id: 'second', label: '暂缓执行' }, other: [earlier] })
  const art = fieldIllustrations(world.nodes, plainHeadings(world))
  assert.equal(art.get('first')?.kind, 'film')
  assert.equal(art.has('second'), false)
  assert.equal(art.size, 1)
})

test('封面、作者提供的图、已预留的图片位与明确表演都保留原处理', () => {
  for (const title of [{ opening: true }, { image: 'source' }, { artSlot: {} }, { performance: {} }]) {
    const world = scene({ title })
    assert.equal(plainHeadings(world).has('section'), false)
  }
  const world = scene()
  assert.equal(plainHeadings({ ...world, nodes: world.nodes.slice(0, 2) }).size, 0)
  assert.equal(plainHeadings(scene({ narration: false })).size, 0)
})

test('只保留已证实端点，不把同名和普通回指当关系', () => {
  const edge = { from: 'section', to: 'topic', fromTitle: '前项', toTitle: '后项', verified: true }
  assert.equal(plainHeadings(scene({ connections: [edge] })).size, 0)
  assert.equal(plainHeadings(scene({ connections: [{ ...edge, verified: false }] })).size, 2)
  assert.equal(plainHeadings(scene({ connections: [{ ...edge, kind: 'reference' }] })).size, 2)
  assert.equal(plainHeadings(scene({ bridge: edge })).size, 0)
  assert.equal(plainHeadings(scene({ bridge: { ...edge, verified: false } })).size, 2)
})

test('用户原图、未授权、撤销、未定稿与仅作提问的正文均不补画', () => {
  for (const note of [{ image: 'source' }, { artSlot: {} }, { private: true }, { withdrawn: true },
    { partial: true }, { draft: true }, { final: false }, { role: 'question' }]) {
    const world = scene({ note })
    assert.equal(fieldIllustrations(world.nodes, plainHeadings(world)).size, 0)
  }
})

test('同组相邻物件去重，不合计账单、不吞不同金额', () => {
  const frame = scene().nodes.at(-1)
  const world = scene({
    other: [
      { ...frame, id: 'same' },
      { ...frame, id: 'a', label: '第一笔付款18元' },
      { ...frame, id: 'b', label: '第二笔付款39元' },
    ],
  })
  const art = fieldIllustrations(world.nodes, plainHeadings(world))
  assert.equal(art.get('first')?.kind, 'film')
  assert.equal(art.has('same'), false)
  assert.equal(art.get('a')?.kind, 'receipt')
  assert.equal(art.get('b')?.kind, 'receipt')
  assert.equal(art.size, 3)
})
