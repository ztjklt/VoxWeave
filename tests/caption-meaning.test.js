import assert from 'node:assert/strict'
import test from 'node:test'
import { voicePhrase, openingQuote, visiblePhrase } from '../src/voicePhrase.js'
import { voiceMotionChange, voiceBeats, voiceLines } from '../src/fieldVoice.js'

const pack = text => ({serial: 73, text, final: false})
function next(before, after, flags) {
  const a = typeof before === 'string' ? pack(before) : before
  const b = {...pack(after), ...flags}
  const change = voiceMotionChange(a,b)
  const p = voicePhrase(a,b,change)
  if (!p) return
  return {p,body: Array.from(b.text).slice(p.from, p.until).join(''), change, b}
}

test('列举和介绍只提示原文里的活动或主题，不强调编号、推断事实或挪到开场标题', () => {
  for (const [prefix, body] of [
    ['第一步是','检查供水装置'], ['第二项是','公共交通规划'], ['第四点是','培训服务人员'],
    ['第三个是','优化空间布局'], ['第一部分介绍','城市防灾工作'], ['我们接下来介绍一下','历史建筑保护'],
    ['我再讲一下','发酵温度控制'], ['现在跟大家分享','沿海地貌变化'],
  ]) {
    const text = prefix + body
    assert.equal(next(text.slice(0,-1),text+'，'),undefined)
    const hint = next(text,text+'，再说')
    assert.equal(hint?.body,body,text)
    assert.equal(hint?.p.kind,'topic')
    assert.equal(openingQuote(text+'，',hint.p),undefined)
    assert.equal(next(text,text+'，',{serial:74}),undefined)
    assert.equal(next(text,text+'，',{private:true}),undefined)
    assert.equal(next(text,text+'，',{captionCheck:true}),undefined)
    assert.equal(next(text,text+'，不对'),undefined)
    assert.equal(next(text,text+'，还有可能调整'),undefined)
    assert.equal(next(text,text+'，仅供参考'),undefined)
    assert.equal(next(text,text+'，现在收回'),undefined)
    const short = voiceBeats(voiceLines(hint.b.text, 8, 1),hint.change,false)
    assert.equal(visiblePhrase(hint.p,short),undefined)
  }
})

test('变化和说明已经表达清楚时强调完整原话，保留语境，避免淡色提示在下一包消失', () => {
  for (const text of ['洪水淹没了南部道路','新设备将热能转换为电能','我们把储藏间改造成阅览室','他可以把申请表整理成清单','这也是我们共同努力的成果','自动化的好处是节省核对时间','这个过程让导线逐渐升温']) {
    const hint=next(text,text+'，稍后')
    assert.equal(hint?.body,text,text)
    assert.equal(hint?.p.kind,'clause',text)
    const grow=next({...hint.b,phrase:hint.p},text+'，稍后我们再来看看另一个地方还有哪些实际变化')
    assert.equal(grow?.body,text,text)
    assert.equal(next({...hint.b,phrase:hint.p},text+'，还需要重新确认'),undefined)
  }
})

test('只给转场前已说完的话划线，私密、犹疑、改口和待核对的限定仍覆盖整句', () => {
  const done = '水泵已经恢复正常'
  for (const transition of ['稍后', '待会儿我们来介绍设备', '等会大家再聊后续维护', '之后再一起看看校园']) {
    const hit = next(done, done + '，' + transition)
    assert.equal(hit?.body, done, transition)
    assert.equal(next(done, done + '，' + transition, { private: true }), undefined)
  }
  for (const tail of ['稍后再核实', '稍后我们再看是否属实', '待会儿再看这次不对', '稍后我们来讲内部资料',
    '等会儿我再确认', '之后再来看看未经确认的消息', '稍后根据现场结果为准', '稍后我们再来看看还需要重新核对的内容'])
    assert.equal(next(done, done + '，' + tail), undefined, tail)
  for (const prefix of ['有可能', '只是听说', '引用', '暂不公开', '如果']) {
    const raw = prefix + done
    assert.equal(next(raw, raw + '，待会'), undefined, raw)
  }
})

test('不把点名、版本、听错、残片、否定、假设和带倾向的问句变成确定的重点', () => {
  for (const text of [
    '第二个是我们自己','第一位是刘先生','第一项是陈小明','第二个是张三丰','第二项是王晓明发言',
    '第一项是暂时搁置','第一点是计划推出','第二项是错误案例','第二点是这份资料','第三步是继续调整',
    '第一项是检查这个','第二项是去东边的','第二个是二十万元补助','第一步是检查设备A','第二项是检查排班吗',
    '第二个是我们实现了','第三件是怎么处理这个问题','第一步是依据法规','如果第一项是增加内存容量',
    '第一部分介绍一下','我再讲一下这个','第一项是关于项目','我们先讲一下两地距离','我们介绍我们自己',
    '接下来介绍不是已经开通的路段','介绍同学姓名','第一项是设备已经关停','第一项是车站取消申请',
    '新项目的好处是','本地设备会根据读数','根据自己的理解','我们把工厂改造为一个',
    '我把它整理成一份','他可以把审批文件','他可以把文件交给','他可以把设计图改成什么',
    '我们认为这次试验速度提高了','他以为发动机已经开始工作','这是他们之前的结论',
    '这也是调研的一个方面','这可能是自然选择的结果','新线路的名称是西南快速线',
  ]) assert.equal(next(text,text+'，随后')?.body,undefined,text)
})
