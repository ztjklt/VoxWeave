import { test } from 'node:test'
import assert from 'node:assert/strict'
import { contextGuards, seriousPoint, sourceOnly } from '../src/pen/intent.js'
import { collections, penCatalog, playfulInk, illustrationCue, spreadDrawing } from '../src/pen/library.js'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'
const cue = (label,extra={}) => illustrationCue({id:'point',role:'claim',kind:'note',label,text:label,panel:true,w:632,...extra})?.id
const shown = (lead,text,extra={},direction,mode='auto')=>{
  const entries=[{id:'lead',role:'claim',text:lead},{id:'point',role:'claim',text,...extra}]
  const graph={id:'g',title:'',narrated:true,activeId:'point',engineVersion:2,sceneMode:mode,theme:'ink',reactions:true,links:[],
    branches:[{id:'b',label:'片段 1',groups:[{id:'gg',label:'',items:entries}]}]}
  stagePerformances(graph,['lead','point'],direction && new Map([['point',direction]]))
  const raw=graph.branches[0].groups[0].items[1],before=structuredClone(graph)
  const row=layoutField(graph,{simpleMotion:true,scenes:true}).byId.get('point')
  assert.deepEqual(graph,before)
  return {row,raw,selected:row?.penKey||spreadDrawing(row?.performance)?.[0]}
}

// The first pass missed 24/24 serious descriptions and 16/19 explicit
// requests to keep originals. Plain near-neighbours were already quiet
// with respect to the veto, and must retain their ordinary pictures.
const sensitive=[
  '办完亲人的白事，我只好假装淡定。','家中正在办白事。','刚操办完一场白事。',
  '她为长辈守灵。','她去参加追思会。','今天是亲人忌辰。',
  '我们要参加告别式。','明天是父亲的忌日。','这份仲裁书让我当场石化。',
  '单位寄来了劳动仲裁裁决书。','今天我收到了仲裁通知书。','他向公司提交了劳动仲裁申请。',
  '她已申请劳动仲裁。','我们收到了传票。','警察正在调查这起案件。',
  '公安机关正在侦办这宗案件。','办案人员还在调查案情。','这起案件正在侦查中。',
  '警察还在追查那个案子。','警察调查此案。','警察刚接手这起案件。',
  '同事昨天被公司辞退了。','我刚刚被裁了。','昨夜同事被裁，我也紧张到头脑空白。',
]
const ordinary=[
  '法律课堂上讲了仲裁制度。','这是一节普法课。','教材里展示了一份仲裁书样本。',
  '我们学习仲裁书的格式。','这套文书模板包括劳动仲裁申请书。','书中列举了典型仲裁案例。',
  '老师介绍如何申请劳动仲裁。','今天模拟警察调查案件。','老师让大家扮演办案人员调查案件。',
  '在法律课上讨论警察调查案件的程序。','这份仲裁书范本的格式要更新。','警察今天来学校教我们画画。',
  '警察在调查同学们喜欢的运动。','警察正在调查居民需求。','研究调查方案。',
  '我终于弄明白事情的经过。','他是个明白事理的人。','同学在学剪裁。',
  '我的照片被裁掉了。','这段视频被裁剪过。','我已被裁判选中。',
  '他学会了处理照片。','这是一本书的书名。','大家在讨论现场拍的照片。',
  '我和同事一起画画。',
]
const originalRequests=[
  '请保留这组原始照片。','请把这些原片保留下来。','这份原件请保留。',
  '原图先不要替换。','请让我直接用原图。','请保留原件。',
  '请留着现场实拍的照片。','这几张原始图片请先留下。','请直接沿用这张原图。',
  '下面保留拍摄原片。','请保留这几张照片。','麻烦把原始视频保留好。',
  '这张照片就用原件。','这些原始影像原样保留。','请原样保留刚才的现场照片。',
  '请把这几张原图保留。','这组原片不要换成插画。','本场请保留这些原始图像。',
  '原 件 请 保 留。',
]
const photoDiscussion=[
  '这本书讨论原片的保存方法。','掌握怎样保留原件很重要。','如何保留原始照片？',
  '我们学习如何保留原图。','我想知道保留原件的按钮在哪里。','这个软件默认保留原片。',
  '请保留照片中的日期。','请保留原图的比例。','请保留照片的颜色。',
  '原图保留时间是七天。','“保留原始照片”是菜单名称。','他刚说，保留原图。',
  '这段话是在引用“保留原件”。','如果保留原片会怎么样。','不需要保留原件。',
  '请不要保留这些原始照片。','我拍照只为记录生活。','照片一般采用横向布局。',
  '我想谈一下这组照片的构图。','我们讨论相片质量和光线。','照片保存之后再剪辑。',
  '不要用原图，直接画一把雨伞。','买个相框保留原片。','我上次保留了原始照片。',
  '这次不是要你保留原图。','我想讲讲照片的拍摄过程。','系统可以原样保留原图。',
  '这里是照片编辑教程。',
]

const nextGuard = (text,extra) => contextGuards([
  {id:'a',text,...extra},{id:'b',text:'大家一起种树。'},
]).get('b')

test('确有丧事、办案、实际仲裁和解雇时收起玩笑，普通课堂、调查、裁剪不受影响',()=>{
  for(const text of sensitive) {
    assert.equal(seriousPoint(text),true,text)
    assert.equal(nextGuard(text)?.paperSober,true,text)
  }
  for(const text of ordinary) {
    assert.equal(seriousPoint(text),false,text)
    assert.equal(nextGuard(text),undefined,text)
  }
})

test('保留原件须有明确的对象和完整指令，讨论功能或图像属性不延伸到下一句',()=>{
  for(const text of [...originalRequests,'保留原片就行。','这些原照片不要重画。','请保留实拍原片。',
    '原始相片请不要改成插画。','请保留我的原片。','请不要动这组原片。']) {
    assert.equal(sourceOnly(text),true,text)
    assert.equal(nextGuard(text)?.paperProof,true,text)
  }
  for(const text of [...photoDiscussion,'我们在讨论，保留原件。','操作手册写着，保留原件。',
    '选择菜单，保留原图。','我准备这么做，保留原图。','这张原图不必保留。'])
    assert.equal(nextGuard(text)?.paperProof,undefined,text)
})

test('所有已有玩笑都服从同一处语境判断，包括截短的标注',()=>{
  const jokes=collections.flatMap(([,pack])=>pack).filter(([id])=>playfulInk(id))
  assert.ok(jokes.length>0)
  for(const [id] of jokes) {
    const words=penCatalog.spokenFor(id)
    assert.ok(words.length,id)
    const options=words.map(word=>'哈哈，'+(word.startsWith('我')?'':'我')+word+'。')
    const text=options.find(t=>cue(t)===id) || options[0]
    assert.ok(!playfulInk(cue('刚办完白事，'+text)),id)
    assert.ok(!playfulInk(cue(text,{detail:'我刚收到传票，'+text})),id)
    assert.ok(!playfulInk(cue(text,{paperQuiet:true})),id)
  }
  assert.equal(cue('我只好假装淡定。'),'paddle')
  assert.ok(!playfulInk(cue('这份仲裁书让我当场石化。')))
  assert.ok(!playfulInk(cue('家里刚办完白事，我只好假装淡定。')))
})

test('只沿用原有的四个公开节点，私密消息不传递标记，明确换题可重置',()=>{
  for(const [text,key] of [['公安机关正在调查案件。','paperSober'],['请把原件保留下来。','paperProof']]) {
    const rows=[text,'我们要不要换个话题？','还在继续。','这是同一个话题。','新的内容。']
      .map((text,i)=>({text,id:String(i)}))
    const guards=contextGuards(rows)
    assert.deepEqual([...guards.keys()],['0','1','2','3'])
    for(const record of guards.values()) assert.deepEqual(record,{[key]:true})
    assert.equal(nextGuard(text,{private:true}),undefined)
    assert.equal(nextGuard(text,{withdrawn:true}),undefined)
    const excerpt=key==='paperProof'?'原件':'案件'
    assert.equal(nextGuard(excerpt,{detail:text})?.[key],true)
    rows[1].text='我们换个话题。'
    assert.deepEqual([...contextGuards(rows).keys()],['0'])
  }
})

test('讲述和自动排版不拿玩笑代替实际案件、原片或手工选图',()=>{
  for(const mode of ['auto','talk']) {
    const grave='警察正在调查这起案件。'
    const photos='请保留这组原始照片。'
    const normal='我们在法学课上了解仲裁书的写法。'
    const seat='她起身让座。'
    const game='大家去操场上参加拔河比赛。'
    assert.equal(shown(normal,seat,{},null,mode).selected,'offeredSeat')
    assert.equal(shown('我们来讨论照片的构图。',game,{},null,mode).selected,'ropeContest')
    assert.equal(shown(grave,seat,{},null,mode).selected,undefined)
    assert.equal(shown(photos,game,{},null,mode).selected,undefined)
    assert.equal(shown(grave,'今天我在教室里使用显微镜。',{},null,mode).selected,'microscope')
    const directed=shown(grave,'帮我打开电脑。',{}, {word:'电脑',picture:'engine'},mode)
    assert.equal(directed.raw.performance.picture,'engine')
    assert.equal(directed.row.performance.word,'电脑')
    for(const lead of [grave,photos]) {
      const image=shown(lead,seat,{image:'manual:kept'},null,mode)
      assert.equal(image.row.image,'manual:kept')
      assert.equal(image.row.penKey,undefined)
      const waiting=shown(lead,seat,{artSlot:{state:'pending',source:'user'}},null,mode)
      assert.equal(waiting.row.artSlot.state,'pending')
      assert.equal(waiting.row.penKey,undefined)
    }
  }
})
