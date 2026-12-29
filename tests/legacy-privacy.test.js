import test from 'node:test'
import assert from 'node:assert/strict'
import { legacyProjection, modelSource, publicImageTerm } from '../src/legacyPublication.js'
import { publicHistory, sceneAllowed } from '../src/publicHistory.js'
import { publicationRights, revoked } from '../src/engine/publication.js'
import { contextPayload } from '../src/asrSession.js'
import { analysisInput } from '../src/meetingGraph.js'
import { writerContext } from '../src/topicFlow.js'
import { stageView } from '../src/editorial.js'
import { missingImageCredit, publicMap } from '../src/publicMap.js'
import { candidates } from '../src/publicPhotoSearch.js'
import { publicStageGraph } from '../src/stageGraph.js'
import { cueList, snapshot } from '../src/playbook.js'
import { interviewRows, makeCard } from '../src/interview.js'
import { repairPreview, repairTicket } from '../src/repair.js'
import { reportSource } from '../src/ai.js'
import { liveMarkdown } from '../src/live.js'
import { textCanvas, homeTitle } from '../src/launch.js'
import { createShadow } from '../src/engine/adapters.js'
import { projectStage } from '../src/engine/project.js'
import { spokenRevision } from '../src/engine/spokenEdits.js'
import { detectRepair } from '../server/asrRepair.js'
import { pendingProjection } from '../src/reportPolicy.js'
import { publishScene } from '../src/composition.js'
import { explicitRemoval } from '../src/withdrawal.js'
import { presentationCue } from '../src/presentation.js'
import { manualCard, keepPrivateCopy } from '../src/presentationGrant.js'

test('选区只随自身手选名称出现，不能借私有原图、重名、否定、引述或还原请求上屏', () => {
  const whole = { id: 'w', src: 'whole-image', title: '春季土层图', keywords: '', visibility: 'auto' }
  const [original, crop] = keepPrivateCopy([whole], 0, { src: 'crop-image', region: [0.1, 0.2, 0.4, 0.7] }, 'part')
  const active = { ...manualCard(crop, 'auto'), keywords: '春季土层图，岩层切片' }
  const exact = '请看春季土层图局部。'
  const cards = [original, active]
  assert.equal(presentationCue(exact, [original, crop]), null)
  assert.equal(presentationCue(exact, cards), active)
  assert.equal(presentationCue('请看岩层切片。', cards), active)
  for (const phrase of [
    '请看春季土层图。', '他们说过，春季土层图局部。', '请看“春季土层图局部”。',
    '这是引述。' + exact, '不要看。' + exact, '还原春季土层图局部。',
    '恢复春季土层图局部。', '请看春季土层图局部的完整原图。', exact + '现在切回原图。',
  ]) assert.equal(presentationCue(phrase, cards), null, phrase)
  assert.equal(presentationCue(exact, cards, '先不要，'), null)
  assert.equal(presentationCue('请看春季土层图。', [active]), null)
  for (const altered of [
    { ...active, src: original.src }, { ...active, quickGranted: true },
    { ...active, sectionId: 'elsewhere' }, manualCard(active, 'private'),
  ]) assert.equal(presentationCue(exact, [original, altered]), null)
  for (const extra of [original, active, whole])
    assert.equal(presentationCue(exact, [...cards, { ...extra, id: 'another', src: 'different' }]), null)
})

const privateName = '墨流螺纹'
const publicName = '沙丘工坊'
const fixture = (flag = {}) => ({
  id: 'fixture', writer: 'local', saving: false, page: 0,
  title: privateName, subtitle: privateName + '的故事',
  records: [
    { speaker: '何雨', text: privateName + '的故事。', at: '00:04', ...flag },
    { speaker: '苏合', text: publicName + '恢复营业。', at: '00:07' },
  ],
  outline: [
    { topicId: 't1', label: privateName, points: [privateName + '的故事'] },
    { topicId: 't2', label: publicName, points: [publicName + '恢复营业'] },
  ],
  sources: { [privateName]: [0], [publicName]: [1] },
  photos: { [privateName]: { src: 'data:image/png;base64,old' } },
  desk: { notes: privateName },
})
function frames(s) {
  const view = legacyProjection(stageView(s))
  return { view, rights: publicationRights(s, view, view.legacyRows, !!s.hideNames) }
}
const shot = (s, i) => snapshot({
  kind: 'quote', theme: 'ink', source: '原文', text: s.records[i].text, speaker: s.records[i].speaker,
}, { indices: [i] }, s, s.records, 1 + i)

test('宾语前置的独立撤回会清除旧发言后续的模型、手记和投影引用，保留原始历史', () => {
  for (const command of [
    '刚刚这句话我收回。', '刚才我说的那句话，我撤回。', '前面那一条发言，我们撤回了。',
    '上一句，请删掉。', '刚刚的提议我收回！', '刚才那一段内容请取消展示。', '上一个数字我们收回。',
    '请撤回刚才那句话。', '我收回上一句。',
  ]) {
    const live = fixture()
    const previous = frames(live)
    live.records.push({ speaker: '苏合', text: command, at: '00:10' })
    const { view, rights } = frames(live)
    assert.equal(explicitRemoval.test(command), true, command)
    assert.ok(revoked(previous.rights, rights), command)
    const source = modelSource(live)
    for (const data of [source, contextPayload(live), reportSource(live), liveMarkdown(live),
      publicMap(view.fallback), publicStageGraph(view.fallback)]) {
      const text = JSON.stringify(data)
      assert.ok(!text.includes(publicName) && !text.includes(command), command)
      assert.ok(text.includes(privateName), '相邻发言应当保留 ' + command)
    }
    assert.equal(live.records[1].text, publicName + '恢复营业。')
  }
  for (const line of [
    '不确定上一句我是否收回。', '刚才这句话我收回吗？', '上一句我不撤回。', '如果这句话我收回，怎么办？',
    '这句话我收回以后又补了一条。', '他刚才说“这句话我收回”。', '刚刚的提议我收回不了。',
    '刚刚客户的收据我收回。', '大家建议上一个数字我们收回。', '上一句的意见由他撤回。', '我收回欠款。',
  ]) assert.equal(explicitRemoval.test(line), false, line)
})

for (const [key, value] of Object.entries({
  private: true, withdrawn: true, draft: true, partial: true, final: false,
  speakerReview: 'restart', provisional: true, repair: {}, gapReview: true, captionCheck: true,
  hidden: true, unverified: true, review: true, checking: true, visibility: 'private',
})) {
  test('原版同一来源检查覆盖投影、上下文、工作台、回放、校对与纪要 ' + key, () => {
    const original = fixture()
    const s = fixture({ [key]: value })
    const saved = structuredClone(s)
    const { view, rights } = frames(s)
    const { fallback: publicLive } = view
    const { records } = publicLive
    const source = modelSource(s)
    const rows = interviewRows(records)
    const archives = [shot(original, 0), shot(original, 1)]
    const history = publicHistory(view, archives)
    const outputs = {
      projector: publicMap(publicLive), field: publicStageGraph(publicLive), context: contextPayload(s),
      input: analysisInput(source), previous: writerContext(source.outline, ''), ai: reportSource(s),
      markdown: liveMarkdown(s), history, prompt: rows, cards: cueList(records, publicLive, false).deck,
    }
    for (const [name, data] of Object.entries(outputs)) {
      const packet = JSON.stringify(data)
      assert.ok(!packet.includes(privateName), name + ' 泄露')
      assert.ok(packet.includes(publicName), name + ' 误删合法信息')
    }
    assert.ok(revoked(frames(original).rights, rights))
    assert.equal(history.length, 1)
    assert.equal(archives.length, 2)
    assert.equal(archives[1], history[0])
    assert.equal(sceneAllowed(view, archives[0].scene, [0]), false)
    assert.equal(sceneAllowed(view, archives[0].scene, [1]), false)
    assert.equal(sceneAllowed(view, archives[1].scene, [1]), true)
    assert.equal(makeCard(rows, 0, -1, privateName, true), null)
    assert.equal(makeCard(rows, 1, 0, publicName, true), null)
    assert.equal(makeCard(rows, 1, -1, publicName, true).answer.text, publicName)
    assert.equal(publicImageTerm(view, privateName), false)
    assert.equal(publicImageTerm(view, '何雨'), false)
    assert.equal(publicImageTerm(view, publicName), true)
    assert.equal(repairPreview(repairTicket(s, 0), s, view), null)
    assert.equal(repairPreview(repairTicket(s, 1), s, view).text, s.records[1].text)
    assert.deepEqual(s, saved)
  })
}

test('粘贴撤回和未公开的原句只保留于本机，邻句的原始编号不移动', async () => {
  const lines = [privateName + '的故事。', '撤回上一句。', publicName + '恢复营业。']
  for (const writer of ['excerpt', 'deepseek', 'qwen']) {
    const calls = []
    const result = await textCanvas({ text: lines.join('\n'), writer, title: privateName }, async (action, body) => {
      calls.push({ action, body })
      assert.equal(body.text, lines[2])
      assert.ok(!JSON.stringify(body).includes(privateName))
      return { outline: [{ label: publicName, points: [lines[2]] }] }
    })
    assert.equal(calls.length, writer === 'excerpt' ? 0 : 1)
    assert.deepEqual(result.records.map(row => row.text), lines)
    assert.equal(legacyProjection(result).available(0), false)
    assert.equal(legacyProjection(result).available(1), false)
    assert.equal(legacyProjection(result).available(2), true)
    assert.ok(!JSON.stringify(publicMap(legacyProjection(result).fallback)).includes(privateName))
    await assert.rejects(textCanvas({ text: lines.slice(0, 2).join('\n'), writer }, assert.fail), /不公开/)
  }
})

test('原版锁屏保留无关追加，编辑、丢失引用、撤图和撤回使旧版本失效', () => {
  const s = fixture()
  const { rights } = frames(s)
  const append = { ...s, records: [...s.records, { text: '今天正常营业。' }] }
  assert.equal(revoked(rights, frames(append).rights), false)
  const edited = fixture()
  edited.records[0].speaker = '林森'
  assert.ok(revoked(rights, frames(edited).rights))
  assert.ok(revoked(rights, frames({ ...s, photos: {} }).rights))
  assert.ok(revoked(rights, frames({ ...s, hideNames: true }).rights))
  assert.ok(revoked(rights, frames({ ...s, records: s.records.slice(1) }).rights))
  assert.ok(revoked(rights, frames({ ...s, records: [...s.records, { text: '撤回上一句。' }] }).rights))
  assert.equal(publicHistory(frames(edited).view, [shot(s, 0)]).length, 0)
  assert.equal(legacyProjection(s, []).available(0), false)
  assert.equal(legacyProjection(s, [{ text: '旧版本' }]).available(0), false)
})

test('新版与原版锁屏均不能把已撤下的封面、分支、原位或本机资料库图片留在投影', () => {
  const src = 'data:image/png;base64,TW91bnRhaW4=', other = 'data:image/png;base64,U3Vuc2V0'
  const source = 'https://commons.wikimedia.org/wiki/File:Mountain.png'
  const image = { src, source, license: 'CC0', title: '山景', author: '柳明' }
  const name = '木栈道', text = '木栈道依山而建'
  const board = { id: 'trail', title: '山道沿线', writer: 'local', records: [{ text, at: '00:01' }],
    sources: { [name]: [0] }, autoArt: false, outline: [{ topicId: 't1', label: name, points: [text] }], page: 0 }
  for (const legacy of [false, true]) {
    function frame(s) {
      const journal = createShadow(s.id)
      journal.sync(s.records)
      const projection = legacy ? legacyProjection(stageView(s)) :
        projectStage(stageView(s), journal, { editorProjection: legacyProjection })
      const graph = projection.graph ?? publicMap(projection.fallback)
      return {
        displayed: JSON.stringify(graph).includes(src),
        rights: publicationRights(s, projection, projection.legacyRows || journal.rows, false, graph),
      }
    }
    for (const target of ['cover', 'topic', 'anchored', 'library']) {
      function apply(pic) {
        if (target === 'library') return { ...board, autoArt: true, library: [{ src: pic.src, caption: name, tags: [name] }] }
        if (target === 'cover') {
          const { src, ...rest } = pic
          return { ...board, cover: src, coverSource: rest }
        }
        return { ...board, photos: { [name]: { ...pic, ...(target === 'anchored' && { anchor: text }) } } }
      }
      const start = frame(apply(image))
      assert.equal(start.displayed, true)
      const later = { ...apply(image), records: [...board.records, { text: '沿河可以散步。' }] }
      assert.equal(revoked(start.rights, frame(later).rights), false)
      assert.equal(revoked(start.rights, frame(apply({ ...image, notes: '仅讲者' })).rights), false)
      const gone = target === 'library' ? [{ ...apply(image), autoArt: false }] :
        [apply({ ...image, source: null }), apply({ ...image, license: null })]
      for (const after of [board, apply({ ...image, src: other }), ...gone]) {
        const current = frame(after)
        assert.equal(current.displayed, false)
        assert.equal(revoked(start.rights, current.rights), true)
      }
      if (target !== 'library')
        assert.ok(revoked(start.rights, frame(apply({ ...image, author: '贺枝' })).rights))
    }
  }
})

test('未标注来源的旧标题、错指的要点和过期图片不得再次出现在回放', () => {
  const s = fixture({ private: true })
  s.outline.push({ label: '旧版本', points: [privateName] })
  s.outline.push({ label: '错指', points: ['内容'], pointSources: [0] })
  s.sources.错指 = [1]
  const { view } = frames(s)
  assert.deepEqual(view.fallback.outline.map(b => b.label), [publicName])
  assert.equal(sceneAllowed(view, { kind: 'quote', text: privateName }, []), false)
  assert.equal(sceneAllowed(view, { kind: 'illustration', text: publicName, img: 'data:image/png;base64,old' }, [1]), false)
  assert.equal(sceneAllowed(view, { kind: 'brainstorm', label: '记录', items: [{ text: privateName }] }), false)
  assert.equal(sceneAllowed(view, { kind: 'poll', label: '是否参加', options: [{ label: '参加', count: 4 }] }), true)
  assert.equal(sceneAllowed(view, { kind: 'quote', text: publicName }, [99]), false)
})

test('新版画布与旧版出口共享同一批次的权限，原文待核事件仍会另行拦截', () => {
  for (const flags of [{ withdrawn: true }, { captionCheck: true }, { repair: true }, { hidden: true },
    { unverified: true }, { visibility: 'private' }, { gapReview: true }, { provisional: true }]) {
    const session = fixture(flags)
    const desk = stageView(session)
    const journal = createShadow(session.id)
    journal.sync(session.records, [])
    const view = projectStage(desk, journal, { editorProjection: legacyProjection })
    assert.equal(view.editor.available(0), false)
    assert.equal(view.editor.available(1), true)
    assert.ok(view.blocked.has(0))
    assert.ok(!view.blocked.has(1))
    assert.ok(!JSON.stringify(view.graph).includes(privateName))
    assert.ok(!JSON.stringify(publicMap(view.editor.fallback)).includes(privateName))
    assert.deepEqual(publicMap(view.editor.fallback), publicMap(legacyProjection(desk, journal.rows).fallback))
    assert.doesNotMatch(JSON.stringify(view.graph), /legacyRows|editor|private|journal/)
  }
})

test('定稿自纠可先在本地修正旧值，但原始口误、待核、隐私和已选择略过的片段不发模型', () => {
  const before = '东库库存42件。', after = '东库库存更正为59件。'
  const repair = detectRepair(after, [before])
  assert.ok(repair.selfCorrection)
  const row = { text: after, repair, recorded: true }
  const s = {
    id: 'local-fix', title: '本月库存', speech: 'aliyun', writer: 'deepseek',
    records: [{ text: before, recorded: true }, row],
    outline: [{ topicId: 't1', label: '库存', points: ['东库库存42件'], pointSources: [0] }],
    sources: { 库存: [0] },
  }
  const journal = createShadow(s.id)
  journal.sync(s.records)
  assert.equal(pendingProjection(row, false), false)
  assert.equal(pendingProjection(row, true), true)
  assert.equal(pendingProjection({ ...row, checking: true }), true)
  assert.equal(pendingProjection({ ...row, private: true }), true)
  assert.equal(modelSource(s).available(1), false)
  assert.ok(!JSON.stringify(reportSource(s)).includes(after))
  assert.ok(!JSON.stringify(contextPayload(s)).includes(after))
  assert.deepEqual(spokenRevision(s, [1], journal.rows)?.outline?.[0]?.points, ['东库库存59件'])
  assert.equal(spokenRevision({ ...s, cleanTurns: true }, [1], journal.rows)?.outline, undefined)
})

test('无题导入和本机照片仅发布画面使用的字段，外部照片保留来源署名', () => {
  const s = fixture()
  const meta = { path: 'private-path', notes: 'private-notes', tags: ['private-tags'], caption: 'private-file' }
  const local = { src: 'data:image/png;base64,content', ...meta }
  const photos = {
    [privateName]: local,
    [publicName]: {
      src: 'data:image/png;base64,safe', title: '公开题图', author: '赵舟', license: 'CC0',
      source: 'https://commons.wikimedia.org/wiki/File:Workshop.png', ...meta,
    },
  }
  const input = { ...s, photos }
  assert.equal(homeTitle('file'), '录音画布')
  assert.equal(homeTitle('file', ' 织布故事 '), '织布故事')
  const snapshot = publicMap(input)
  assert.deepEqual(snapshot.photos[privateName], { src: local.src })
  assert.equal(snapshot.photos[publicName].author, '赵舟')
  assert.equal(snapshot.photos[publicName].license, 'CC0')
  assert.match(liveMarkdown(input), /赵舟 · CC0/)
  assert.doesNotMatch(JSON.stringify(snapshot) + liveMarkdown(input), /private-/)
  assert.equal(input.photos[privateName].notes, 'private-notes')
})

test('本机路径、远端网址及旧版场景中的文件地址不能作为观众图片，原始副本原样保留', () => {
  const original = fixture()
  for (const src of ['/Users/speaker/private-path.jpg', 'file:///tmp/private-path.png',
    'C:\\Users\\speaker\\private-path.png', 'https://example.org/private-path.jpg',
    '/art/../private-path.png', '/art/ink-bike.webp?private-path', 'private-path.png']) {
    const live = { ...original, cover: src, photos: { [publicName]: { src } } }
    const scene = { kind: 'illustration', text: publicName, img: src, theme: 'ink' }
    const view = legacyProjection(live)
    const projected = [publicMap(live), publicStageGraph(live), publishScene(scene, 'ink'),
      ...cueList(view.fallback.records, view.fallback, false).deck]
    assert.doesNotMatch(JSON.stringify(projected), /private-path/)
    assert.equal(sceneAllowed(view, scene, [1]), false)
    assert.equal(live.cover, src)
    assert.equal(live.photos[publicName].src, src)
  }
  for (const src of ['/relay/scene.webp', '/art/ink-bike.webp', 'data:image/png;base64,AAA=']) {
    const live = { ...original, cover: src, photos: { [publicName]: { src } } }
    const scene = { kind: 'illustration', text: publicName, img: src, theme: 'ink' }
    const map = publicMap(live)
    assert.equal(map.cover, src)
    assert.equal(map.photos[publicName].src, src)
    assert.equal(sceneAllowed(legacyProjection(live), scene, [1]), true)
    assert.equal(publishScene(scene, 'ink').img, src)
  }
})

test('内置旧图允许本机文字备注，许可、个人路径和远端来源不能当成备注处理', () => {
  for (const src of ['/relay/hand-drawn.webp', '/art/ink-bike.webp']) {
    const item = { src, source: '讲者速写', anchor: '说明' }
    const data = v => ({ ...fixture(), cover: src, coverSource: v, photos: { [publicName]: v } })
    const view = publicMap(data(item))
    assert.equal(view.cover, src)
    assert.equal(view.photos[publicName].src, src)
    assert.doesNotMatch(JSON.stringify(view) + liveMarkdown(data(item)), /讲者速写/)
    assert.equal(missingImageCredit(data(item)), false)
    for (const patch of [
      { source: '/Users/sandbox/caption.jpg' }, { source: 'https://private.example.org/caption' },
      { source: 'file:///tmp/private.png' }, { source: '不要公开' }, { license: 'CC0' },
      { author: '甲' }, { credit: 'Commons · River' }, { preview: 'https://example.org/file' },
    ]) {
      const bad = data({ ...item, ...patch })
      assert.equal(missingImageCredit(bad), true)
      assert.equal(publicMap(bad).cover, null)
      assert.equal(publicMap(bad).photos[publicName], null)
    }
    const bitmap = data({ ...item, src: 'data:image/png;base64,AAA=' })
    assert.equal(publicMap(bitmap).photos[publicName], null)
  }
})

test('旧外部图来源或许可不明时封面和分支一起拦，不能擦掉署名继续使用', () => {
  const src = 'data:image/png;base64,QlJJREdF'
  const base = { title: '大桥', author: '何山', license: 'Public domain',
    source: 'https://commons.wikimedia.org/wiki/File:Bridge.jpg' }
  for (const patch of [
    { source: 'https://127.0.0.1:1000/family/photo.jpg' },
    { source: 'https://private.example.org/share/family.png' },
    { source: base.source + '?temporary=private' }, { source: base.source + '%2Fsecret' },
    { source: base.source + '%0aentry' }, { source: '' }, { source: undefined },
    { author: '私密材料' }, { title: '/Users/example/private.png' },
    { license: '' }, { license: 'CC BY-SA 4.0' },
  ]) {
    const tagged = { ...base, ...patch }
    const live = { ...fixture(), cover: src, coverSource: tagged, photos: { [publicName]: { src, ...tagged } } }
    assert.ok(missingImageCredit(live))
    for (const map of [publicMap(live), publicMap(legacyProjection(live).fallback)]) {
      assert.equal(map.cover, null)
      assert.equal(map.photos[publicName], null)
      assert.doesNotMatch(JSON.stringify(map), /temporary|family|QlJJREdF/)
    }
    assert.doesNotMatch(liveMarkdown(live), /配图来源|family|private|CC BY-SA/)
    assert.equal(live.photos[publicName].src, src)
  }
})

test('两个真实图库缩略图域都以有许可的 Commons 文件页为准，保留原始署名', () => {
  const source = 'https://commons.wikimedia.org/wiki/File:%E8%88%B9_%E8%88%B6.png'
  const src = 'data:image/png;base64,QlJJREdF'
  for (const host of ['upload', 'thumb']) {
    const [image] = candidates({ query: { pages: { 1: {
      title: 'File:船 舶.png',
      imageinfo: [{ descriptionurl: source, thumburl: 'https://' + host + '.wikimedia.org/images/Test.png',
        extmetadata: { Artist: { value: '许雁' }, LicenseShortName: { value: 'CC0 1.0' } } }],
    } } } })
    const live = { ...fixture(), cover: src, coverSource: image, photos: { [publicName]: { src, ...image } } }
    const display = publicMap(live)
    assert.equal(missingImageCredit(live), false)
    assert.equal(display.cover, src)
    assert.equal(display.photos[publicName].author, '许雁')
    assert.equal(display.photos[publicName].source, source)
    assert.doesNotMatch(JSON.stringify(display), /thumb\.wikimedia|upload\.wikimedia/)
    assert.match(liveMarkdown(live), /许雁 · CC0 1.0 · https:\/\/commons\.wikimedia\.org/)
  }
})
