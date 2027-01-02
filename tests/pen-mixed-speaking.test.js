import test from 'node:test'
import assert from 'node:assert/strict'
import { illustrationCue, penCatalog } from '../src/pen/library.js'
import { spokenTool } from '../src/pen/spokenCue.js'

const cue = (label,extras) => illustrationCue({id:'e',role:'claim',panel:true,kind:'note',w:640,label,...extras})
const tools=[
  ['wifi','连上了ＷｉＦｉ','Wi‑Fi信号恢复了'],
  ['chip','工人更换了 CPU','cpu的主频'],
  ['keyboard','我们接上键盘，敲打 Keyboard','Keyboard的键程短'],
  ['mouse','他移动了 mouse','mouse滚轮失灵了'],
  ['laptop','我打开了 laptop','laptop的屏幕很亮'],
  ['monitor','打开灯，调亮 Monitor','Ｍｏｎｉｔｏｒ的分辨率更高'],
  ['vr','同学戴上了 VR','VR眼镜戴反了'],
  ['microphone','我拿起了 mic','Microphone 的收音'],
  ['guitar','她弹奏了 classical guitar','guitar 的音色很亮'],
  ['piano','我们正在练习 piano','piano 的踏板'],
  ['violin','琴师试拉 Violin','violin 的琴弓'],
  ['camera','我架好了 camera','camera的快门声音很小'],
  ['appWindow','我们拖动一个 App','APP 工具栏'],
  ['browser','我重启了 browser','Browser 的地址栏'],
]

test('中英混讲只在物件与动作或具体部位匹配时选图，保留全角和原有空格',()=>{
  for (const [id,...lines] of tools) for (const text of lines) {
    const found = spokenTool(text)
    assert.equal(found?.id,id,text)
    assert.ok(text.includes(found.word))
  }
  for (const text of ['我举起一支 mic。','他戴上了 VR 头盔。','昨天我们重启了 Browser。','她拉起了 violin。','他连上了 Wi-Fi。']){
    const match=spokenTool(text)
    assert.ok(match,text)
    assert.equal(cue(text)?.id,match.id,text)
  }
})
test('口头缩写不写进全局别名，文件、否定、引语、软件、同名词和歧义不猜',()=>{
  for (const [id,token]of [['microphone','mic'],['laptop','laptop'],['guitar','guitar']])
    assert.equal(penCatalog.spokenFor(id).includes(token),false)
  for (const text of [null,undefined,'mic','VR','打开 browser.js','登录账户@Browser','打开 foo.browser',
    '我没举起 mic。','没有人连上 WiFi。','没能打开 laptop。','他不试戴VR。','未曾拉起 violin。',
    '估计他可能拿起 mic。','她说“在练习 Piano”。','工人正在更换CPU散热器。','试戴 VR 模型。',
    '她举起了 mic2。','举起了 wireless_mic。','点击mouse/left。','重启Browser代理商。',
    '她要弹奏 guitar.png。','编号为 miniapp 界面。','重启browser插件。','他叫做 keyboard。',
    '把 keyboard 的键程和 mouse 的滚轮放在一起。','拿起 mic，接上 microphone。'])
    assert.equal(spokenTool(text),undefined,String(text))
  const phrase='我举起了 mic'
  for(const patch of [{manual:true},{live:true},{image:'picked'},{private:true},{detail:'引用“我举起了 mic”。'},
    {detail:'我举起了 mic，不要展示。'},{detail:'我没举起了 mic。'},{paperProof:true},{artwork:'x'}])
    assert.notEqual(cue(phrase,patch)?.id,'microphone',JSON.stringify(patch))
})

import { motionPoint } from '../src/motionScore.js'
test('发言的重读跟随同一物件，目的、英语修饰语和连字符不抢走下划线',()=>{
  const parent={id:'b',label:'片段 1'}
  for(const [label,word]of [
    ['为了记录细节，她举起了 camera','camera'],
    ['为了让后排听清，他拿起了 MIC','MIC'],
    ['图书馆终于连上了 Wi-Fi','Wi-Fi'],
    ['礼堂连上了 Wi‑Fi','Wi‑Fi'],
    ['他拿起一把 acoustic guitar','acoustic guitar'],
  ]){
    const stamp=cue(label)
    const n={id:'n',kind:'note',panel:true,role:'claim',label,compact:true,w:632,h:280,
      penKey:stamp?.id,penWord:stamp?.word}
    const shot=motionPoint(n,parent)
    assert.equal(shot.parts.join(''),label)
    assert.equal(shot.parts[shot.anchor],word,label)
  }
})
