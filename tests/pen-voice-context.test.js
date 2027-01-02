import test from 'node:test'
import assert from 'node:assert/strict'
import { layoutField } from '../src/fieldLayout.js'
import { stagePerformances } from '../src/motion/score.js'
import { illustrationCue, penCatalog, playfulInk, prefersSubject, spreadDrawing } from '../src/pen/library.js'
import { contextGuards, seriousPoint } from '../src/pen/intent.js'

const cue = (label, extra = {}) => illustrationCue({
  id:'a', role:'claim', kind:'note', panel:true, w:640, label, ...extra,
})?.id
function excerpts(...lines) {
  return {
    narrated:true, theme:'ink', sceneMode:'auto', engineVersion:2, reactions:true,
    activeId:'p'+(lines.length-1), links:[],
    branches:lines.map((text,i) => ({
      id:'b'+i, label:'片段 '+(i+1),
      groups:[{ id:'g'+i, label:'', items:[{ id:'p'+i, role:'claim', text }] }],
    })),
  }
}
function lastPoint(graph) {
  stagePerformances(graph, graph.branches.map((_,i) => 'p'+i))
  return layoutField(graph, {simpleMotion:true, scenes:true}).byId.get(graph.activeId)
}

test('speaker asides stay available, but reported voices and medical or legal context veto comedy', () => {
  for (const [text, id] of [
    ['哈哈，我又靠咖啡续命。','coffeeIV'], ['嘿嘿，我被床封印。','bedlock'],
    ['我来前排吃瓜啦！','melonSeat'], ['哈哈，我今天直接躺平。','flatOut'],
    ['我上班摸鱼啦！','fishBreak'], ['哈哈，我原地起飞。','snailJet'],
    ['哈哈，我实在憋不住笑。','heldIt'], ['我把键盘敲冒烟啦！','typingFire'],
  ]) {
    assert.equal(cue(text), id, text)
    assert.equal(cue(text, {reactions:false}), undefined)
    for (const lead of ['家里有人生病。','家属在 ＩＣＵ 门口。','刚刚报案。','不要再开玩笑。'])
      assert.equal(playfulInk(cue(text, {detail:lead+text})), false, lead+text)
  }
  for (const text of ['他最近偷偷带薪摸鱼。','有人留言，前排吃瓜。','班长说自己靠咖啡续命。'])
    assert.equal(cue(text), undefined, text)
  assert.equal(seriousPoint('The curriculum is difficult.'), false)
  assert.equal(cue('这位病人有一把小提琴。'), 'violin')
})

test('a cross-excerpt veto works without a directed shot and is rebuilt after a correction', () => {
  const graph = excerpts('我在发烧。','哈哈，我这个人最会带薪摸鱼。')
  const muted = lastPoint(graph)
  assert.equal(muted.paperQuiet, true)
  assert.equal(muted.penKey, undefined)
  assert.ok(graph.branches.every(b => !b.groups[0].items[0].performance))
  graph.branches[0].groups[0].items[0].text = '我回来了。'
  assert.equal(lastPoint(graph).penKey, 'fishBreak')
  assert.ok(graph.branches.every(b => !b.groups[0].items[0].paperSober))
})

test('negated, hypothetical and quoted transitions cannot end a serious passage or photo sequence', () => {
  const aside = '哈哈，我这个人最会带薪摸鱼。'
  for (const transition of ['不要换话题。','她问，换个话题？','同事提议换个话题。','《说个笑话》是书名。']) {
    const muted = lastPoint(excerpts('我在发烧。',transition,aside))
    assert.equal(muted.paperQuiet, true, transition)
    assert.equal(muted.penKey, undefined)
    assert.equal(lastPoint(excerpts('下面是一组照片。',transition,'这是小提琴。')).paperBlank, true)
  }
  assert.equal(lastPoint(excerpts('我在发烧。','现在我们换个话题。',aside)).penKey, 'fishBreak')
  assert.equal(lastPoint(excerpts('下面是一组照片。','现在我们换个话题。','这是小提琴。')).penKey, 'violin')
  assert.equal(contextGuards([{id:'p',text:'突发重症。',private:true},{id:'q',text:aside}]).size, 0)
  const guards = contextGuards([
    {id:'a',text:'有人受伤。'}, {id:'b',text:'换个话题。',detail:'我们没说要换个话题。'}, {id:'c',text:aside},
  ])
  assert.equal(guards.get('c').paperSober, true)
})

test('a withdrawal vetoes the current subject without claiming a later affirmative mention', () => {
  for (const text of ['先撤下那把小提琴。','暂时不讨论小提琴。','把小提琴拿掉。','并非不考虑小提琴。']) {
    assert.equal(cue(text), undefined, text)
    assert.equal(spreadDrawing({
      id:'a', owner:'a', action:'introduce', kind:'spread', layout:'map',
      source:text, phrase:text, picture:'music', word:'小提琴',
    }), undefined)
    assert.equal(lastPoint(excerpts(text,'这是小提琴。')).penKey, 'violin')
  }
  assert.equal(cue('这架无人机采用隐藏式桨叶。'), 'drone')
  assert.equal(cue('拿掉保护套，手机还很新。'), 'phone')
})

test('attribute, compound and title readings do not silently become live aliases', () => {
  for (const [text,id,noun] of [['熊猫色的围巾','panda','熊猫'],['电池行业的走势','battery','电池'],
    ['开发票务系统','invoice','发票'],['路由器件','router','路由器'],['日历组件的代码','calendar','日历']]) {
    assert.equal(penCatalog.permits(id,noun,noun), true, noun)
    assert.equal(penCatalog.permits(id,text,noun), false, text)
  }
  assert.equal(cue('这是熊猫。'), 'panda')
  assert.equal(cue('看看路由器。'), 'router')
  assert.equal(cue('这把键盘配色不错。'), 'keyboard')
  assert.equal(penCatalog.search('最后一块拼图')[0].entry[0], 'puzzle')
  assert.deepEqual(penCatalog.search('Ｗｉ‑Ｆｉ').map(r => r.entry[0]), ['wifi','router'])
  assert.equal(cue('Wi-Fi。'), undefined)
})

test('foreground predicates keep the demonstrated object ahead of its setting and purpose', () => {
  assert.equal(lastPoint(excerpts('这副耳机适合听音乐。')).penKey, 'headphones')
  assert.equal(lastPoint(excerpts('吉他放在小提琴旁边。')).penKey, 'guitar')
  assert.equal(cue('由里向外逐层铺开。'), undefined)
  assert.equal(cue('从左到右摆着钢琴。'), 'piano')
  assert.equal(cue('同学这两天一早就来前排吃瓜。'), undefined)
  assert.equal(cue('屋内还放着一把旧吉他。'), 'guitar')
  assert.equal(lastPoint(excerpts('耳机留在图书馆了。')).penKey, 'headphones')
  const text = '耳机放在一排柜子上。'
  assert.equal(prefersSubject(illustrationCue({
    id:'z', label:text, kind:'note', role:'claim', panel:true, w:640,
  }), {word:'一排柜子',picture:'room'}, text), false)
})
