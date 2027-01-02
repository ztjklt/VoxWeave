import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { illustrationCue, spreadDrawing } from '../src/pen/library.js'
import { motionFocus } from '../src/motionScore.js'
import { stagePerformances } from '../src/motion/score.js'
import { pictureFor } from '../src/motion/album.js'

function display(graph) {
  const original = structuredClone(graph)
  const world = layoutField(stabilizeField(graph), { simpleMotion: true })
  assert.deepEqual(graph, original)
  const node = world.byId.get(graph.activeId)
  const shot = motionFocus(world)
  if (node?.penKey) {
    assert.ok(node.label.includes(node.penWord))
    assert.equal(illustrationCue(node)?.id, node.penKey)
    assert.equal(shot?.parts?.join(''), node.label)
  }
  return { node, shot, art: node?.penKey || spreadDrawing(node?.performance)?.[0] || node?.performance?.picture }
}

function final(text) {
  const stream = streamProjector('whisper-speakers')
  const { graph } = stream.advance({ final: text, at: 0, to: 3, time: 3400, speaker: 1 })
  return display(graph)
}

const point = (text, more) => ({ id: 'p', role: 'claim', text, ...more })
function page(item, { before, after, mode = 'auto', edit } = {}) {
  const items = [before && point(before, {id:'a'}), item, after && point(after, {id:'c'})].filter(Boolean)
  const graph = { id: 'g', theme: 'ink', sceneMode: mode, engineVersion: 2, activeId: 'p',
    narrated: true, reactions: true, title: '', links: [],
    branches: [{ id: 'b', label: '片段 1', groups: [{ id: 'group', label: '', items }] }] }
  stagePerformances(graph, items.map(p => p.id))
  edit?.(graph.branches[0].groups[0].items.find(p=>p.id === item.id), graph)
  return display(graph)
}

test('同一短句先物后景、先景后物，两种词序都以具体对象为主', () => {
  for (const [s, id] of [
    ['小提琴放在教室里。', 'violin'],
    ['花瓣上落着一只蝴蝶。', 'swallowtail'],
    ['餐桌上放着一个闹钟。', 'clock'],
  ]) {
    assert.equal(final(s).art, id, s)
    for (const mode of ['auto', 'talk']) assert.equal(page(point(s), {mode}).art, id, s)
  }
})

test('同条问答的已发生动作，只画完整答句明说的物品', () => {
  for (const [s, id] of [
    ['你问我拿了什么？我拿了一支钢笔。', 'writing'],
    ['你看到什么？我看到了一只松鼠。', 'acornSquirrel'],
    ['刚才我拿了什么？我拿出了一块磁铁。', 'magnet'],
    ['这是什么？这是一架天平。', 'scales'],
  ]) {
    const {node, art, shot} = final(s)
    assert.equal(art, id, s)
    assert.ok(node.label.includes(s.split('？')[1].slice(0,-1)))
    assert.equal(shot.anchor, -1)
    assert.equal(page(point(s)).art, id, s)
    assert.equal(pictureFor(s), undefined)
  }
})

test('疑问、转述、否定、未发生、纠正或证据限制不能启用问后手绘', () => {
  for (const text of [
    '我拿了什么？拿一支钢笔。','你拿了什么？请拿一支钢笔。','我拿了什么？我想拿一支钢笔。',
    '难道我会忘吗？我拿了一支钢笔。','他问我拿了什么？我拿了一支钢笔。',
    '我拿了什么？我没拿钢笔。','我拿了什么？我拿了一支钢笔吗？',
    '如果我拿了什么？我拿了一支钢笔。','我拿了什么？我可能拿了一支钢笔。',
    '我拿了什么？我拿了一支钢笔，不对，是别的。','更正一下。我拿了什么？我拿了一支钢笔。',
    '我拿了什么？我拿了一支钢笔。撤回。','我拿了什么？我拿了一支钢笔。不要展示。',
    '我拿了什么？她说我拿了一支钢笔。','我拿了什么？我拿了一支钢笔的模型。',
    '我拿了什么？我拿了钢笔和闹钟。','我拿了什么？我拿了一支钢笔。只给自己看。',
    '钢笔在哪里？我拿了别的东西。','我拿了什么？我拿了一支钢笔的照片。',
  ]) assert.equal(page(point(text)).node?.penKey, undefined, text)
})

test('前后更正、缩短的摘录、手选图和未授权内容均保持原边界', () => {
  const text = '我拿了什么？我拿了一支钢笔。'
  const claim = '我拿了一支钢笔'
  const deny = p => assert.equal(page(p).node?.penKey, undefined, JSON.stringify(p))
  // These two flags are recomputed by stagePerformances from the current
  // public context. Also exercise the actual guarded card after projection.
  for (const flag of ['paperProof','paperSober'])
    assert.equal(page(point(text), {edit: n => { n[flag] = true }}).node?.penKey, undefined)
  for (const field of ['manual','manualPhoto','locked','edited','withdrawn','private','partial','draft',
    'speakerReview','paperQuiet','live','provisional','dictatedName','hasNotes'])
    deny(point(text,{[field]:true}))
  for (const extra of [{role:'question'},{allowArt:false},{final:false},{image:'provided'},{artSlot:{}},
    {replyTo:'other'}, {source:'other'}, {sceneLabel:'问答'}, {detail:'他说，'+text}, {detail:text+'说错了。'}])
    deny(point(text,extra))
  deny(point('一支钢笔',{detail:text}))
  deny(point(claim,{detail:'你没拿什么？'+claim+'。'}))
  for (const side of ['before','after']) {
    const conflict = {[side]:'刚才说错了，这句撤回。'}
    assert.equal(page(point(text), conflict).node?.penKey, undefined)
    assert.notEqual(page(point('小提琴放在教室里。'), conflict).node?.penKey, 'violin')
  }
})

test('短处所、第一人称放置、口头省略与跨句停顿不靠题材词表', () => {
  for (const [s,id] of [
    ['猫咪在餐桌上。','cat'], ['我把小提琴放在教室里了。','violin'],
    ['我看到了一只蜻蜓落在花瓣上。','rippleWings'],
    ['拿了什么？我拿了一块磁铁。','magnet'],
    ['手里拿着什么？我手里拿着一台相机。','camera'],
    ['我看见什么了？我看见一只麻雀。','sparrow'],
  ]) assert.equal(final(s).art,id,s)
  for (const s of [
    '你问你看见什么？我看见了蝴蝶。','你想拿什么？我想拿一台相机。',
    '你拿了什么？我打算拿一台相机。','我拿了什么？我拿到的是相机说明书。',
  ]) assert.equal(final(s).node?.penKey,undefined,s)
})

test('送到手绘前保留原手选、图源、题图、已指派画面和改口保护', () => {
  const sentence = '小提琴放在教室里。'
  for (const s of ['请把小提琴放在教室里。','要不要把小提琴放在教室里？','小提琴没有放在教室里。',
    '如果小提琴放在教室里。','别人说小提琴放在教室里。','明天我把小提琴放在教室里。'])
    assert.notEqual(final(s).node?.penKey,'violin',s)
  for (const more of [
    {manual:true}, {manualPhoto:true}, {locked:true}, {paperProof:true}, {source:'item'},
    {visualLabel:'主题'}, {sceneLabel:'片头'}, {actorId:'a'}, {artSlot:{state:'pending'}},
    {performance:undefined, image:'assigned', manualPhoto:true},
  ]) {
    const {node} = page(point(sentence),{edit:n=>Object.assign(n,more)})
    assert.notEqual(node.penKey,'violin',JSON.stringify(more))
    if (more.image) assert.equal(node.image,more.image)
  }
  for (const extra of [{cover:true},{manual:true},{live:true},{locked:true},{action:'revise'},{owner:'other'},
    {id:'other'},{source:'不同的原文'},{word:'别的物品'}]) {
    const {node} = page(point(sentence),{edit:n=>Object.assign(n.performance,extra)})
    assert.notEqual(node.penKey,'violin',JSON.stringify(extra))
  }
  for (const line of ['下面是他讲的原话。','我刚才说反了。','别拿这段配图。'])
    assert.equal(page(point('这是什么？这是一架天平。'),{before:line}).node.penKey,undefined,line)
})

test('问答只在同条完整公开引文中生效，换人、撤下和重新投影均不沿用旧图', () => {
  const prompt = '你问我买了什么？', answer = '我买了一台相机。'
  const p = point(prompt, {role:'question', detail:prompt + answer})
  const shown = page(p).node
  assert.deepEqual([shown.text,shown.role,shown.label,shown.penKey], [prompt,'question',prompt+answer,'camera'])
  assert.equal(illustrationCue({...shown,label:prompt}), undefined)
  for (const change of [
    {detail:undefined}, {detail:''}, {detail:prompt+'我还没买相机。'}, {detail:prompt+'我买了一部手机。'},
    {detail:'他说，'+prompt+answer}, {private:true}, {withdrawn:true},
    {image:'supplied'}, {artSlot:{state:'pending'}}, {credit:'source'}, {approved:true},
  ]) assert.equal(illustrationCue({...shown,...change}), undefined, JSON.stringify(change))
  const hidden = page({...p, withdrawn:true}).node
  assert.equal(hidden.penKey,undefined)
  assert.equal(hidden.label,prompt)
  const split = page(point(prompt,{role:'question',speaker:'甲'}),{after:answer,edit:(_,g)=>{
    g.branches[0].groups[0].items[1].speaker='乙'
  }}).node
  assert.equal(split.label,prompt)
  assert.equal(split.penKey,undefined)
  for (const side of ['before','after']) {
    const {node} = page({...p},{edit:(_,g)=>{
      const other = {id:'adjacent',label:side==='after'?'片段 2':'片段 1',
        groups:[{id:'more',label:'',items:[point('刚才说错了，先撤下。',{id:'x'})]}]}
      if(side==='before') {
        g.branches[0].label='片段 2'
        g.branches.unshift(other)
      } else g.branches.push(other)
    }})
    assert.equal(node.penKey,undefined)
    assert.equal(node.label,prompt)
  }
})

test('前后句可阻止新增手绘，复查图章也不能将否决或过期的答句重新放行', () => {
  const text = '这是什么？这是一架天平。'
  for (const [side,line] of [
    ['before','假设一下。'], ['before','下面是别人讲的。'], ['before','别公开下面这句。'],
    ['after','上一句不算。'], ['after','这句仅供内部使用。'], ['after','其实是另一件。'],
    ['after','刚才那句是假的。'], ['after','刚才说错了。'],
  ]) {
    const context = {[side]:line}
    const {node} = page(point(text),context)
    assert.equal(node.penKey, undefined, line)
    assert.equal(illustrationCue(node), undefined, line)
    assert.notEqual(page(point('小提琴放在教室里。'),context).node.penKey, 'violin', line)
  }
  const {node} = page(point(text),{before:'我们到展厅了。',after:'现在开始参观。'})
  assert.equal(node.penKey,'scales')
  const changed = '这是什么？这是一台相机。'
  assert.equal(illustrationCue({...node, text:changed, label:changed, detail:changed}),undefined)
})

test('连续定稿的短改口未单独成卡时，也能否决手绘，停顿和撤回各走原路径', () => {
  function project(lines) {
    const stream = streamProjector('whisper-speakers')
    let graph
    for (const [i, final] of lines.entries())
      graph = stream.advance({final, speaker:1, at:i*4, to:i*4+3, time:i*4000+3300}).graph
    // Replay must not need access to the source journal or an earlier view.
    const copy = JSON.parse(JSON.stringify(graph))
    const world = layoutField(stabilizeField(copy), {simpleMotion:true})
    const nodes = copy.branches.flatMap(b=>b.groups.flatMap(g=>g.items.map(p=>world.byId.get(p.id))))
    return {nodes, keys:nodes.map(n=>n.penKey).filter(Boolean), json:JSON.stringify(copy.branches)}
  }
  for (const [line,key] of [
    ['你问我买了什么？我买了一台相机。','camera'], ['小提琴放在教室里。','violin'],
  ]) {
    for (const position of [0,1]) {
      const pair = other => position ? [line,other] : [other,line]
      assert.deepEqual(project(pair('嗯。')).keys,[key])
      const correction = '刚才说错了，撤回。'
      const held = project(pair(correction))
      assert.deepEqual(held.keys,[],line)
      assert.equal(held.json.includes('说错'),false)
      assert.equal(held.nodes.some(n=>n.role==='question' && n.label!==n.text),false)
    }
    assert.deepEqual(project([line,'不对，是另一件。']).keys,[])
    assert.equal(project([line,'上一句撤回。']).nodes.length,0)
  }
})
