import assert from 'node:assert/strict'
import test from 'node:test'
import { openingFields, termPreview } from '../src/launchReview.js'
import { homeTitle, textCanvas } from '../src/launch.js'
import { privateTerm, publicHints } from '../src/terms.js'
import { presentationHintList } from '../src/presentationMaterials.js'
import { contextPayload } from '../src/asrSession.js'
import { buildAsrContext } from '../server/asrContext.js'
import { transcriptionSettings } from '../server/speech.js'

const ordinary = ['River Lab', 'New York', '福州市', 'Qwen3', 'GPU H100', '轨道X320', 'D4400', '冠羽 3.5']
const sensitive = ['仅限内部计划', '私密词汇', '私密=微风', '海浪=密码', 'API Key', '住址海口路',
  '验证号码１２３４５', '秘密@example.invalid', 'private project', '保密单据', '手机号一二三']
const desk = {
  sections: [
    { id: 'one', share: true, title: '标题甲', text: '春天湖边有白塔' },
    { id: 'two', share: true, private: true, title: '标题乙', text: '落雪松香' },
    { id: 'three', share: false, title: '标题丙', text: '石灯笼' },
  ],
  terms: [
    { name: '北驿', selected: true, sectionId: 'one', reading: '北翼', aliases: '白枝' },
    { name: '梅痕', selected: true, sectionId: 'two', reading: '梅恒' },
    { name: '旧绣', selected: true, excluded: true },
    { name: '林中', selected: false },
    { name: '晚舟', selected: true, private: true },
    { name: '木锦', selected: true, reading: '私密读法' },
  ],
  cards: [
    { visibility: 'private', name: '沿岸松林' }, { visibility: 'manual', name: '旧船' },
    { visibility: 'auto', name: '云朵' }, { visibility: 'auto', name: '露水', region: {} },
  ],
}
const art = {
  prepared: true, ...presentationHintList(desk, ['Word Lab=星河', ...sensitive].join(',')),
  options: { desk: { presentation: desk }, startFill: { photos: true, grant: { provider: 'gemini' } } },
}
const voice = { mode: 'voice', title: '公开试讲', explore: true, writer: 'deepseek', speech: 'aliyun' }

test('资料和手填的敏感提示都不进入开场、动态提示或上游，正常多词、地名和三四位型号保持原样', () => {
  for (const name of ordinary) assert.equal(privateTerm(name), false, name)
  for (const name of sensitive) assert.equal(privateTerm(name), true, name)
  const input = [...ordinary, ...sensitive].join(',')
  const preview = termPreview(input, sensitive)
  assert.ok(sensitive.every(s => !JSON.stringify(preview).includes(s)))
  assert.deepEqual(preview.terms, ordinary)
  const api = contextPayload(null, input)
  const expected = ordinary
  assert.equal(api.hints, ordinary.join(','))
  assert.equal(publicHints(input), api.hints)
  const model = buildAsrContext(api)
  assert.deepEqual(model.terms, expected)
  assert.deepEqual(transcriptionSettings(input).keywords, expected)
  assert.deepEqual(transcriptionSettings(input, model).keywords, expected)
})

test('检查表只显示所选专名、读音、章节和原图序号，隐藏别名、私有来源与原文', () => {
  const preview = openingFields(art, voice)
  assert.deepEqual(preview.terms, ['Word Lab', '北驿', '北翼', '木锦'])
  assert.deepEqual(preview.hotwords, preview.terms)
  assert.deepEqual(preview.chapters, [1])
  assert.deepEqual(preview.images, [{ number: 3, region: false }, { number: 4, region: true }])
  assert.equal(preview.topicWords, true)
  assert.equal(preview.photos, true)
  assert.equal(preview.drawing, 'gemini')
  assert.equal(preview.omitted, sensitive.length + 3)
  assert.doesNotMatch(JSON.stringify(preview), /星河|梅痕|梅恒|旧绣|林中|晚舟|私密|白枝|春天|落雪|石灯|沿岸|云朵|露水|标题甲/)
  assert.deepEqual(buildAsrContext({ hints: publicHints(art.hints) }).terms, preview.terms)
  assert.deepEqual(transcriptionSettings(art.hints).keywords, preview.terms)
})

test('切换服务后首次热词和关键词仍与实际语音服务一致，未授权的检索和生图不混用', () => {
  const hints = Array.from({ length: 26 }, (_, i) => '河湾' + i).join(',')
  const fields = {
    ...art, hints, prepared: false, options: { startFill: { photos: true } },
  }
  const expected = buildAsrContext({ hints })
  for (const speech of ['aliyun', 'openai', 'gemini', 'whisper', 'whisper-speakers']) {
    const data = openingFields(fields, { ...voice, speech, writer: 'openai' })
    assert.deepEqual(data.terms, expected.terms)
    assert.deepEqual(data.hotwords, speech === 'aliyun' ? Object.keys(expected.hotwords) : [])
    assert.deepEqual(data.keywords, speech === 'openai' ? transcriptionSettings(hints, expected).keywords : [])
    assert.deepEqual(data.images, [])
    assert.equal(data.topicWords, false)
    assert.equal(data.photos, true)
    assert.equal(data.drawing, undefined)
  }
  const file = openingFields({ ...fields, options: { startFill: { grant: { provider: 'gemini' } } } },
    { ...voice, mode: 'file', title: homeTitle('file') })
  assert.equal(file.photos, false)
  assert.equal(file.drawing, 'gemini')
  assert.equal(file.topicWords, false)
  assert.equal(file.title, '录音画布')
})

test('粘贴模式检查中的文字、标题与请求内容完全一致，包括撤回和私密过滤', async () => {
  const args = { ...voice, mode: 'text', speech: 'local',
    text: '保留这一段。' + '\n' + '木窗已拆除。' + '\n' + '撤回上一句。' + '\n' + '保留最后一句。' }
  const preview = openingFields(art, args)
  let requests = 0
  await textCanvas(args, async (_, body) => {
    requests++
    assert.equal(body.text, preview.text)
    assert.equal(body.title, preview.title)
    return { outline: [{ label: '木工', points: ['保留这一段'] }] }
  })
  assert.equal(requests, 1)
  assert.deepEqual(preview.terms, [])
  assert.equal(preview.topicWords, false)
  assert.doesNotMatch(preview.text, /木窗|撤回/)
  assert.match(preview.text, /保留最后一句/)
})

test('超过 600 字的词在省略敏感词后也不提前或被截成另一个可用词', () => {
  const hints = '私密词,青叶=' + '读'.repeat(588) + ',高原实验室,盐湖'
  const preview = termPreview(hints)
  const actual = contextPayload(null, hints)
  assert.deepEqual(preview.terms, ['青叶'])
  assert.deepEqual(buildAsrContext(actual).terms, ['青叶'])
  assert.doesNotMatch(actual.hints, /私密|高原|盐湖/)
})
