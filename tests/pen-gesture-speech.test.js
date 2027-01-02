import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField, stabilizeField } from '../src/fieldLayout.js'
import { illustrationCue, inkSubject, literalSubject, penCatalog } from '../src/pen/library.js'
import { sharedMoment } from '../src/pen/momentInSpeech.js'

// Synthetic utterances only. Check the saved span as well as the first
// selection. An ordinary subject elsewhere in a negative is still allowed.
const examples = [
  ['haltPalm','我举起手掌示意大家停一下'],
  ['quietFinger','她把手指贴在唇边示意对方安静'],
  ['noteRelay','我接过了邻居递过来的小纸条'],
  ['penOffer','弟弟把那支签字笔轻轻递给了同桌'],
  ['shoulderGlance','他转过头来往后面看了一眼'],
  ['chairRise','师傅扶着木椅慢慢起了身'],
  ['cupRescue','我把那只快要打翻的茶杯扶稳了'],
  ['shoulderDoor','爸爸用肩头把那扇门给推开了'],
  ['cabinetDrive','哥哥和我合力把柜子推到了墙角'],
  ['coinFlick','小周用手指把硬币抛向空中'],
  ['sandTurn','她把桌上的沙漏上下倒了过来'],
  ['elasticDraw','她双手把橡皮筋往两边扯开了'],
  ['sealTear','他把那只信封沿着封口拆开了'],
  ['knuckleTap','我跟朋友用拳头碰了碰'],
  ['palmsOnEars','女孩用双手紧紧地捂住双耳'],
  ['compassSweep','同学在白纸上用圆规画了个圈'],
  ['globeSpin','我用手把地球仪轻轻拨了一下'],
  ['ringBell','她拿着小手铃晃了两下'],
  ['bannerStretch','小李和我把条幅撑开了'],
  ['thumbsUp','小张朝我竖起了拇指'],
  ['shoulderPat','同学拍了拍小女孩的肩膀'],
  ['highFive','我和队长互相击了个掌'],
  ['walkingPartners','我和妹妹并排走了几步'],
  ['colleagueTalk','两位工友当面聊了聊'],
]
const actions = new Set([...examples.map(([id])=>id),'jumpingFive'])
const point = (label,extra) => ({id:'p',kind:'note',role:'claim',panel:true,w:632,label,text:label,...extra})
function projected(line,setup) {
  const {graph} = streamProjector('whisper-speakers').advance({final:line+'。',speaker:1,time:4000,at:0,to:4})
  const item = graph.branches[0].groups[0].items[0]
  if (setup) setup(item)
  const original = structuredClone(graph)
  const world = layoutField(stabilizeField(graph),{simpleMotion:true})
  assert.deepEqual(graph,original)
  return world.nodes.filter(n=>n.kind==='note')
}

test('手势、指向和口语目的组成同一段，保留出手的人和动作原文',()=>{
  for (const [id,line] of examples) {
    const phrase = sharedMoment(line)
    assert.equal(phrase?.id,id,line)
    const cue = illustrationCue(point(line))
    assert.equal(cue?.id,id,line)
    assert.equal(cue.word,phrase.word)
    assert.ok(line.indexOf(cue.word)>0)
    assert.ok(literalSubject(id,line,cue.word))
    const rows = projected(line)
    assert.deepEqual(rows.map(r=>r.penKey),[id],line)
    const [row] = rows
    assert.equal(row.penWord,cue.word)
    assert.equal(illustrationCue(row)?.id,id,line)
    assert.equal(illustrationCue(row,new Set([id])),undefined)
    assert.equal(illustrationCue({...row,penWord:'另一个动作'}),undefined)
    assert.ok(inkSubject(id))
  }
})

test('图文入口可识别的动作也要尊重投影后的角色、截句和情绪占位',()=>{
  for (const [line,id] of [
    ['她把讲台上的沙漏上下倒了过来','sandTurn'],
    ['我伸出手掌，让大家停一下','haltPalm'],
    ['她对着小男孩竖起大拇指','thumbsUp'],
  ]) {
    assert.equal(illustrationCue(point(line))?.id,id,line)
    for (const row of projected(line)) {
      if (row.role!=='claim' || row.mood || !row.label.includes(sharedMoment(line).word))
        assert.ok(!actions.has(row.penKey),line)
      else assert.equal(row.penKey,id,line)
    }
  }
})

test('原话中的人、方向、量词、时态和语序可变化，不能只认目录词',()=>{
  for (const [id,line] of [
    ['haltPalm','教练伸掌示意队友暂停一下'],['haltPalm','她把手举了起来示意大家停下'],
    ['quietFinger','老师竖起一根食指让学生们小声点'],['quietFinger','她冲我做了个噤声的手势'],
    ['penOffer','同事把笔递到了他的手里'],['penOffer','我从朋友的手里接过了一支钢笔'],
    ['noteRelay','同桌给我传过来一张纸条'],['noteRelay','刚才她把纸条传到了我手中'],
    ['shoulderGlance','她扭头看了我一眼'],['shoulderGlance','他猛地回过头来往身后看'],
    ['colleagueTalk','我和师姐坐下来谈了几分钟'],['colleagueTalk','他和老李面对面交流了几句'],
    ['shoulderPat','同桌用手拍我的肩膀'],['highFive','两位选手互相击掌'],
    ['jumpingFive','我们俩跳起来击掌'],
  ]) assert.equal(illustrationCue(point(line))?.id,id,line)
  for (const id of ['haltPalm','quietFinger','noteRelay','penOffer','shoulderGlance']) {
    const entry = inkSubject(id)
    assert.deepEqual(penCatalog.spokenFor(id),[])
    assert.ok(penCatalog.search(entry[1]).some(row=>row.entry===entry))
  }
  assert.equal(illustrationCue(point('这次讨论团队沟通'))?.id,'colleagueTalk')
})

test('否定、条件、计划、转述、演示和补充句均不能借用完整动作或更短的目录词',()=>{
  for (const [id,line] of examples) {
    const {word} = sharedMoment(line)
    for (const label of [
      line.replace(word,'没'+word),line.replace(word,'准备'+word),'要是'+line,
      '据说，'+line,'明天，'+line,'“'+line+'”','演示一下'+word,word+'这个词',line+'的照片',
    ]) assert.ok(!actions.has(illustrationCue(point(label))?.id),label)
    for (const detail of ['他说，'+line+'。','假设，'+line+'。','在事故现场，'+line+'。',
      line+'，这只是排练。',line+'。我说错了。',line+'。'+line+'。']) {
      assert.equal(illustrationCue(point(line,{detail,penKey:id,penWord:word})),undefined,detail)
    }
    assert.ok(!actions.has(illustrationCue(point(word,{detail:line+'。'}))?.id),word)
  }
  for (const line of [
    '他抬起手掌示意大家鼓掌','我举起手掌','她让朋友停一下','老师让大家安静',
    '我举起手掌示意程序暂停','老师举手示意自己停下','小孩把手指放在嘴里',
    '我把笔递给我','队友把笔递给了大家','朋友把纸条传到了门口','我从机械臂手里接过纸条',
    '我回头看看','我回头看一眼','她回过头来分析数据','我们俩各自拍了拍手','机器人朝我竖起大拇指',
    '我拍了拍肩膀上的灰','我和同事在视频里肩并肩走','我跟三位同学面对面交流了几句',
    '两位同学没并肩走在一起','明天我们俩互相击掌','他把椅子扶了起来','我用手推开门',
  ]) {
    assert.ok(!actions.has(illustrationCue(point(line))?.id),line)
    assert.ok(!projected(line).some(row=>actions.has(row.penKey)),line)
  }
})

test('保护私密和手选内容，已占用的原图、他人演出和撤回记录不能被动作替换',()=>{
  for (const [id,line] of examples) {
    const {word} = sharedMoment(line)
    const saved = point(line,{penKey:id,penWord:word})
    for (const flags of [
      {private:true},{redacted:true},{withdrawn:true},{public:false},{allowArt:false},{partial:true},
      {role:'example'},{role:'reported'},{dictatedName:true},{paperSober:true},{paperProof:true},
      {manual:true},{locked:true},{live:true},{reactions:false},{speakerReactions:false},
      {image:'original'},{sourceId:'source'},{artSlot:{}},{attachment:{}},{artwork:{}},
      {performance:{id:'p',owner:'other',kind:'spread',action:'introduce',source:line,phrase:line}},
    ]) {
      assert.equal(illustrationCue({...saved,...flags}),undefined,line)
      assert.ok(!actions.has(illustrationCue(point(line,flags))?.id),line)
    }
  }
  for (const line of ['我举起手掌示意大家停一下','我和妹妹并排走了几步','同事把纸条传给了我']) {
    for (const flags of [{private:true},{manual:true},{owner:'other'},{action:'revise'},{items:[{}]},
      {kind:'print'},{picture:'river'}]) {
      const rows = projected(line,p=>{
        p.performance = {id:p.id,owner:p.id,kind:'spread',action:'introduce',source:p.text,phrase:p.text,...flags}
      })
      assert.ok(!rows.some(row=>actions.has(row.penKey)),line+JSON.stringify(flags))
    }
  }
})

test('手势可指向多人，交接只认一人，重说接收者时不能换人',()=>{
  for (const [id,line] of [
    ['haltPalm','朋友抬起手掌示意暂停'],['haltPalm','我朝你举起手掌示意你停住脚步'],
    ['haltPalm','队长往前伸出手掌示意我们停下来'],['quietFinger','我把食指贴在嘴前让她们安静'],
    ['quietFinger','她朝我做了个嘘的手势示意我小声点'],['quietFinger','他竖起食指示意保持安静'],
    ['colleagueTalk','我和邻居站在一起说了几句话'],['colleagueTalk','两名工人坐下来沟通了一会儿'],
  ]) assert.equal(illustrationCue(point(line))?.id,id,line)
  for (const line of [
    '我给你们递过来一张纸条','我把笔递到了他们手上','他朝我举手示意她停下',
    '她朝我做了个嘘的手势示意他小声点','大家计划坐下来沟通了几句','我坐下来沟通了几句',
    '我没跟同事交流','明天我和同事交流一下','他们在网上跟同事沟通了几句',
  ]) {
    const cue = illustrationCue(point(line))
    assert.ok(!actions.has(cue?.id) && cue?.id!=='showOfHands',line)
  }
})

test('完整动作被否定或仍在计划中时，不能从中捡回道具图，普通物件保留',()=>{
  for (const line of ['她准备拿着圆规在纸上画个圆','弟弟正要转动地球仪','他想举手示意大家暂停']) {
    assert.equal(illustrationCue(point(line)),undefined,line)
    assert.ok(!projected(line).some(row=>row.penKey),line)
  }
  assert.equal(illustrationCue(point('地球仪'))?.id,'globe')
  assert.equal(illustrationCue(point('圆规'))?.id,'math')
  assert.equal(illustrationCue(point('我们举手表决'))?.id,'showOfHands')
})
