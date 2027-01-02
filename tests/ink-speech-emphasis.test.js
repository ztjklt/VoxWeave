import test from 'node:test'
import assert from 'node:assert/strict'
import { motionPoint } from '../src/motionScore.js'
import { chapterTabs } from '../src/fieldChapter.js'

function focus(label, chapter = '片段 2', more = {}) {
  const shot = motionPoint(
    { kind: 'note', label, panel: true, narratedExcerpt: true, compact: true, ...more },
    { id: 'topic', label: chapter },
  )
  assert.equal(shot.parts.join(''), shot.text)
  return shot.parts[shot.anchor]?.replace(/[、。！？!?,，]/gu, '') || ''
}

test('提到动作对象时不放大分词器粘在一起的介词、代词和语气成分', () => {
  for (const [sentence, target] of [
    ['他先把邮票装进信封里。','邮票'],
    ['我又把信纸折好。','信纸'],
    ['我们先把种子装进袋子里。','种子'],
    ['她还把画册放回架子上。','画册'],
    ['我先把硬币放进口袋里。','硬币'],
    ['我只把茶叶留在这里。','茶叶'],
    ['你就把这个给她。',''],
    ['她先把米放进锅里煮。','米'],
    ['我把它留在这里。',''],
  ]) assert.equal(focus(sentence), target, sentence)
})

test('实际标题、原图词和否定优先于语法猜测', () => {
  assert.equal(focus('这个柜子有金色把手。','把手'),'把手')
  assert.equal(focus('朋友先把小说借给老师。','老师'),'老师')
  assert.equal(focus('我们先把钢琴搬到教室里。','搬运',{penKey:'piano',penWord:'钢琴'}),'钢琴')
  assert.equal(focus('她先把茶叶带走了吗？','片段 3',{role:'question'}),'')
})

function field(head = {}, branch = {}, note = {}) {
  const nodes = [
    { kind:'core', id:'t', owner:'t', label:'乡村手艺', ...head },
    { kind:'group', id:'s', owner:'t', inside:'s', linkTo:'t', composition:'section', column:0,
      label:'片段 6', w:412, h:98, ...branch },
    { kind:'note', id:'n', owner:'t', inside:'s', label:'把原料晾干。', ...note },
  ]
  for (const n of nodes) Object.assign(n, {x:0, y:0, w:n.w || 360, h:n.h || 112})
  return { narration:true, simpleMotion:true, nodes, byId:new Map(nodes.map(n=>[n.id,n])) }
}
test('编号片段合到已公开的话题后，沿用完整话题和序号，不截半句当标题', () => {
  const tag = chapterTabs(field()).get('s')
  assert.equal(tag.number,'06')
  assert.equal(tag.head,'乡村手艺')
  assert.ok(tag.reverse)
  assert.equal(chapterTabs(field({}, {column:1})).get('s').reverse,false)
  for (const change of [
    {label:'整理后的标题由作者亲手保留'}, {label:'片段 7'}, {label:'这是谁的发言？'}, {label:'修改记录'},
  ]) {
    const item = chapterTabs(field(change)).get('s')
    if (change.label === '修改记录') assert.equal(item?.head,change.label)
    else assert.ok(!item?.head)
  }
  for (const changes of [
    [{},{label:'手工章节'}], [{},{hidden:true}], [{},{inCollection:true}], [{},{poster:true}],
    [{},{owner:'x'}],[{}, {linkTo:'no'}],[{revoked:true}],[{private:true}],[{hidden:true}],
    [{},{},{inside:'not-s'}], [{},{},{withdrawn:true}],
  ]) assert.equal(chapterTabs(field(...changes)).get('s'),undefined)
  assert.equal(chapterTabs({...field(),bridge:{}}).size,0)
})

test('口语副词和助动词连在一起也不抢名词重音，语气和专名仍留在原句里', () => {
  for (const [phrase,target] of [
    ['房间里还真有壁炉。','壁炉'],
    ['走廊里果然有挂钟。','挂钟'],
    ['水槽里也有珍珠。','珍珠'],
    ['她一直都有自己的围巾。','围巾'],
    ['他也确实有故事。','故事'],
    ['我们倒是有证据。','证据'],
    ['展览在图书馆里。','图书馆'],
  ]) assert.equal(focus(phrase),target,phrase)
})

test('同编号的段落和过期节点不为另一组文字借标题', () => {
  for (const index of [0,1,2]) {
    const scene=field()
    scene.nodes.push({...scene.nodes[index]})
    assert.ok(!chapterTabs(scene).has('s'))
    scene.nodes.pop()
    scene.byId.set(scene.nodes[index].id,{...scene.nodes[index]})
    assert.ok(!chapterTabs(scene).has('s'))
  }
})

test('词语既是软件名称又是后来发生的动作时，重音落在实际动作处', () => {
  for (const [label, word] of [
    ['我读完相机权限提示，随后拿起了一台相机。','相机'],
    ['打开相机权限，我拿起相机。','相机'],
    ['修好拍照接口后在楼下拍照。','拍照'],
  ]) {
    const point=motionPoint({kind:'note',label,panel:true,narratedExcerpt:true,compact:true,
      penKey:'camera',penWord:word},{id:'t',label:'片段 1'})
    assert.equal(point.parts.join(''),label)
    assert.equal(point.parts[point.anchor],word)
    assert.equal(point.parts.slice(0,point.anchor).join('').length,label.lastIndexOf(word))
  }
})

test('陈述、疑问、图片及并列的边笔均留在纸面，短句不会被弧线穿过',async () => {
  const {pencilFrame,frameKind}=await import('../src/pen/pencilMarks.js')
  const nib=await import('../src/pen/nib.js')
  assert.equal(frameKind({picture:true,question:true}),'art')
  assert.equal(frameKind({question:true,turn:true}),'question')
  for(const [w,h,brief]of [[220,94],[361,200],[540,156,2],[540,156,9],[568,230,7],[568,230,9],[610,266],[910,560]]) {
    for(const kind of ['idea','pair','turn','question','art']) for (const seed of [0,5,17,31,4056,-1]) {
      const spec={w,h,kind,seed,brief}
      const strokes=pencilFrame(spec,nib)
      assert.deepEqual(pencilFrame(spec,nib),strokes)
      assert.ok(strokes.length>=1 && strokes.length<=3)
      for(const stroke of strokes) {
        assert.ok(stroke.length>0 && Number.isFinite(stroke.length))
        for(const path of stroke.lines) {
          assert.doesNotMatch(path.d,/NaN|Infinity/)
          for(const coord of path.d.matchAll(/[ML]([-\d.]+) ([-\d.]+)/gu)) {
            const [,x,y]=coord.map(Number)
            assert.ok(x>0&&y>0&&x<w&&y<h)
            if(kind==='idea'&&brief)assert.ok(x<w/2-brief*25,JSON.stringify(spec))
          }
        }
      }
    }
  }
  for (const w of [0,219,NaN,Infinity]) assert.deepEqual(pencilFrame({w,h:156,kind:'idea',seed:1},nib),[])
})

test('引导语后按具体内容着墨，完整保留来源和疑问语气', () => {
  for (const [line,word] of [
    ['后来我们发现，声音是从身后传来的。','声音'],
    ['警报响起后我意识到，窗户还开着。','窗户'],
    ['推开门才听见，房里传来歌声。','歌声'],
    ['打开抽屉发现，里面是一枚戒指。','戒指'],
    ['报告显示，湿度在下降。','下降'],
    ['教练告诉我们，运动前先热身。','热身'],
    ['指导员提醒我，过河时要小心。','小心'],
  ]) assert.equal(focus(line),word,line)
  for (const sentence of [
    '院长担心，台风会影响学校出行。','我们猜测，颜色会受光线影响。',
    '研究人员怀疑，土壤里有重金属。','他推断：包裹晚了。','后来我才发现，抽屉里没有钥匙。',
    '他们说，明天能看到日出吗？','我注意到，桥墩可能已经开裂。',
  ]) assert.equal(focus(sentence),'',sentence)
})
