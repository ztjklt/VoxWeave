import { test } from 'node:test'
import assert from 'node:assert/strict'
import { indexMaterials, appendMaterials } from '../src/presentationImport.js'
import { preparePresentation, presentationHintList } from '../src/presentationMaterials.js'
import { safePresentation } from '../src/presentation.js'
import { recommendedTerms } from '../src/recommendedTerms.js'
import { applyRecommendations, releaseRecommendations, reviewProposal, reviewedPlan, toggleProposal } from '../src/presentationGrant.js'
import { termPreview } from '../src/launchReview.js'
import { speechHints } from '../server/speechPrivacy.js'
import { buildAsrContext } from '../server/asrContext.js'

async function approved(body) {
  const file = new File([body], '材料.txt', { type: 'text/plain' })
  const indexed = await indexMaterials([file])
  const { doc } = await appendMaterials(preparePresentation({}), indexed.sections)
  assert.equal(presentationHintList(doc).hints, '')
  const suggestions = { terms: recommendedTerms(doc), cards: new Map() }
  const review = reviewProposal(doc, suggestions)
  const next = safePresentation(applyRecommendations(doc, reviewedPlan(review, suggestions)))
  const { hints } = presentationHintList(next)
  assert.equal(presentationHintList(releaseRecommendations(next)).hints, '')
  assert.equal(next.sections.some(s => s.share), false)
  const preview = termPreview(hints)
  assert.deepEqual(preview.terms, [...review.terms.values()].map(t => t.name))
  assert.deepEqual(buildAsrContext({ hints: speechHints(hints) }).terms, preview.terms)
  return preview.hotwords
}

for (const [source, name] of [
  ['这款产品名字叫做霁梭。', '霁梭'],
  ['我们的工具叫作霁梭。', '霁梭'],
  ['项目名字叫作「弦屿」。', '弦屿'],
  ['团队的全称是镜屿联合实验室。', '镜屿联合实验室'],
  ['主办单位是镜屿联合实验室。', '镜屿联合实验室'],
  ['合作方叫镜屿联合实验室。', '镜屿联合实验室'],
  ['The product is called Aulot.', 'Aulot'],
  ['The app was named Lome Studio.', 'Lome Studio'],
  ['项目叫 Cedar Craft。', 'Cedar Craft'],
  ['镜屿联合实验室', '镜屿联合实验室'],
]) {
  test('从普通附件到一键确认、开场预览和服务端提示只保留完整原名 · ' + source, async () => {
    assert.deepEqual(await approved(source), [name])
  })
}

test('私密、被否定、错误拼写和指令不作为热词，也不把名词中间的作拆走', async () => {
  for (const text of ['仅自己可见，工具叫作霁梭。', '项目不叫作霁梭。', '名称不是叫做霁梭。',
    '主办单位是镜屿联合实验室，内部资料。', '主办单位不是镜屿联合实验室。', 'The app is not called Aulot.',
    '产品名字叫作霁梭，误写成季梭。', '点击名称，名字叫作霁梭。'])
    assert.deepEqual(await approved(text), [], text)
  assert.ok(!(await approved('工具叫作业本。')).includes('业本'))
})

test('提议不跨资料迁移，用户明确排除和手填词不被抢占，真标题不因另一短名被吞掉', () => {
  const doc = preparePresentation({ outline: '北山联合实验室。\n另一个机构叫联合实验室。\n产品名字叫做霁梭。' })
  const plan = value => ({ terms: recommendedTerms(value, '手填词'), cards: new Map() })
  const initial = plan(doc)
  const review = toggleProposal(reviewProposal(doc, initial), 'terms', doc.terms.findIndex(t => t.name === '霁梭'))
  const grant = applyRecommendations(review.doc, reviewedPlan(review, plan(review.doc)))
  assert.deepEqual(new Set(presentationHintList(grant, '手填词').hints.split(',')),
    new Set(['手填词', '北山联合实验室', '联合实验室']))
  assert.equal(presentationHintList(releaseRecommendations(grant), '手填词').hints, '手填词')
  const other = preparePresentation({ outline: '产品名字叫做霁梭。' })
  assert.equal(reviewedPlan(reviewProposal(doc, initial), plan(other)).terms.size, 0)
})
