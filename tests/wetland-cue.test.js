import assert from 'node:assert/strict'
import test from 'node:test'
import { initialStory, storiesFor, storyNode, wetlandBackdrop, wetlandLabel } from '../src/fieldStory.js'
import { wetlandCue, wetlandCaughtUp } from '../src/wetlandCue.js'

function dictation() {
  const state = wetlandCue()
  return (text, t, serial, final = false, story = null, extra = {}) =>
    state.update({ text, serial, final, expires: t + (final ? 2350 : 4200), ...extra }, story, t)
}

const survey = '这个地区当时是有八条原生态的河涌大概一千多亩的红树'
const site = '我们发现的时候其实它已经把那个地方大概推平了'
const fill = site + '有五条河涌基本给填埋'
const both = fill + '上面有大概七百亩的红树给砍了'
const keep = '他们口头承诺三条河涌原地保留'
const trees = '两岸的三百多亩红树也会保留下来'
const plan = trees + '而且最重要就是他们答应之后这个地方重建完以后就会补种700亩'
const labels = (frame) => frame.accent.items.map((item) => item.label)

test('河涌被填后先描红树，只在听到砍伐时才改变树木和第三行', () => {
  const send = dictation()
  send(survey, 0, 1, true)
  const prior = send(fill, 1500, 2)
  const count = fill + '上面有大概700亩的红树'
  for (const suffix of ['上面有大概700亩', '上面有大概700亩的红薯', '不对，才没有七百亩的红树']) {
    assert.ok(!send(fill + suffix, 1900, 2)?.accent.canopy, suffix)
  }
  for (const suffix of ['', '给']) {
    const partial = send(count + suffix, 2300, 2)
    assert.equal(partial.accent.canopy, true)
    assert.equal(partial.paint.water, 'damaged')
    assert.equal(partial.paint.trees, 'intact')
    assert.deepEqual(labels(partial), labels(prior))
  }
  const cut = send(count + '给砍了', 4300, 2, true)
  assert.ok(!cut.accent.canopy)
  assert.equal(cut.paint.trees, 'damaged')
  assert.equal(labels(cut).length, 3)
})

test('填埋动词临时改写时只维持描线，不回跳、提前填土或忽略否定', () => {
  const send = dictation()
  send(survey, 0, 1, true)
  send(site, 2500, 2, true)
  const trace = send('有五条河涌基本给填', 3100, 3)
  assert.equal(trace.accent.action, 'trace')
  assert.equal(send('有五条河涌基本的填埋', 3600, 3), trace)
  assert.equal(trace.paint.water, 'intact')
  assert.equal(send('有五条河涌基本给填埋上面有大概', 4000, 3).paint.water, 'damaged')
  assert.equal(send('不对，五条河涌并没有填埋', 4700, 3), null)
})

test('长句分人期间保留反复听到的河涌，草稿不能替下一句确认地点', () => {
  const send = dictation()
  const water = '当时是有八条原生态的河涌'
  const first = send(water, 9290, 1)
  assert.ok(first.until < 20652)
  const waiting = send(water + '大概一千多亩的红水', 11606, 1)
  assert.ok(waiting.until > 20652)
  assert.deepEqual(labels(waiting), ['8条原生态河涌'])
  assert.notEqual(send(site, 19000, 2)?.phase, 'damage')
  assert.equal(send('不对，数据作废', 20100, 3), null)
})

test('听写在河涌和红树之间断句，保留同一次调查的两行并从末句开始等待下一项', () => {
  const send = dictation()
  const river = '当时是有八条原生态的河涌'
  const forest = '大概一千多亩的红树上面生态价值挺好的'
  send(river, 0, 1, true)
  assert.deepEqual(labels(send(forest, 4650, 2, true)), ['8条原生态河涌', '大概1000多亩红树'])
  assert.equal(send(site, 13600, 3).accent.action, 'grade')
  const another = dictation()
  another(river, 0, 1, true)
  another('我们还看了另一个项目', 900, 2, true)
  assert.equal(another(forest, 2000, 3, true), null)
})

test('下一项面积说到「上面有大概」时，已讲完的岸地和水道不退回调查图', () => {
  const send = dictation()
  send(survey, 0, 1, true)
  send('可是去到2017年的时候变成这样', 2200, 2, true)
  const original = send(fill, 8200, 3)
  for (const tail of ['上面有', '上面有大概', '，上面有大概。', '上面有大概七', '上面有大概七百亩的红树']) {
    const incoming = send(fill + tail, 8900, 3)
    assert.equal(incoming.phase, 'damage', tail)
    assert.equal(incoming.paint.water, 'damaged')
    assert.equal(incoming.paint.trees, 'intact')
    assert.deepEqual(labels(incoming), labels(original))
  }
  assert.equal(send(both, 10000, 3, true).paint.trees, 'damaged')
  assert.equal(send('不对，上面没有红树', 10900, 4), null)
  assert.equal(dictation()('有五条河涌大概被填埋了', 5, 1), null)
})

test('未有公开图时，先调查河涌与红树，跨过一个日期再按发言推进三层', () => {
  const send = dictation()
  const first = send(survey, 0, 1, true)
  assert.deepEqual(labels(first), ['8条原生态河涌', '大概1000多亩红树'])
  assert.equal(send('可是到了二〇一七年', 3100, 2, true), first)
  assert.equal(send(site, 8800, 3).accent.layers, 'site')
  const previous = initialStory('wetland')
  const draft = send(fill, 13000, 3, false, previous)
  assert.equal(draft.paint.water, 'damaged')
  assert.equal(draft.paint.trees, 'intact')
  const damage = send(both, 16200, 3, true, previous)
  assert.deepEqual(labels(damage), ['岸地大致被推平', '5条河涌基本被填埋', '大概700亩红树被砍伐'])
  assert.deepEqual(
    ['site', 'water', 'trees'].map((p) => damage.paint[p]),
    Array(3).fill('damaged'),
  )
  assert.equal(wetlandCaughtUp(damage, previous), false)
  assert.equal(wetlandCaughtUp(damage, { ...damage.paint, site: 'intact' }), false)
  assert.equal(wetlandCaughtUp(damage, damage.paint), true)
  assert.equal(send('还没有做环境影响频道', 27000, 4), damage)
  assert.equal(send('这项工程没有做环境影响评估', 28100, 4, true, previous), damage)
  assert.equal(send('不对，湿地没有被推平', 28500, 5, true), null)
})

test('单独讲承诺时保持完好，只在听到完整对象后标面积，数字不随转写格式来回切换', () => {
  const send = dictation()
  const river = send(keep, 0, 1, true)
  assert.equal(river.paint.plan, 'keep')
  assert.equal(wetlandCaughtUp(river, river.paint), false)
  const partial = send(trees, 1300, 2)
  assert.deepEqual(labels(partial), labels(send(trees.replace('三百', '300'), 2200, 2)))
  // In continuous speech the recognizer renews the visible clause.
  send(trees + '而且最重要就是他们答应', 5100, 2)
  const unfinished = send(plan, 8400, 2)
  assert.equal(unfinished.paint.plan, 'plant')
  assert.deepEqual(labels(unfinished), ['拟原地保留3条河涌', '拟保留300多亩红树', '承诺重建后补种'])
  assert.equal(wetlandCaughtUp(unfinished, unfinished.paint), false)
  assert.deepEqual(labels(send(plan + '红', 9400, 2)), labels(unfinished))
  const final = send(plan + '红树', 10600, 2, true)
  assert.equal(labels(final).at(-1), '承诺重建后补种700亩红树')
  assert.equal(final.paint.trees, 'intact')
  assert.equal(final.paint.water, 'intact')
  assert.equal(wetlandCaughtUp(final, { ...final.paint, plan: 'keep' }), false)
  assert.equal(wetlandCaughtUp(final, final.paint), true)
  assert.equal(send('回到东山口这个案例', 16900, 3), null)
})

test('过期草稿不能把上一轮的数量带入一个更晚的新动作', () => {
  const send = dictation()
  send(keep, 0, 1, true)
  send(trees, 1200, 2)
  const late = send(plan, 12000, 3)
  assert.ok(!labels(late).some((label) => label.includes('3条河涌')))
})

test('独立早期插画不能覆盖已发布的湿地、借用丢失的前文或携带私有字符串', () => {
  const send = dictation()
  assert.equal(send(keep, 0, 1, false, initialStory('wetland')), null)
  assert.equal(send('假如' + both, 80, 1), null)
  assert.equal(send(both, 155, 1, false, null, { clipped: true }), null)
  assert.equal(send(site, 200, 2), null)
  assert.equal(send('小明的报告说的是' + survey, 250, 3, true), null)
  const frame = send('我叫小明。' + survey, 300, 4, true)
  assert.ok(frame)
  assert.ok(!JSON.stringify(frame).includes('小明'))
  assert.equal(send('', 400, 4, false, null, { clear: true }), null)
  assert.equal(send(site, 500, 5), null)
})

test('不要从未确认的临时名词、新地点、超时的背景或上一句假设推断动作', () => {
  const send = dictation()
  assert.ok(send(survey, 100, 1))
  assert.equal(send('刚刚说的是河涌旁的露天停车场', 300, 1), null)
  assert.equal(send(site, 500, 2), null)
  send(survey, 900, 3, true)
  assert.equal(send(site, 15000, 4), null)
  send('假如', 15100, 5, true)
  assert.equal(send(both, 16100, 6), null)
  send(survey, 18000, 7, true)
  assert.equal(send('另一个地方，' + site, 19900, 8), null)
})

test('公开节点按先后衔接三项受损，不借用下一条的红树来判定上一条', () => {
  const items = [
    { id: 'grade', text: '五条河涌被填平，地势已推平', cue: 10 },
    { id: 'trees', text: '七百亩红树遭砍伐，生态严重受损', cue: 10 },
  ]
  const stories = storiesFor({ engineVersion: 2, branches: [{ label: '生态破坏', groups: [{ items }] }] })
  assert.equal(stories.get('grade').water, 'damaged')
  assert.equal(stories.get('grade').site, 'damaged')
  assert.equal(stories.get('grade').trees, 'intact')
  assert.ok(['water', 'trees', 'site'].every((part) => stories.get('trees')[part] === 'damaged'))
})

test('实听的无时间码条目只在本组列举，调查后的日期保留底图', () => {
  const groups = [
    {
      label: '生态价值',
      items: [
        { id: 'trees', text: '红树上面生态价值挺好的' },
        { id: 'date', text: '去到2017年的时候变成这样' },
      ],
    },
    { label: '城市', items: [{ id: 'other', text: '去到2023年的时候变成这样' }] },
    {
      label: '生态破坏',
      items: [
        { id: 'grade', text: '五条河涌被填平，地势已推平' },
        { id: 'cut', text: '七百亩红树遭砍伐，生态严重受损' },
      ],
    },
  ]
  const index = storiesFor({ engineVersion: 2, branches: [{ id: 'example', groups }] })
  assert.equal(index.get('date')?.phase, 'intact')
  assert.equal(index.has('other'), false)
  assert.deepEqual(index.get('cut').rows, ['grade', 'cut'])
})

function publicShore() {
  const groups = [
    ['生态破坏', ['五条河涌被填平，地势已推平', '七百亩红树遭砍伐，生态严重受损']],
    ['环境评估', ['推平土地无环境影响评估']],
    ['河涌保护', ['沿岸有300多亩的红树还行']],
    ['批文', ['后来政策发生变化']],
    ['保留与补种', ['三条河涌原地保留', '承诺重建后补种700亩红树']],
  ]
  const storyOrder = []
  const branches = groups.map(([label, texts], b) => ({
    id: 'b' + b,
    label,
    groups: [
      {
        items: texts.map((text) => {
          const id = 'p' + storyOrder.length
          storyOrder.push(id)
          return { id, text }
        }),
      },
    ],
  }))
  return { engineVersion: 2, branches: branches.reverse(), storyOrder }
}

test('整讲实听把同地的留存与重建承诺画在已受损的岸上，分支重排不影响前后顺序', () => {
  const graph = publicShore()
  const stories = storiesFor(graph)
  assert.equal(stories.get('p0').trees, 'intact')
  assert.equal(stories.get('p3').signal, 'survivor')
  assert.equal(stories.get('p3').trees, 'damaged')
  assert.equal(stories.get('p6').plan, 'plant')
  assert.equal(stories.get('p6').water, 'damaged')
  assert.equal(stories.get('p3').artKey, stories.get('p1').key)
  assert.equal(stories.get('p6').artKey, stories.get('p1').key)
  assert.notEqual(stories.get('p3').key, stories.get('p1').key)
  const source = { kind: 'note', label: '大概七百亩红树被砍伐' }
  assert.equal(storyNode(source, stories.get('p1')).label, '大概700亩红树被砍伐')
  assert.equal(source.label, '大概七百亩红树被砍伐')
  assert.equal(wetlandLabel('一两亩红树、两三条河涌'), '一两亩红树、两三条河涌')
  const background = wetlandBackdrop(stories)
  assert.equal(background.area, '700')
  const state = wetlandCue()
  const frame = state.update({ text: keep, serial: 1, final: true, expires: 2350 }, null, 0, background)
  assert.equal(frame.paint.trees, 'damaged')
  const next = state.update(
    { text: plan + '红树', serial: 2, final: true, expires: 3100 },
    null,
    500,
    background,
  )
  assert.equal(next.paint.trees, 'damaged')
  assert.ok(wetlandCaughtUp(next, stories.get('p6')))
  graph.branches.at(-1).groups[0].items[1].withdrawn = true
  const revised = storiesFor(graph)
  assert.equal(revised.get('p6').trees, 'intact')
  assert.equal(revised.get('p6').artKey, undefined)
  assert.equal(state.revalidate(wetlandBackdrop(revised)), null)
})

test('发布普遍性保护政策时只读年份和机构，后续原地补种仍继承受损地貌', () => {
  const graph = publicShore()
  const point = graph.branches[1].groups[0].items[0]
  point.text = '2018年国务院发文加强滨海湿地保护'
  const states = storiesFor(graph)
  assert.equal(states.has(point.id), false)
  assert.equal(states.get('p6').trees, 'damaged')
  const say = dictation()
  assert.equal(say('2018年的时候国务院已经出了一个文件就会加强对滨海湿地的保护', 1, 1), null)
})

test('比较两种保护工作不出现完好湿地，具体调查或恢复仍能画出', () => {
  for (const text of [
    '其实为什么我们做滨海湿地的保护',
    '滨海湿地的保护跟历史旧城区保护有点类似',
    '湿地保护和旧城保护有什么共同点？',
    '我们讨论沿海湿地保护。',
  ]) {
    const graph = publicShore()
    const point = graph.branches[1].groups[0].items[0]
    point.text = text
    const states = storiesFor(graph)
    assert.equal(states.has(point.id), false, text)
    assert.equal(states.get('p6').trees, 'damaged')
    assert.equal(dictation()(text, 1, 1), null, text)
  }
  for (const text of ['湿地保护区有八条原生态河涌', '这里的滨海湿地已经恢复了。']) {
    const graph = publicShore()
    const point = graph.branches[1].groups[0].items[0]
    point.text = text
    assert.equal(storiesFor(graph).get(point.id)?.subject, 'wetland', text)
  }
})

test('换地点、不同面积、缺失或尚未发布的前文不补画砍伐', () => {
  for (const alter of [
    (g) => {
      g.branches[1].groups[0].items[0].text = '换个地方看看另一片湿地'
    },
    (g) => {
      g.branches[0].groups[0].items[1].text = '承诺重建后补种800亩红树'
    },
    (g) => {
      g.branches.at(-1).private = true
    },
    (g) => {
      delete g.storyOrder
    },
    (g) => {
      g.storyOrder.reverse()
    },
  ]) {
    const graph = publicShore()
    alter(graph)
    assert.equal(storiesFor(graph).get('p6').trees, 'intact')
  }
})

const firstPromise =
  '他们口头承诺三条河涌原地保留两岸的300多亩红树也会保留下来而且最重要就是他们答应之后这个地方重建完以后'
const lastPromise = '会补种七百亩红树'
test('第二句补种动词短暂听错时，不撤掉前两行或提前画计划旗', () => {
  const index = storiesFor(publicShore())
  const shore = wetlandBackdrop(index)
  const state = wetlandCue()
  const first = ['拟原地保留3条河涌', '拟保留300多亩红树']
  const start = firstPromise.slice(firstPromise.indexOf('两岸'))
  const post = (text, time, final = false) =>
    state.update({ text, serial: 2, final, expires: time + (final ? 2350 : 5500) }, index.get('p4'), time, shore)
  state.update({ text: keep, serial: 1, final: true, expires: 2550 }, null, 200, shore)
  assert.deepEqual(labels(post(start, 6700)), first)
  const ambiguous = post(start + '就会补重700亩红树', 7440)
  assert.deepEqual(labels(ambiguous), first)
  assert.equal(ambiguous.paint.plan, 'keep')
  assert.equal(ambiguous.paint.trees, 'damaged')
  const resolved = post(start + '就会补种700亩红树', 8350)
  assert.deepEqual(labels(resolved), [...first, '承诺重建后补种700亩红树'])
  assert.equal(resolved.paint.plan, 'plant')
  assert.equal(post(start + '不会补种700亩红树', 8650), null)
})

test('实听中承诺被拆成两句，留住树桩，保留与补种在一张卡上接完', () => {
  const index = storiesFor(publicShore())
  const shore = wetlandBackdrop(index)
  const state = wetlandCue()
  const say = (serial, text, final = false) =>
    state.update({ text, serial, final, expires: serial * 1500 + 2350 }, null, serial * 1500, shore)
  assert.equal(say(1, '他们口头承诺三条河涌'), null)
  const river = say(1, keep)
  assert.equal(river.paint.trees, 'damaged')
  assert.equal(river.paint.water, 'damaged')
  assert.deepEqual(labels(say(1, firstPromise, true)), ['拟原地保留3条河涌', '拟保留300多亩红树'])
  const next = say(2, lastPromise, true)
  assert.deepEqual(labels(next), ['拟原地保留3条河涌', '拟保留300多亩红树', '承诺重建后补种700亩红树'])
  assert.equal(next.paint.plan, 'plant')
  assert.equal(next.paint.trees, 'damaged')
  assert.equal(wetlandCaughtUp(next, index.get('p6')), true)
})

test('承诺没有跨过改口、假设、另一个地点和中间话题', () => {
  for (const follow of [
    '不会补种七百亩红树',
    '不对，取消补种七百亩红树',
    '会补种七百亩红树吗？',
    '另一个项目会补种七百亩红树',
  ]) {
    const send = dictation()
    send(firstPromise, 0, 1, true)
    assert.notEqual(send(follow, 1500, 2, true)?.accent.action, 'plant', follow)
  }
  const send = dictation()
  send(firstPromise, 0, 1, true)
  send('我们去查一下文件', 1500, 2, true)
  assert.notEqual(send(lastPromise, 2300, 3, true)?.accent.action, 'plant')
  assert.notEqual(send(lastPromise, 14500, 4, true)?.accent.action, 'plant')
})

test('实听中先标出还活着的河涌，再描亮沿岸留存的红树，材料不足时不推定幸存面积', () => {
  const index = storiesFor(publicShore())
  const shore = wetlandBackdrop(index)
  const state = wetlandCue()
  const line = '发现还是剩下一点点东西可以保护的上面还有三条原生态的河涌还活着'
  const speak = (text, final = false) =>
    state.update({ text, serial: 1, final, expires: 3500 }, null, 0, shore)
  const water = speak(line)
  assert.equal(water.paint.water, 'damaged')
  assert.deepEqual(labels(water), ['3条河涌仍在'])
  const trees = speak(line + '然后沿岸有300多亩的红树也还行', true)
  assert.deepEqual(labels(trees), ['3条河涌仍在', '300多亩红树仍在'])
  assert.equal(trees.paint.signal, 'survivor')
  assert.equal(trees.paint.trees, 'damaged')
  assert.ok(wetlandCaughtUp(trees, index.get('p3')))
  state.clear()
  for (const text of [
    '沿岸有300多亩的红树里只有一小部分还活着',
    '如果沿岸有300多亩的红树也还行',
    line + '吗？',
  ]) {
    assert.equal(speak(text), null)
  }
})

test('回访中的原生态数量、重复听写和报告过渡均不会重画完整树林', () => {
  const shore = wetlandBackdrop(storiesFor(publicShore()))
  const state = wetlandCue()
  const say = (text, serial = 1, final = false) =>
    state.update({ text, serial, final, expires: 5500 }, null, 1000, shore)
  const line = '发现还是剩下一点点东西可以保护的。上面还有三条原生态的河涌'
  assert.equal(say(line + '。'), null)
  const water = line + '还活着'
  for (const suffix of ['', '沿岸有三条原生态的河涌', '然后沿岸有300多亩']) {
    const frame = say(water + suffix)
    assert.deepEqual(labels(frame), ['3条河涌仍在'])
    assert.equal(frame.paint.trees, 'damaged')
    assert.equal(frame.origin, shore.key)
  }
  const confirmed = say(water + '沿岸有300多亩的红树也还行', 1, true)
  assert.equal(say('规划上面的问题整理成一个研究报告。这跟规划上面的问题是一种不同的。', 2), confirmed)
  assert.equal(say('我说错了，研究报告与现场情况是不同的。', 2), null)
  assert.equal(say('当时上面还有八条原生态的河涌', 3).phase, 'survey')
})
