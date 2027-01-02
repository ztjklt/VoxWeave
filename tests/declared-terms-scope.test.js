import test from 'node:test'
import assert from 'node:assert/strict'
import { applyRecommendations, manualTerm, releaseRecommendations } from '../src/presentationGrant.js'
import { preparePresentation, presentationHints } from '../src/presentationMaterials.js'
import { safePresentation } from '../src/presentation.js'
import { reopenMaterials } from '../src/presentationScope.js'
import { recommendedTerms } from '../src/recommendedTerms.js'
import { contextPayload } from '../src/asrSession.js'
import { glossary, termBudget } from '../src/terms.js'
import { buildAsrContext, parseContextFrame } from '../server/asrContext.js'

const entry = (name, attrs) => ({
  name, kind: '专名', sectionId: 'lab', reading: '', aliases: '', selected: false, ...attrs,
})
function sheet(terms, attrs) {
  const section = { id: 'lab', title: '环境变化', text: '本周比较两种涂层。', share: false, ...attrs }
  return preparePresentation({ sections: [section], outline: section.text, terms })
}
const select = (doc, choices = doc.terms) =>
  applyRecommendations(doc, { terms: new Set(choices), cards: new Map() })
const hints = doc => presentationHints(doc)
function frame(doc) {
  const raw = contextPayload(null, hints(doc))
  return buildAsrContext(parseContextFrame('context:' + JSON.stringify(raw))).hotwords
}

test('独立提供的词表仍须确认原对象，普通词和短编号完整进入热词，撤销不动手选项', () => {
  const list = ['折射角', '涂层序列二号', '刻度盘013', '定位槽九十六', '校准片8号']
  const hand = manualTerm(entry('参照物'), true)
  const doc = sheet([...list.map(name => entry(name)), hand])
  assert.deepEqual(frame(doc), { 参照物: 5 })
  assert.equal(recommendedTerms(doc).size, 0)
  assert.deepEqual(frame(select(doc, structuredClone(doc.terms))), { 参照物: 5 })
  const chosen = select(doc, doc.terms.slice(0, 2))
  assert.deepEqual(frame(chosen), { 参照物: 5, 折射角: 5, 涂层序列二号: 5 })
  const live = select(doc)
  assert.deepEqual(frame(live), Object.fromEntries(['参照物', ...list].map(t => [t, 5])))
  assert.ok(live.terms.slice(0, -1).every(t => t.selected && t.quickGranted))
  assert.equal(live.sections[0].share, false)
  assert.deepEqual(frame(releaseRecommendations(live)), { 参照物: 5 })
  const reopened = reopenMaterials({ presentation: live }, { id: 'resumed' })
  assert.equal(reopened.hints, '参照物')
  assert.deepEqual(frame(doc), { 参照物: 5 })
})

test('独立词表的确认不能移给同编号的另一章、编辑后的词、序列化副本或后加读音', () => {
  const doc = sheet([entry('斜面压力12')])
  const live = select(doc)
  assert.equal(hints(live), '斜面压力12')
  assert.equal(hints(safePresentation(live)), '斜面压力12')
  const other = sheet([entry('斜面压力12')])
  assert.equal(hints(select(other, doc.terms)), '')
  const changed = patch => ({ ...live, terms: [{ ...live.terms[0], ...patch }] })
  for (const stale of [structuredClone(live), { ...live, sections: other.sections },
    { ...live, sections: [] }, changed({ name: '斜面压力13' }), changed({ sectionId: 'old' }),
    changed({ custom: false }), changed({ listSource: null }),
    changed({ reading: '另一个发音' }), changed({ aliases: '本机别称' }), changed({ kind: '名称' })]) {
    assert.equal(hints(stale), '')
    assert.equal(hints(safePresentation(stale)), '')
  }
  for (const bad of [null, { name: '标签', aliases: { toString: 1 } }])
    assert.equal(safePresentation({ ...live, terms: [...live.terms, bad] }), undefined)
  const paged = select(sheet([entry('导轨六号')], { page: 1 }))
  assert.equal(hints(paged), '导轨六号')
  paged.sections[0].page = 2
  assert.equal(hints(paged), '')
  doc.sections[0].text = '换成了另一套装置。'
  assert.equal(hints(live), '')
})

test('拒绝与隐私优先，陈旧抽词、扫描件、失去来源的词及同音冲突不能靠一键勾选复活', () => {
  for (const attrs of [{ private: true }, { manualOnly: true }, { ocrConfidence: 100 },
    { text: '本段未授权外发。' }, { title: '仅限讲者' }, { text: '项目不叫雨量筒。' }])
    assert.equal(hints(select(sheet([entry('雨量筒')], attrs))), '')
  for (const attrs of [{ private: true }, { excluded: true }, { sectionId: 'gone' },
    { reading: '本机读法' }, { aliases: '旧写法' }, { kind: '名称' }, { kind: '常用词' },
    { kind: '标题' }, { kind: '图注' }, { kind: '触发语' }])
    assert.equal(hints(select(sheet([entry('流量计', attrs)]))), '')
  for (const name of ['用户密码', '联系人甲', '工号三十一', '内部资料', '口令码12', '不要上传',
    '雨量筒1234', '雨量筒１２３４５', '雨量筒一二三四五六七', '雨量筒1\u200b2345', '雪桥=公开项'])
    assert.deepEqual(frame(select(sheet([entry(name)]))), {}, name)
  for (const names of [['云藤', '云腾'], ['云藤7', '韵腾7'], ['云藤三号', '云腾三号']])
    assert.equal(hints(select(sheet(names.map(n => entry(n))))), '')
  const conflict = sheet([entry('云藤7'), entry('韵腾7', { excluded: true })])
  assert.equal(hints(select(conflict)), '')
})

test('编号参与同音否决，保留原编号，不替换冲突写法或数量', () => {
  for (const [hints, input] of [
    ['云藤7=云腾7,韵腾7', '云腾7'], ['云藤三=云腾三,韵腾三', '云腾三'],
    ['雨量计8=雨量记9', '雨量记9'], ['云藤二号=云腾三号', '云腾三号'],
    ['云藤二=云腾三', '云腾三'], ['云藤六=云腾六', '云腾六十'],
  ]) assert.equal(glossary(hints).correct(input), input)
  assert.equal(glossary('云藤7=云腾7,韵腾8').correct('云腾7'), '云藤7')
  assert.deepEqual(termBudget('云藤7,云腾8,云腾二号').terms, ['云藤7', '云腾8', '云腾二号'])
})

test('分开列词不改变已有正文推荐，不把来自人物或另一型号的子串视为新词条', () => {
  for (const text of ['工具名为雾城。', '现场使用「雾城」。']) {
    const doc = sheet([entry('雾城')], { text })
    assert.ok(recommendedTerms(doc).has(doc.terms[0]))
    const live = select(doc)
    assert.equal(hints(live), '雾城')
    assert.equal(hints(safePresentation({ ...live, sections: [{ ...doc.sections[0], text: '系统改名。' }] })), '')
  }
  for (const text of ['主持人云藤上台。', '申请人云藤。', '主持人叫云藤。', '设备名为云藤八号。', '图例中标注云藤7。'])
    assert.equal(hints(select(sheet([entry('云藤')], { text }))), '')
  assert.equal(hints(select(sheet([entry('云藤2')], { text: '系统名为韵腾2。' }))), '')
  assert.equal(hints(select(sheet([entry('云藤12')], { text: '项目叫云藤十二号。' }))), '')
  const standalone = select(sheet([entry('光栅角', { kind: '专业术语' })]))
  assert.equal(hints(standalone), '光栅角')
  assert.equal(presentationHints(standalone, '色相=光栅角'), '色相=光栅角')
})

test('短编号只新增同音否决，数字、中文读数和逐位念法不能为另一拼法消歧', () => {
  for (const [num, reading] of [['7', '七'], ['12', '十二'], ['12', '一二'],
    ['105', '一百零五'], ['012', '零一二'], ['-7', '-7']]) {
    const name = '云藤' + num, other = '韵腾' + reading, alias = '云腾' + num
    assert.equal(glossary(name + '=' + alias + ',' + other).correct(alias), alias)
    const outline = [name, other].map(label => ({ label, points: [] }))
    assert.deepEqual(buildAsrContext({ outline }, { local: true }).terms, [])
    assert.deepEqual(buildAsrContext({ outline, hints: name }, { local: true }).terms, [name])
  }
  assert.deepEqual(frame(select(sheet([entry('测线一百二十三号'), entry('测线007')]))),
    { 测线一百二十三号: 5, 测线007: 5 })
})

test('手填及别名中的敏感标识在预览和送帧前整项隐藏，不连带删去普通短编号', () => {
  for (const privateEntry of ['联系人甲', '家庭地址甲', '工号三十一', '编号一二三四五六',
    '点位=一二〇二三四五六七八九', '记录１\u200b２３４５', '账号甲', '病历号三']) {
    const raw = '测距圈9,' + privateEntry + ',截面二号'
    assert.deepEqual(termBudget(raw).terms, ['测距圈9', '截面二号'])
    assert.equal(contextPayload(null, raw).hints, '测距圈9,截面二号')
    assert.deepEqual(buildAsrContext({ hints: raw }).terms, ['测距圈9', '截面二号'])
  }
})
