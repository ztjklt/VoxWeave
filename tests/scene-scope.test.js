import assert from 'node:assert/strict'
import test from 'node:test'
import { retractedImpact, sceneEvidenceSteps, sceneLead } from '../src/sceneEvidence.js'

const parse = (text, context = '湿地') =>
  sceneEvidenceSteps(text, context, { actions: true, quantities: true })
const changes = (text) => parse(text).filter((step) => step.signal !== 'mention')
const fact = (impact, phase, extra) => ({ subject: 'wetland', impact, signal: 'fact', phase, ...extra })
const plan = (impact, extra) => ({ subject: 'wetland', impact, signal: 'plan', phase: null, ...extra })

test('a correction withdraws only the denied damage, leaving the bank and the new observation', () => {
  const bank = '滨海湿地的岸地已经推平了。'
  const river = '五条河涌都填平了。'
  const correction = '不对，河涌一条也没填，实际是岸边的红树给砍了。'
  const expected = [fact('site', 'damaged', { action: 'grade' }), fact('trees', 'damaged', { action: 'cut' })]
  assert.deepEqual(parse(bank + river + correction), expected)
  assert.deepEqual(parse((bank + river + correction).replaceAll('。', '，')), expected)
  assert.deepEqual(parse(bank + river + correction.replace('不对，', '不对：')), expected)
  assert.equal(retractedImpact(correction), 'water')
  assert.equal(retractedImpact(river + correction), null)
  assert.deepEqual(parse(correction), expected.slice(1))
  assert.deepEqual(parse(bank).concat(parse(river + correction)), expected)
  assert.deepEqual(parse('河涌被填埋了。' + river + correction), [
    fact('water', 'damaged', { action: 'fill' }),
    expected[1],
  ])
})

test('a retraction needs a correction, a named target and a matching denied action', () => {
  assert.equal(retractedImpact('不对。红树一棵也没有被砍。'), 'trees')
  assert.equal(retractedImpact('更正一下，岸地并未推平。'), 'site')
  assert.equal(retractedImpact('不对，河冲没有被填埋。'), 'water')
  for (const line of [
    null,
    '不对',
    '河涌没填',
    '我刚才说错了',
    '不对，没填。',
    '不对，河涌没填满水。',
    '不对，河涌还有两条没填。',
    '不对，河涌可能没填。',
    '不对，河涌是不是没填。',
    '不对，河涌没填。这个说法还有争议。',
    '不对，河涌没有被填平吗？',
    '他们说：“不对，河涌没填。”',
    '不对，红树没有填平。',
    '不对，河涌没砍。',
  ])
    assert.equal(retractedImpact(line), null, line)
  assert.deepEqual(parse('湿地被推平了。河涌被填平了。我刚才说错了。'), [])
  assert.deepEqual(changes('他们说，不对，河涌没填，实际是红树给砍了。'), [])
  assert.deepEqual(changes('河涌修复好了。河涌又被填平了。不对，河涌没填。'), [fact('water', 'restored')])
})

test('an unconsumed lead carries only a fixed prefix to the next list', () => {
  const lead = '我念一下他们承诺的验收标准。'
  const list = '五条河涌都修复好了，七百亩红树都补种了。'
  const expected = [plan('water'), plan('trees', { action: 'plant', quantity: '七百亩' })]
  assert.equal(sceneLead(lead), '承诺的验收标准。')
  assert.deepEqual(parse(lead + list), expected)
  assert.deepEqual(parse(sceneLead(lead) + list), expected)
  assert.equal(sceneLead(lead + list), '')
  assert.equal(sceneLead(list), '')
  assert.equal(sceneLead('已达到验收标准。'), '')
  assert.equal(sceneLead('这项计划已经结束了。'), '')
  assert.deepEqual(parse('河涌已经修复好了达到验收标准。'), [fact('water', 'restored')])
  assert.equal(sceneLead(null), '')
  assert.deepEqual(parse(list), [fact('water', 'restored'), fact('trees', 'repairing')])
  assert.deepEqual(changes(sceneLead('听居民转述。') + list), [])
  assert.deepEqual(changes(sceneLead(lead) + '我们到现场，河涌已经修复好了。'), [fact('water', 'restored')])
})

test('final 被填 is valid but filling a waterway with water causes no damage', () => {
  for (const verb of ['被填', '被填平了', '被填埋了']) {
    assert.deepEqual(parse('五条河涌都' + verb), [
      fact('water', 'damaged', { action: 'fill', quantity: '五条' }),
    ])
  }
  assert.deepEqual(changes('五条河涌都被填满了水'), [])
})

test('ASR stops inside a choice do not turn either option into a fact', () => {
  assert.deepEqual(changes('五条河涌已经填平了。还是刚准备动工？'), [])
  for (const mark of ['，', '。']) {
    const question = '我问的是五条河涌已经填平了' + mark + '还是刚准备动工？'
    assert.deepEqual(changes(question), [])
    assert.deepEqual(changes('滨海湿地的岸地推平了。' + question + '红树被砍了。'), [
      fact('site', 'damaged', { action: 'grade' }),
      fact('trees', 'damaged', { action: 'cut' }),
    ])
  }
})

test('time spent working does not establish completion', () => {
  for (const text of [
    '五条河涌修复了两天，今天才刚开了个头。',
    '河冲已经修复了3个月。',
    '河涌修复两天了。',
    '河涌修复了两天今天才刚开了个头。',
  ]) {
    assert.deepEqual(parse(text), [fact('water', 'repairing')])
  }
  assert.deepEqual(parse('河涌花了两天修复好了。'), [fact('water', 'restored')])
  assert.deepEqual(parse('河涌修复了两天，今天终于修好了。'), [
    fact('water', 'repairing'),
    fact('water', 'restored'),
  ])
})

test('a neighbouring lot is not the wetland, while banks and trees remain eligible', () => {
  assert.deepEqual(changes('湿地旁边的停车场已经推平了。'), [])
  assert.deepEqual(changes('湿地旁边的停车场，已经推平了。'), [])
  assert.deepEqual(changes('湿地旁边的停车场已经推平了。湿地旁的红树给砍了。'), [
    fact('trees', 'damaged', { action: 'cut' }),
  ])
  assert.deepEqual(changes('滨海湿地的岸地已经推平了。'), [fact('site', 'damaged', { action: 'grade' })])
})

test('quantities are opt-in, bound to an action and confined to the same clause', () => {
  const text = '有五条河冲基本给填埋，上面有大概700亩的红树给砍了。'
  const plain = [fact('water', 'damaged'), fact('trees', 'damaged')]
  const withActions = [
    { ...plain[0], action: 'fill' },
    { ...plain[1], action: 'cut' },
  ]
  assert.deepEqual(sceneEvidenceSteps(text), plain)
  assert.deepEqual(sceneEvidenceSteps(text, '', { quantities: true }), plain)
  assert.deepEqual(sceneEvidenceSteps(text, '', { actions: true }), withActions)
  assert.deepEqual(parse(text), [
    { ...withActions[0], quantity: '五条', extent: '基本' },
    { ...withActions[1], quantity: '大概700亩' },
  ])
  assert.deepEqual(parse('他们答应以后补种约700亩红树。'), [
    plan('trees', { action: 'plant', quantity: '约700亩' }),
  ])
  assert.deepEqual(parse('红树已经被砍了约700亩。'), [
    fact('trees', 'damaged', { action: 'cut', quantity: '约700亩' }),
  ])
  assert.deepEqual(parse('1,000亩的红树给砍了，三条河涌被填平了。'), [
    fact('trees', 'damaged', { action: 'cut' }),
    fact('water', 'damaged', { action: 'fill', quantity: '三条' }),
  ])
  for (const text of [
    '他们承诺保留300百多红树',
    '他们承诺保留300百多亩红树',
    '他们承诺保留1,000亩红树',
    '他们承诺保留三条道路旁的河涌',
    '他们承诺保留300多亩农田旁的红树',
    '他们承诺保留123456789亩红树',
    '有五条，河冲给填埋了',
    '大概700亩，红树已经被砍了',
    '七百亩树林被砍了',
    '湿地三百亩已经推平了',
    '1，23亩红树被砍了',
    '三百百亩的红树给砍了',
    '大概700亩记录中的红树被砍了',
    '1.5亩红树被砍了',
  ])
    assert.ok(
      parse(text).every((step) => !('quantity' in step)),
      text,
    )
})

test('unfinished dictation cannot borrow the river predicate for the following trees', () => {
  const river = plan('water', { action: 'keep', quantity: '三条' })
  assert.deepEqual(parse('他们就口头承诺三条河冲原地保留两岸的300百多红树'), [river])
  assert.deepEqual(parse('他们就口头承诺三条河冲原地保留两岸的300多亩红树'), [river])
  assert.deepEqual(parse('他们就口头承诺：三条河冲原地保留，两岸的300多亩红树也会保留'), [
    river,
    plan('trees', { action: 'keep', quantity: '300多亩' }),
  ])
  assert.deepEqual(parse('他们答应之后这个地方重建完以后，就会补种7'), [plan('trees', { action: 'plant' })])
  assert.deepEqual(parse('他们答应之后这个地方重建完以后，就会补种7', ''), [])
})
