import assert from 'node:assert/strict'
import test from 'node:test'
import { sceneEvidence, sceneEvidenceSteps } from '../src/sceneEvidence.js'

const fact = (subject, impact, phase) => ({ subject, impact, signal: 'fact', phase })
const hint = (subject, impact, signal) => ({ subject, impact, signal, phase: null })
const wet = (impact, phase) => fact('wetland', impact, phase)
const street = (phase) => fact('town', 'site', phase)
const grove = (phase) => fact('grove', 'trees', phase)

test('public lecture points distinguish the earlier landscape, actual loss, survivors and promises', () => {
  const steps = [
    ['滨海湿地大概有300多公顷', wet('site', 'intact')],
    ['当时有8条原生态的河冲', wet('water', 'intact')],
    ['当时有大概1,000多亩的红树', wet('trees', 'intact')],
    ['发现时滨海湿地已大概推平', wet('site', 'damaged')],
    ['五条河冲基本给填埋', wet('water', 'damaged')],
    ['大概700亩的红树给砍了', wet('trees', 'damaged')],
    ['还有三条原生态的河冲还活着', hint('wetland', 'water', 'survivor')],
    ['沿岸有300多亩的红树', hint('wetland', 'trees', 'mention')],
    ['沿岸红树也还行', hint('wetland', 'trees', 'survivor')],
    ['部门口头承诺三条河冲原地保留', hint('wetland', 'water', 'plan')],
    ['部门口头承诺保留两岸的300多亩红树', hint('wetland', 'trees', 'plan')],
    ['部门答应重建完以后补种700亩红树', hint('wetland', 'trees', 'plan')],
    ['研究发现很多老树可能会被砍', hint('grove', 'trees', 'risk')],
  ]
  for (const [text, expected] of steps) assert.deepEqual(sceneEvidence(text), expected, text)
  assert.deepEqual(
    sceneEvidenceSteps(steps.map(([line]) => line).join('。')),
    steps.map(([, step]) => step),
  )
})

test('oral clauses preserve separate targets in order without copying the user’s text', () => {
  const line =
    '我们到的时候，五条河涌基本上都被填平了，大概７００亩的红树林也给砍光了。部门答应，重建以后补种红树。'
  const expected = [wet('water', 'damaged'), wet('trees', 'damaged'), hint('wetland', 'trees', 'plan')]
  assert.deepEqual(sceneEvidenceSteps(line, '历史街区'), expected)
  assert.deepEqual(sceneEvidence(line, '历史街区'), expected.at(-1))
  assert.deepEqual(sceneEvidence('河涌和红树都遭到破坏'), wet('both', 'damaged'))
  assert.deepEqual(sceneEvidence('河道两岸的红树都被砍了'), wet('trees', 'damaged'))
  assert.deepEqual(sceneEvidence('我们已经补种了七百亩红树'), wet('trees', 'repairing'))
  assert.deepEqual(sceneEvidence('现在，湿地的生态已完全恢复'), wet('site', 'restored'))
})

test('a named old street and a grove can each change without a command phrase', () => {
  for (const [line, expected] of [
    ['过去这一带的老街保存完好', street('intact')],
    ['整条老街被拆掉了一半', street('damaged')],
    ['老街那几栋老房子正在修缮', street('repairing')],
    ['老街修缮工作已经开始', street('repairing')],
    ['老街修缮完成了', street('restored')],
    ['修好了那条老街', street('restored')],
    ['老街上的古树可能被砍', hint('grove', 'trees', 'risk')],
    ['这里原来有片很茂密的树林', grove('intact')],
    ['村口那片林子被砍了', grove('damaged')],
    ['去年砍伐了大片树林', grove('damaged')],
    ['树林里正在补植树苗', grove('repairing')],
    ['这片树林的补植已经完成', grove('repairing')],
    ['林地已经恢复如初', grove('restored')],
  ])
    assert.deepEqual(sceneEvidence(line), expected, line)
})

test('context resolves an omitted noun only with a compatible physical predicate', () => {
  assert.deepEqual(sceneEvidence('已经补种了七百亩', '湿地'), wet('trees', 'repairing'))
  assert.deepEqual(sceneEvidence('部门口头承诺保留', '滨海湿地 / 河冲'), hint('wetland', 'water', 'plan'))
  assert.deepEqual(sceneEvidence('正在修缮', '老街保护'), street('repairing'))
  assert.deepEqual(sceneEvidence('已经恢复', '红树林被砍'), wet('trees', 'restored'))
  assert.deepEqual(sceneEvidence('已经补植了', '树林'), grove('repairing'))
  assert.deepEqual(sceneEvidence('森林被砍了', '老城修复'), grove('damaged'))
  for (const [line, context] of [
    ['', '老街'],
    [null, '树林'],
    ['   ', '湿地恢复'],
    ['讲到这里', '湿地被彻底破坏了'],
    ['今天我们先介绍情况', '旧城修缮完成'],
    ['项目已恢复运行', '湿地被填埋'],
    ['活动取消了', '树林已经恢复'],
    ['已经补种了', '老街'],
    ['已经填埋了', '树林'],
    ['正在修缮', '河涌'],
    ['已经修复', ''],
    ['预算被砍了', '老树'],
  ]) {
    assert.deepEqual(sceneEvidenceSteps(line, context), [], String(line))
    assert.equal(sceneEvidence(line, context), null)
  }
})

function noChange(line, context) {
  const steps = sceneEvidenceSteps(line, context)
  assert.deepEqual(
    steps.filter((step) => step.phase !== null || step.signal === 'fact'),
    [],
    line,
  )
}

test('scope covers a whole conditional, disputed report or correction, including ASR breaks', () => {
  for (const line of [
    '假如工程真的开工，河涌给填平了，红树给砍了，那怎么办。',
    '如果是这样。五条河涌给填平了，红树也砍了。',
    '假设湿地已经给推平了。五条河冲给填平了。红树林也已经被砍了。',
    '并非如此：湿地已经恢复，河涌都清淤了。',
    '我们根本没说，老街修好了，树林也恢复了。',
    '有居民说，湿地已经恢复，树也补种了。',
    '传出消息老街被拆了。',
    '提个问题。老街已经拆了。',
    '老街被拆了，有人在讨论这个传闻。',
    '老街已修复，这只是之前的一个提议。',
    '老街修好了。但这还没有证实。',
    '湿地被推平了，就当作一个假设。',
    '有人声称：“湿地已经恢复。老街拆掉了。”',
    '居民转述，他们说老街修好了，河道也恢复了。',
    '我们正在讨论：老街修好了，原来的居民能回来吗？',
    '部门口头答应，重建完以后，红树都补种了。',
    '湿地已经恢复了，这个说法还有争议。',
    '老街已经拆掉了，这是真的吗',
    '河涌被填平了。这话我收回。',
    '湿地已经恢复。我刚才说错了。',
    '树林被砍了，哦不，是另一个地方。',
    '红树砍错了，说的是项目预算。',
    '红树大概被砍了',
    '老城区是否已经拆除',
    '已经补植的树林有多少',
    '老街修好了吗。',
    '红树林真的恢复了么',
    '树都给砍了吧',
    '想象一下，森林被砍光了。',
    '湿地被填埋了的话，渔民怎么办。',
  ])
    noChange(line)
})

test('future tense, commands and work on something else cannot damage or restore a scene', () => {
  for (const line of [
    '别把老街拆掉',
    '请修好这条老街',
    '必须把老街拆掉',
    '明年湿地就恢复了',
    '过几天河冲就被填平了',
    '过两年这些树都要被砍了',
    '树都快被砍光了',
    '修缮老街的经费被砍了',
    '现在湿地照片已经恢复清晰',
    '老街已经恢复通行了',
    '老街拆除过程说明',
    '虚构的故事中老街已经拆除',
  ])
    noChange(line)
})

test('an explicit present observation can follow a hypothetical or earlier account', () => {
  const phases = (text) => sceneEvidenceSteps(text).filter((step) => step.phase)
  assert.deepEqual(phases('有人说湿地已经恢复了。我们到现场，红树都给砍了。'), [wet('trees', 'damaged')])
  assert.deepEqual(phases('湿地曾经被破坏，现在已经恢复。'), [
    wet('site', 'damaged'),
    wet('site', 'restored'),
  ])
  assert.deepEqual(phases('老街曾经被拆过，后来开始修复，今天终于修好了。'), [
    street('damaged'),
    street('repairing'),
    street('restored'),
  ])
  assert.deepEqual(phases('湿地旁的树林已经被砍了。村后那片森林也被砍了。'), [
    wet('trees', 'damaged'),
    grove('damaged'),
  ])
  assert.deepEqual(phases('老街被拆了。后来开始修缮。现在恢复了原来的样子。'), [
    street('damaged'),
    street('repairing'),
    street('restored'),
  ])
  assert.deepEqual(phases('老街修缮完成了。下面换个话题。已经被拆了。'), [street('restored')])
  assert.deepEqual(phases('老街现在修好了。湿地还在修复。'), [street('restored'), wet('site', 'repairing')])
  assert.deepEqual(phases('我们谈谈《老街已经拆了》这本书。'), [])
})

test('neither unrelated events nor an old photo imply a fresh change', () => {
  for (const line of [
    '未发现他拿到砍伐许可的证据',
    '沿岸有300多亩的红树',
    '到2017年的时候湿地情况变了',
    '老树尚未被砍',
    '树林砍伐许可证下来了',
    '暂不拆迁老街',
    '湿地修复工程已经批复了',
    '老街已经恢复营业',
    '老街已经恢复了往日的交通秩序',
    '老街的改造预算被砍了',
    '红树林补种计划已完成审批',
    '我们翻出旧照片，当时湿地已经恢复了',
    '老照片中的树林已经修复了',
    '红树林给砍了是传言',
    '正在讨论已拆除老街的重建方案',
    '湿地没被填埋，老树也没砍',
    '如果工程搞起来，海洋生态基本会没了',
  ])
    noChange(line, '滨海湿地')
  for (const line of [
    '我们的代码就像一座被砍光的森林',
    '他把企业比作一条老街',
    '知识的森林被砍了',
    '随机森林已经恢复',
    '决策树被砍掉了一个分支',
  ])
    assert.deepEqual(sceneEvidenceSteps(line), [], line)
})
