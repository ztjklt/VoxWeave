// 人工固定到达序列。只调用候选现有投影器，不导入含原始数据或原生画布的审计模块。
import test from 'node:test'
import assert from 'node:assert/strict'

const { streamProjector } = await import('../scripts/motion/live/projector.js')
const packets = Object.freeze([
  { time: 100, id: 'a', partial: '我核对', replace: true },
  { time: 230, id: 'a', partial: '我核对这张收据', replace: true },
  { time: 410, id: 'a', at: 0, to: 0.4, final: '我核对这张收据，纸张费83元。' },
  { time: 520, id: 'b', final: '已中断', review: true },
  { time: 550, id: 'a', final: '重复送达', replayed: true },
  { time: 570, id: 'b', final: '待复核', captionCheck: true },
  { time: 730, id: 'b', at: 0.6, to: 0.7, final: '运费697元。', withdrawn: true },
  { time: 990, id: 'c', at: 0.8, to: 0.9, final: '装订费46元。' },
].map(Object.freeze))

// 保留全部公开条目及其原始自有键，不用可选链补齐缺省动作，也不按真值筛选。
function view(graph) {
  const items = graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
  assert.ok(items.length > 0, '必须有公开事实，不能靠空图一致通过')
  assert.ok(Object.hasOwn(graph, 'activeId'))
  return { activeId: graph.activeId, items: structuredClone(items) }
}

function publicText(items) {
  return items.flatMap(item => {
    const shot = item.performance
    return [item.text, item.detail, shot?.phrase, shot?.source, shot?.main, shot?.accent,
      ...(shot?.items ?? []).flatMap(part => [part.label, part.value])]
  }).filter(value => typeof value === 'string' || typeof value === 'number').join('\n')
}

function run() {
  const stream = streamProjector('whisper')
  const frames = []
  for (const [i, packet] of packets.entries()) {
    const result = stream.advance(packet)
    if ([0, 1, 3, 4, 5].includes(i)) {
      assert.equal(result, undefined, '不应出图的包序号 ' + i)
      assert.equal(stream.session().records.length, i < 2 ? 0 : 1)
      if (i > 2) assert.deepStrictEqual(view(stream.opening()), frames[0].view, '中断后漂移 ' + i)
      continue
    }
    assert.equal(result.time, packet.time)
    const shown = view(result.graph)
    assert.deepStrictEqual(view(stream.opening()), shown, '从当前记录重新投影 ' + i)
    const content = publicText(shown.items)
    if (i === 2) {
      const active = shown.items.find(p => p.id === shown.activeId)
      assert.ok(active?.performance, '首个公开定稿须真正产生活动演出')
      assert.match(content, /83元/u)
    }
    // 不在自动生成的 ID 中查数字。字段和三遍对照始终比较完整内存对象。
    assert.doesNotMatch(content, /697|已中断|重复送达|待复核/u)
    if (i === 7) assert.match(content, /46元/u)
    frames.push({ index: i, time: result.time, view: shown })
  }
  assert.deepStrictEqual(frames.map(f => f.index), [2, 6, 7])
  assert.equal(stream.session().records.length, 3)
  assert.equal(stream.session().records[1].withdrawn, true)
  assert.throws(() => stream.advance({ time: 980, partial: '迟到' }), /时钟/u)
  return frames
}

test('逐包重建和三个全新会话严格一致。已撤回标记的新增记录不能进入公开图', () => {
  const first = run()
  for (const pass of [2, 3]) {
    const again = run()
    for (const [i, frame] of first.entries())
      assert.deepStrictEqual(again[i], frame, '遍次 ' + pass + '，原包序号 ' + frame.index)
  }
})
