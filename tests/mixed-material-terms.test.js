import assert from 'node:assert/strict'
import test from 'node:test'
import { preparePresentation, presentationHintList } from '../src/presentationMaterials.js'
import { indexMaterials, appendMaterials } from '../src/presentationImport.js'
import { applyRecommendations, manualTerm, reviewProposal, reviewedPlan, toggleProposal } from '../src/presentationGrant.js'
import { recommendedTerms } from '../src/recommendedTerms.js'
import { safePresentation } from '../src/presentation.js'
import { reopenMaterials } from '../src/presentationScope.js'
import { termPreview } from '../src/launchReview.js'
import { speechHints } from '../server/speechPrivacy.js'
import { buildAsrContext } from '../server/asrContext.js'

const plan = doc => ({ terms: recommendedTerms(doc), cards: new Map() })
const offer = doc => [...plan(doc).terms].map(t => t.name)
const suggested = outline => offer(preparePresentation({ outline }))

async function material(text) {
  const file = new File([text], '附件.txt', { type: 'text/plain' })
  const indexed = await indexMaterials([file])
  return (await appendMaterials(preparePresentation({}), indexed.sections)).doc
}

for (const [input, name] of [
  ['我们开发了工具，名为天穹Lite。', '天穹Lite'],
  ['产品名称为澜岬Wave2。', '澜岬Wave2'],
  ['软件叫作弦岸Neo-5。', '弦岸Neo-5'],
  ['产品名为轻和Pro.', '轻和Pro'],
  ['工具「双用Lab」。', '双用Lab'],
  ['项目叫做潮谷V3。', '潮谷V3'],
  ['工具「湖岚ProbePlus」。', '湖岚ProbePlus'],
  ['项目名为松际CloudFieldHub。', '松际CloudFieldHub'],
  ['项目名为松际CloudFieldHubs。', '松际CloudFieldHubs'],
]) test('只提议完整中英名，按完整长度使用文字提示或权重 5 的即时热词 · ' + input, async () => {
  const doc = await material(input)
  assert.equal(presentationHintList(doc).hints, '')
  assert.deepEqual(offer(doc), [name])
  const proposal = plan(doc)
  const approved = safePresentation(applyRecommendations(doc, reviewedPlan(reviewProposal(doc, proposal), proposal)))
  assert.equal(approved.sections.some(s => s.share), false)
  const { hints } = presentationHintList(approved)
  const preview = termPreview(hints)
  const server = buildAsrContext({ hints: speechHints(hints) })
  assert.equal(hints, name)
  assert.deepEqual(preview.terms, [name])
  assert.deepEqual(server.terms, [name])
  assert.deepEqual(server.hotwords, name.length > 15 ? {} : { [name]: 5 })
  assert.deepEqual(preview.hotwords, Object.keys(server.hotwords))
  assert.deepEqual(preview.textOnly, name.length > 15 ? [name] : [])
  assert.equal(reopenMaterials({ presentation: approved }, { id: 'other', hints }).hints, '')
})

test('否定、纠错和私密段不能推荐整词或后缀，扫描件须有独立正文', () => {
  for (const line of ['不要用「天穹Lite」。', '这个工具不是天穹Lite。', '项目不叫天穹Lite。', '团队名称并非湖岚Probe。',
    '这个产品不是「天穹Lite」。', '请不要把「天穹Lite」当作专名。', '项目名为海塔One，不能用这个名字。',
    '并非「涧川Data」。', '私下记一下「星河Lab」。', '产品名称为未确定V2。',
    '名称为天穹Lite，误写成天穹Light。', '不外传，名称为天穹Lite。', '这是私密资料，名称为澜岬Wave2。'])
    assert.deepEqual(suggested(line), [], line)
  const section = { id: 'scan', text: '软件名为岚汐Box。', title: '附件', share: false }
  for (const denied of [{ private: true }, { ocrConfidence: 98 }])
    assert.deepEqual(offer(preparePresentation({ sections: [{ ...section, ...denied }] })), [])
})

test('混合边界不明时不截取半个名字，不让旧候选从正文子串重新获得授权', () => {
  for (const line of ['天穹Lite。', '产品名为天穹 Lite。', '项目叫天穹Lite Plus。', '项目名为虹潮Lite和回舟Pro。',
    '采用的是天穹Lite。', '名称为薄鹭Q1.5。', '名称为竹X。', '平台名为Ice北辰。'])
    assert.deepEqual(suggested(line), [], line)
  const old = preparePresentation({ outline: '项目名为天穹Lite。', terms: [
    { name: 'Lite', kind: '外文名', sectionId: 's1', selected: false, reading: '', aliases: '' },
  ] })
  assert.deepEqual(offer(old), [])
})

test('讲者备注、限制外发和明确拒绝用作热词的文字不自动推荐', () => {
  for (const note of ['仅限讲者', '仅供本人', '非公开', '未公开', '不外发', '严禁外传', '不要授权',
    '不要识别', '不可使用', '不得用于识别', '不要将「天穹Lite」用作热词'])
    assert.deepEqual(suggested(note + '，工具名为天穹Lite。'), [], note)
})

test('独立提及同名英文仍可用。排除、恢复与人工选择按完整名字区分', async () => {
  for (const line of ['介绍Aceron。', '我们试用Aceron。', '提到了Aceron的新功能。', '工具名为Aceron。',
    '我们在Aceron里创作。', '请看Aceron。'])
    assert.deepEqual(suggested(line), ['Aceron'], line)
  const doc = await material('项目名为天穹Lite，另一款软件名为 Lite。')
  assert.deepEqual(new Set(offer(doc)), new Set(['Lite', '天穹Lite']))
  const i = doc.terms.findIndex(t => t.name === '天穹Lite')
  const first = reviewProposal(doc, plan(doc))
  const denied = toggleProposal(first, 'terms', i)
  assert.deepEqual(offer(denied.doc), ['Lite'])
  const restored = toggleProposal(denied, 'terms', i)
  assert.deepEqual(new Set(offer(restored.doc)), new Set(['Lite', '天穹Lite']))
  const manual = { ...doc, terms: doc.terms.map(t => t.name === 'Lite' ? manualTerm(t, true) : t) }
  assert.equal(presentationHintList(manual).hints, 'Lite')
  assert.deepEqual(offer(manual), ['天穹Lite'])
  assert.equal(presentationHintList(reopenMaterials({ presentation: manual }, { id: 'r' }).desk.presentation).hints, 'Lite')
})
