import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { stageView } from '../src/editorial.js'
import { stabilizeField, layoutField } from '../src/fieldLayout.js'
import { motionFocus, motionPoint, soloName } from '../src/motionScore.js'
import { nameBoundary } from '../src/spokenExcerpt.js'
import { currentNameReview, nameReviews, reviewTargets, reviewDraft } from '../src/nameReview.js'
import { dictatedLabel, typedNameChange } from '../src/namingOrigin.js'
import { correctionPatch, correctionUndo } from '../src/corrections.js'

function live(text) {
  const p = streamProjector('whisper-speakers')
  p.advance({ time: 4200, at: 0, to: 4.2, final: text, speaker: 1 })
  return p.session()
}
function read(s, simpleMotion = true) {
  const shadow = createShadow(s.id, () => 0)
  shadow.sync(s.records)
  const graph = projectStage(stageView(s), shadow).graph
  const world = layoutField(stabilizeField(graph), { simpleMotion })
  const focus = motionFocus(world)
  const item = graph.branches?.[0]?.groups[0]?.items[0]
  const hit = nameReviews(s, graph).get(s.records[0])
  return { graph, item, hit, world, focus }
}

const cases = [
  ['我们为新作品取名叫琉璃叠影。', '琉璃叠影'],
  ['这台设备的名字是天青。', '天青'],
  ['这款软件的名字是Laminar 3', 'Laminar 3'],
  ['这套工艺起名叫𠮷光！', '𠮷光'],
  ['我们推出新系统，名字是秋岸。', '秋岸'],
  ['我们为这套装置起名为清露。', '清露'],
  ['我给这个地方想了个名字，叫鹿鸣！', '鹿鸣'],
  ['这台机器起名叫林渚', '林渚'],
]
for (const [text, name] of cases) {
  test('命名原话保留动词，画面提示字形待核，校字仅选中原行名称 ' + text, () => {
    const s = live(text)
    const row = s.records[0]
    assert.equal(row.text, text)
    assert.equal(s.outline[0].label, name)
    const { item, graph, hit, focus, world } = read(s)
    assert.equal(item.dictatedName, true)
    assert.ok(text.includes(item.text))
    if (item.text === text) assert.equal(item.detail, undefined)
    assert.equal(focus?.naming?.heard, true)
    assert.equal(focus.naming.dictated, true)
    assert.equal(focus.naming.label, name)
    assert.ok(focus.naming.phrase?.endsWith(name) && focus.naming.phrase !== name)
    assert.ok(text.includes(focus.naming.phrase))
    assert.ok(!focus.naming.intro || !focus.naming.phrase.includes(focus.naming.intro))
    assert.ok(focus.naming.font >= 28 && focus.naming.font <= 33)
    assert.equal(soloName(world), true)
    assert.equal(hit?.name, name)
    assert.equal(text.slice(...hit.range), name)
    assert.deepEqual(currentNameReview(s, graph, null, hit), hit)
    assert.equal(read(s, false).hit?.name, name)
    assert.equal(JSON.stringify(graph).includes('字形待核'), false)
    const next = '锦色回环'
    const change = correctionPatch(s, { index: 0, text: text.replace(name, next), speaker: row.speaker })
    assert.equal(change.records[0].nameEdited, true)
    assert.equal(change.outline[0].label, next)
    const fixed = read({ ...s, ...change })
    assert.equal(fixed.hit, undefined)
    assert.equal(fixed.item?.dictatedName, undefined)
    assert.ok(!JSON.stringify(fixed.graph).includes(name))
    assert.equal(read({ ...s, ...change, ...correctionUndo(s) }).hit?.name, name)
  })
}

test('动词不能通过回退变成新名的前两个字', () => {
  for (const cue of ['取名叫', '起名叫', '取名叫做', '起名叫作', '取名为', '起名为']) {
    const lead = '我们给这项工艺' + cue
    assert.equal(nameBoundary(lead + '清雨')?.label, '清雨')
    assert.equal(nameBoundary(lead + '清'), null)
  }
})

test('更换说话人、改开头、私人词表或授权听写提示都不能冒充校过字', () => {
  const [text, name] = cases[1]
  const s = live(text)
  const row = s.records[0]
  const hit = read(s).hit
  assert.equal(typedNameChange(row, text.replace('这台', '那台')), false)
  const speaker = correctionPatch(s, { index: 0, text, speaker: '讲解员' })
  assert.equal(speaker.records[0].nameEdited, undefined)
  const hinted = read({ ...s, quickGranted: true, hints: name + '、未公开字表', privateTerms: [name, '未公开字表'] })
  assert.equal(hinted.focus?.naming?.heard, true)
  assert.equal(JSON.stringify(hinted.graph).includes('未公开字表'), false)
  for (const delta of [{ typed: true }, { nameEdited: true }, { imported: true }]) {
    const other = { ...s, records: [{ ...row, ...delta }] }
    const shown = read(other)
    assert.equal(shown.item?.dictatedName, undefined)
    assert.equal(shown.focus?.naming?.heard, undefined)
    assert.equal(shown.hit, undefined)
    assert.equal(currentNameReview(other, hinted.graph, null, hit), undefined)
  }
})

test('无标点的同一原句仍须唯一、公开且可编辑，不能靠标题猜测校字位置', () => {
  const [text, name] = cases.at(-1)
  const s = live(text)
  const row = s.records[0]
  const { graph, item, hit } = read(s)
  assert.equal(hit?.name, name)
  assert.equal(item.detail, undefined)
  assert.equal(nameReviews(s, graph, new Set([row])).size, 0)
  assert.equal(nameReviews({ ...s, records: [row, { ...row }] }, graph).size, 0)
  for (const delta of [{ private: true }, { withdrawn: true }, { hidden: true }, { review: true },
      { captionCheck: true }, { gapReview: true }, { needsReview: true }, { final: false },
      { provisional: true }, { noRecord: true }, { redacted: true }, { revoked: true }]) {
    const other = { ...row, ...delta }
    assert.equal(dictatedLabel(other, text, text, name), false)
    assert.equal(nameReviews({ ...s, records: [other] }, graph).size, 0)
  }
  for (const delta of [{ private: true }, { withdrawn: true }]) {
    const hidden = read({ ...s, records: [{ ...row, ...delta }] })
    assert.equal(JSON.stringify(hidden.graph).includes(name), false)
  }
  const stale = structuredClone(graph)
  delete stale.branches[0].groups[0].items[0].dictatedName
  assert.equal(nameReviews(s, stale).size, 0)
})

test('不放大人名、转述、问句、改口、条件、未完句或后接解释的名称', () => {
  for (const text of ['我给孩子起名叫冬岚。', '我的名字是西禾。', '她说这个项目的名字是水幻。',
    '这个工具的名字是秋桐吗？', '我们可能取名叫蓝河。', '如果这个项目取名叫流莺。',
    '我们没给新作品取名叫双塔。', '这台设备的名字是。', '这台设备的名字是百川，不对，刚才说错了。',
    '这项工艺的名字是晕银，主要用于制作饰品。']) {
    const result = read(live(text))
    assert.equal(result.hit, undefined, text)
    assert.equal(result.focus?.naming?.heard, undefined, text)
  }
})

test('无可信来源、版式或空间不足不单独抬高一个猜测的名称', () => {
  const s = live(cases[1][0])
  const { world } = read(s)
  const n = world.byId.get(world.activeId)
  const p = world.byId.get(n.owner)
  for (const delta of [{ dictatedName: undefined }, { detail: '另外一台设备。' }, { w: 80, h: 45 },
    { composition: 'compare' }, { image: 'data:preview' }, { role: 'question' }, { sceneLabel: '原图' }]) {
    assert.equal(motionPoint({ ...n, ...delta }, p)?.naming, undefined)
  }
})

test('带停顿的“就叫”仍须核对主体，不能靠语气词藏掉人名边界', () => {
  const text = '我们给这个工具想了一个名字，就叫晨线。'
  const s = live(text)
  assert.equal(read(s).hit?.name, '晨线')
  assert.equal(read(s).focus?.naming?.phrase, '就叫晨线')
  for (const other of ['我们给女儿取了个名字，就叫青洲。', '我就叫海宁。', '如果给这个项目起个名字，就叫大江。'])
    assert.equal(read(live(other)).hit, undefined, other)
})

test('命名时自动配图不抢占原句，选定的画、已给图片和待补位置保持原状', () => {
  const s = live('这套算法的名字是新篆。')
  const { graph, item, focus } = read(s)
  assert.ok(item.performance?.picture)
  const draw = (extra, simpleMotion = true) => {
    const g = structuredClone(graph)
    Object.assign(g.branches[0].groups[0].items[0], extra)
    const w = layoutField(stabilizeField(g), { simpleMotion })
    return { node: w.byId.get(w.activeId), plate: motionFocus(w)?.naming }
  }
  assert.equal(focus?.naming?.heard, true)
  assert.equal(draw({}, false).node.performance?.picture, item.performance.picture)
  for (const extra of [{ image:'mock:reference' }, { image:'mock:selected', manualPhoto:true },
    { image:'mock:generated', generated:true }, { artSlot:{ state:'empty' } },
    { performance:{ ...item.performance, manual:true } }]) {
    const { node, plate } = draw(extra)
    assert.equal(plate, undefined)
    assert.equal(node.image, extra.image)
    assert.deepEqual(node.artSlot, extra.artSlot)
    if (extra.performance) assert.equal(node.performance?.manual, true)
  }
})

test('命名请求和愿望不作为已定的命名，计划也可以是被命名的事物', () => {
  for (const text of ['请大家给新产品取名叫海湾。', '计划为这项服务取名叫雪青。', '希望这个模型的名字是竹青。']) {
    const s = live(text)
    assert.equal(s.outline.some(t => t.spokenTopic), false, text)
    assert.equal(read(s).hit, undefined, text)
  }
  assert.equal(read(live('这个计划的名字是彩虹。')).hit?.name, '彩虹')
})

test('手工标题不接管，资料纠音的记录仍未获人工核字', () => {
  const [text, name] = cases[1]
  const s = live(text)
  const authored = { ...s, outline: s.outline.map(t => ({ ...t, spokenTopic: false })) }
  assert.equal(read(authored).focus?.naming?.heard, undefined)
  const corrected = correctionPatch(authored, { index: 0, text: text.replace(name, '知春'), speaker: s.records[0].speaker })
  assert.equal(corrected.outline[0].label, name)
  const adjusted = { ...s, records: s.records.map(r => ({
    ...r, heard: r.text.replace(name, '天晴'), spellings: [{ heard:'天晴', name }],
  })) }
  const { graph, focus } = read(adjusted)
  assert.equal(focus?.naming?.heard, true)
  assert.equal(JSON.stringify(graph).includes('天晴'), false)
})

test('连句或长引子放不下近景也能校字，授权、原始听写和场次改变时不能沿用旧定位', () => {
  const examples = [
    ['灯光暗下来了。给这个工具取名叫晚霞。', '晚霞'],
    ['我们给最近才在东西两座城市同时启动的新项目取名叫红叶。', '红叶'],
    ['这台设备的名字是湖堤', '湖堤'],
  ]
  for (const [text, name] of examples) {
    const session = live(text)
    const row = session.records[0]
    const shadow = createShadow(session.id, () => 0)
    shadow.sync(session.records)
    const projection = projectStage(stageView(session), shadow)
    const hearing = nameReviews(session, projection.graph)
    const inputs = { session, projection, shadow, hearing, epoch: 3 }
    const targets = reviewTargets(inputs)
    const pin = targets.get(row)
    const ready = { idle: true, presenter: true, following: true }
    const draft = reviewDraft(pin, targets, ready)
    assert.ok(draft, text)
    assert.equal(draft.text, text)
    assert.equal(text.slice(...draft.nameRange), name)
    assert.equal(reviewDraft(pin, targets, { ...ready, presenter:false }), undefined)
    for (const delta of [{ epoch:4 }, { hearing:new Map() }, { session:{ ...session, accountPause:true } },
      { projection:{ ...projection, blocked:new Set([0]) } }])
      assert.equal(reviewDraft(pin, reviewTargets({ ...inputs, ...delta }), ready), undefined)
    const restricted = { ...session, records:[{ ...row, heard:'这句不要投屏。' }] }
    assert.equal(nameReviews(restricted, projection.graph).size, 0)
    const privateSource = read(restricted)
    assert.equal(privateSource.hit, undefined)
    assert.equal(JSON.stringify(privateSource.graph).includes(name), false)
    row.heard = '这句不要投屏。'
    assert.equal(reviewDraft(pin, targets, ready), undefined)
  }
})
