import test from 'node:test'
import assert from 'node:assert/strict'
import { motionPoint } from '../src/motionScore.js'
import { longHandoff } from '../src/pen/actionScope.js'
import { illustrationCue } from '../src/pen/library.js'

const card = label => ({id:'n',role:'claim',compact:true,text:label,label,panel:true,kind:'note',w:632,h:280})
const shown = node=>motionPoint(node,{id:'p',label:'片段 1'})

test('长交接只强调原句中的实物或完整动作，图示与文字版都保留原句',()=>{
  for (const [text,word] of [
    ['邻居把这一把钥匙亲手交到管理员手中。','钥匙'],
    ['店主把那一串钥匙递给了摄影师。','钥匙'],
    ['妈妈递给摄影爱好者一把钥匙。','钥匙'],
    ['店员把这一只小猫抱到领养人的怀里。','小猫'],
    ['摄影记者把小猫咪交给了管理员。','小猫咪'],
    ['爸爸把那只猫咪轻轻地交给了姐姐。','猫咪'],
    ['教练给家长倒了一杯热茶。','倒了一杯热茶'],
    ['志愿者给摄影记者续了一杯热茶。','续了一杯热茶'],
    ['同事击地把篮球传给了摄影记者。','篮球'],
    ['球员给同学做了一次击地传球。','击地传球'],
  ]) {
    const n = card(text)
    const cue=illustrationCue(n)
    assert.ok(cue?.word.length>8,text)
    const keyed={penKey:cue.id,penWord:cue.word}
    for (const node of [n,{...n,...keyed},{...card(text.slice(0,-1)),detail:text,...keyed}]) {
      const before=structuredClone(node)
      const voice=shown(node)
      assert.equal(voice.parts.join(''),node.label)
      assert.equal(voice.parts[voice.anchor],word,text)
      assert.deepEqual(node,before)
    }
    assert.equal(longHandoff(text,'other',cue.word),undefined)
    assert.equal(longHandoff(text,cue.id,cue.word.slice(1)),undefined)
  }
})

test('短动作、改口、假设、转述、角色错误不借用长句重音',()=>{
  for (const label of ['家长把这只小猫递给我。','请不要把钥匙交给管理员。','店主把那一串钥匙放进了我的手提包。',
    '如果妈妈把这一只小猫抱到校长怀里。','我没把那一串钥匙放进朋友手里。','大家讨论怎样把钥匙交给摄影记者。',
    '老人说“我把这一串钥匙放进同事手里”。','我把钥匙交给朋友了吗？','我把这一把钥匙亲手递给了我。'])
    assert.equal(longHandoff(label),undefined,label)
  const label='店主把那一串钥匙递给了摄影师'
  for (const fields of [{manual:true},{paperQuiet:true},{paperSober:true},{paperProof:true},
    {detail:'今天没把钥匙寄出去。'},{detail:'有人说，'+label+'。'},{detail:'不对，'+label+'。'}]) {
    const voice=shown({...card(label),...fields})
    assert.equal(voice.parts.join(''),label)
    assert.notEqual(voice.parts[voice.anchor],'钥匙')
  }
})

test('只认设备维修语句中省去的句末句号，保留其他来源与标点限制',()=>{
  const label='老师手里的键盘更换了电池'
  const direct=detail=>illustrationCue({...card(label),detail})
  assert.equal(direct(label+'。')?.id,'keyboard')
  assert.equal(direct(label+'。')?.partAt,label.indexOf('键盘')+2)
  for (const detail of [label+'？',label+'！',label+'……',label+'。我没听清。','据说'+label+'。'])
    assert.equal(direct(detail)?.partAt,undefined)
  assert.equal(illustrationCue({...card('我拿起老师的吉他'),detail:'我拿起老师的吉他。'})?.backdropEnd,undefined)
})
