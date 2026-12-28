import test from 'node:test'
import assert from 'node:assert/strict'
import { stageView, matchPhotos, tagsFor } from '../src/editorial.js'
import { liveMap } from '../src/live.js'
import { balancedMap, connector, coverFor, lakeAsset, rootAsset } from '../src/model.js'
import { qwenOutline } from '../server/providers.js'
import { storiesFor, wetlandBackdrop } from '../src/fieldStory.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'

test('多轮本机整理经正式投影保留同地三项决定，可撤回依据且不公开录音时间或来源', async (t) => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('明确的实地观察不需要请求整理模型'))
  const title = '城市规划'
  const observed = '湿地已经被推平了，有五条河涌基本给填埋，大概七百亩红树被砍了'
  const water = '他们就口头承诺三条河涌原地保留'
  const planting = '两岸的300多亩红树也会保留下来而且最重要就是他们答应之后这个地方重建完以后就会补种700亩红树'
  const [loss] = await qwenOutline({ title, text: observed })
  const first = await qwenOutline({ title, text: water })
  const [promise] = await qwenOutline({ title, text: planting, previous: first })
  assert.deepEqual(promise.points, ['承诺原地保留三条河涌', '计划保留两岸300多亩红树', '承诺重建后补种700亩红树'])
  const [split] = await qwenOutline({ title, text: water + planting.replace('就会补种700亩', '\n会补种七百亩') })
  assert.deepEqual(split.points, [...promise.points.slice(0, 2), '承诺重建后补种七百亩红树'])
  const file = {
    id: 'shore-example', title, writer: 'qwen',
    records: [observed, '向部门提交研究报告', water, planting].map((text, index) => ({
      text, recorded: true, begin: index * 20, to: index * 20 + 10,
    })),
    outline: [
      { ...promise, topicId: 't3', pointSources: [2, 3, 3] },
      { ...loss, topicId: 't1', pointSources: [0, 0, 0] },
    ],
    sources: { [loss.label]: [0], [promise.label]: [2, 3] },
  }
  const shadow = createShadow(file.id)
  shadow.sync(file.records)
  const { graph } = projectStage(file, shadow, { playable: () => false })
  const notes = graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items))
  assert.ok(notes.every((p) => !p.cue))
  assert.deepEqual(graph.storyOrder.map((id) => notes.find((p) => p.id === id)?.text), [...loss.points, ...promise.points])
  const frames = storiesFor(graph)
  const last = frames.get(graph.storyOrder.at(-1))
  assert.equal(last.trees, 'damaged')
  assert.equal(last.plan, 'plant')
  assert.deepEqual(last.rows, graph.storyOrder.slice(-3))
  assert.equal(wetlandBackdrop(frames).area, '700')
  file.outline.pop()
  const undo = projectStage(file, shadow, { playable: () => false }).graph
  const newFrames = storiesFor(undo)
  assert.equal(wetlandBackdrop(newFrames), undefined)
  assert.equal(newFrames.get(undo.storyOrder.at(-1)).trees, 'intact')
})

test('完整的湿地三项观察保留程度词、数量和发言顺序，其他语境走原整理流程', async (t) => {
  const field = '好可怜我们发现的时候其实它已经把那个地方大概推平了有五条河涌基本给填埋上面有大概七百亩的红树给砍了'
  const fallback = { label: '核对', points: ['还需核对'] }
  const writer = t.mock.method(globalThis, 'fetch', async (url) =>
    url.endsWith('tags') ? Response.json({ models: [{ name: 'qwen3:4b', details: { format: 'gguf' } }] }) :
      Response.json({ message: { content: JSON.stringify({ branches: [fallback] }) } }))
  const [branch] = await qwenOutline({ title: '公众参与', text: field })
  assert.equal(writer.mock.callCount(), 0)
  assert.deepEqual(branch.points, ['岸地大致被推平', '五条河涌基本被填埋', '大概七百亩红树被砍伐'])
  const items = branch.points.map((text, i) => ({ id: 'p' + i, text }))
  const table = storiesFor({ engineVersion: 2, branches: [{ id: 'shore', label: branch.label, groups: [{ items }] }] })
  assert.deepEqual(table.get('p2').rows, ['p0', 'p1', 'p2'])
  assert.ok(['trees', 'site', 'water'].every((part) => table.get('p2')[part] === 'damaged'))
  assert.equal(table.get('p0').water, 'intact')
  for (const text of ['如果' + field, '据说' + field, field + '吗？', field + '，但后来已修复', field + '费用两百万',
    field.replace('填埋', '填满了水'), field.replace('红树', '红树里的一小部分'), field.replace('那个地方', '停车场')]) {
    assert.equal((await qwenOutline({ title: '核对', text }))[0].label, fallback.label, text)
  }
})

test('留存说明只简写原话与整理同时确认的事实，保留面积范围、地点和其他内容', async (t) => {
  const branch = {
    label: '河涌保护',
    points: ['还有三条原生态的河涌还活着', '沿岸有300多亩的红树也还行', '继续查阅法规'],
  }
  t.mock.method(globalThis, 'fetch', async (url) =>
    url.endsWith('tags')
      ? Response.json({ models: [{ name: 'qwen3:4b', details: { format: 'gguf' } }] })
      : Response.json({ message: { content: JSON.stringify({ branches: [branch] }) } }),
  )
  const text = '上面还有三条原生态的河涌还活着然后沿岸有300多亩的红树也还行而且我们继续查阅法规'
  const points = async (text) => (await qwenOutline({ title: '情况', text }))[0].points
  assert.deepEqual(await points(text), ['三条原生态河涌仍在', '沿岸300多亩红树仍在', '继续查阅法规'])
  assert.deepEqual(await points(text.replace('300多亩', '30多亩')), ['三条原生态河涌仍在', '继续查阅法规'])
  assert.equal((await points(text.replace('沿岸', '两岸')))[1], branch.points[1])
  for (const other of ['据说' + text, text + '吗？', '如果' + text, '这片300多亩红树林最近的养护也还行'])
    assert.deepEqual(await points(other), branch.points)
})

test('本机整理保留补种承诺，正式画面接手后仍是计划，不借用相邻或被否认的承诺', async (t) => {
  const point = '重建后补种700亩红树'
  const branch = { label: '红树保留', points: ['两岸300多亩红树会保留', point] }
  t.mock.method(globalThis, 'fetch', async (url) =>
    url.endsWith('tags')
      ? Response.json({ models: [{ name: 'qwen3:4b', details: { format: 'gguf' } }] })
      : Response.json({ message: { content: JSON.stringify({ branches: [branch] }) } }),
  )
  const first = '两岸的300多亩红树也会保留下来而且最重要就是他们'
  const after = '之后这个地方重建完以后就会补种700亩红树'
  const settled = async (text) => (await qwenOutline({ title: '保留', text: first + text }))[0].points.at(-1)
  const text = await settled('答应' + after)
  assert.equal(text, '承诺' + point)
  const story = storiesFor({
    engineVersion: 2,
    branches: [{ label: branch.label, groups: [{ items: [{ id: 'p', text }] }] }],
  }).get('p')
  assert.equal(story.plan, 'plant')
  assert.equal(story.trees, 'intact')
  for (const tail of ['没有答应' + after, '如果承诺' + after, '承诺保留，' + after, '据说答应' + after,
    '答应' + after + '，后来撤回', '已经重建后补种700亩红树', '答应' + after + '，已补种700亩红树'])
    assert.equal(await settled(tail), point, tail)
})

function sample() {
  return {
    title: '设计讨论',
    outline: [
      { label: '看见风景', points: ['先画一幅湖面', '再试试水彩'] },
      { label: '时间对比', points: ['以前 两小时', '这次 三十分钟', '打磨细节', '尝试多种组合'] },
      { label: '设计取舍', points: ['不同的人各有选择'] },
      { label: '人的判断', points: ['机器能列出选项，人来决定下一步', '审美各有不同'] },
    ],
    sources: { 看见风景: [0], 人的判断: [1] },
    records: [
      { text: '湖面上有一叶小舟，远处是群山。' },
      { text: '机器能列出选项,人来决定下一步。', at: '03:02', speaker: '嘉宾' },
    ],
  }
}
test('Quote metadata requires an exact, unique and complete utterance in the relevant batch', () => {
  const s = sample()
  const expected = { name: '嘉宾', time: '03:02', point: 0 }
  assert.deepEqual(stageView(s).citations.人的判断, expected)
  assert.deepEqual(liveMap(stageView(s)).find((n) => n.kind === 'quote').citation, expected)
  s.records[1].text = '我不认为' + s.records[1].text
  assert.deepEqual(stageView(s).citations, {})
  s.records[1].text = s.outline[3].points[0]
  s.records.push({ ...s.records[1], speaker: '主持人' })
  s.sources.人的判断.push(2)
  assert.deepEqual(stageView(s).citations, {})
})
test('Automatic matching uses local sources, preserves manual choices, and can be disabled', () => {
  const s = sample()
  assert.equal(matchPhotos(s).看见风景.src, lakeAsset)
  assert.equal(s.photos, undefined)
  s.library = [{ src: 'user-image', caption: '参考图', tags: tagsFor('湖面，观景、湖面') }]
  assert.deepEqual(s.library[0].tags, ['湖面', '观景'])
  assert.equal(matchPhotos(s).看见风景.src, 'user-image')
  s.photos = { 看见风景: null }
  assert.deepEqual(matchPhotos(s), s.photos)
  s.photos = { 看见风景: { src: 'manual' } }
  assert.equal(matchPhotos(s).看见风景.src, 'manual')
  s.autoArt = false
  assert.equal(matchPhotos(s).看见风景.src, 'manual')
  s.photos = {}
  assert.deepEqual(matchPhotos(s), {})
})
test('The cover respects the subject and an explicit presenter choice', () => {
  assert.equal(coverFor({ title: '本季销售' }), null)
  assert.equal(coverFor({ title: 'AI 与创造力' }), rootAsset)
  assert.equal(coverFor({ title: 'AI 与创造力', cover: 'custom' }), 'custom')
})
test('On a split screen each media group keeps two points in the adjacent column', () => {
  const items = balancedMap(liveMap(stageView(sample())))
  const stacked = items.filter((n) => n.rail)
  assert.equal(stacked.length, 4)
  for (const [i, n] of items.entries()) {
    if (n.rail) {
      const link = connector(
        items.find((b) => b.id === n.group),
        n,
      )
      assert.equal(link.y2, n.y)
      assert.doesNotMatch(link.d, /undefined|NaN/)
    }
    for (const m of items.slice(0, i)) {
      assert.ok(
        Math.abs(m.y - n.y) * 2 >= m.h + n.h || Math.abs(m.x - n.x) * 2 >= m.w + n.w,
        n.id + '/' + m.id,
      )
    }
  }
})
test('A second editing pass cannot replace an approximate number with a precise claim', async (t) => {
  let chats = 0
  const original = { label: '创作过程', points: ['反复尝试', '试了十几次'] }
  t.mock.method(globalThis, 'fetch', async (url) => {
    if (url.endsWith('tags'))
      return Response.json({ models: [{ name: 'qwen3:4b', details: { format: 'gguf' } }] })
    chats++
    const content =
      chats === 1
        ? { branches: [original] }
        : { label: '创作过程', points: ['小船的位置反复试了十次', '我还要再试几种构图'] }
    return Response.json({ message: { content: JSON.stringify(content) } })
  })
  const actual = await qwenOutline({
    title: '尝试',
    text: '为了找到合适的构图，我在湖面上反复调整小船的位置，前后试了十几次，才终于选中了这一张。',
  })
  assert.equal(chats, 2)
  assert.deepEqual(actual, [original])
})
