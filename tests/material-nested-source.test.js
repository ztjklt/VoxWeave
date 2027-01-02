import test from 'node:test'
import assert from 'node:assert/strict'
import { strToU8, zipSync } from 'fflate'
import { outlineSections } from '../src/presentationImport.js'
import { organizeMaterials, undoImport } from '../src/materialIntake.js'
import { preparePresentation, presentationHints } from '../src/presentationMaterials.js'
import { applyRecommendations, manualCard } from '../src/presentationGrant.js'
import { recommendedCards } from '../src/recommendedCards.js'
import { recommendedTerms } from '../src/recommendedTerms.js'
import { presentationCue, safePresentation } from '../src/presentation.js'

const pack = (entries, name = '导览.zip') => new File([zipSync(Object.fromEntries(
  Object.entries(entries).map(([path, v]) => [path, typeof v === 'string' ? strToU8(v) : v]),
))], name)
const photo = (title, data = 'a') => new File([data], title + '.png', { type: 'image/png' })
const readImage = async file => 'data:image/png;base64,' + btoa(await file.text())
const blank = () => preparePresentation({})
async function add(files, options = {}, doc = blank()) {
  const issues = []
  const result = await organizeMaterials(doc, files, {
    readImage, recognize: async () => ({ empty: true }), onIssue: i => issues.push(i), ...options,
  })
  return { ...result, issues }
}
const approve = doc => safePresentation(JSON.parse(JSON.stringify(applyRecommendations(doc, {
  cards: recommendedCards(doc), terms: recommendedTerms(doc),
}))))
const image = (doc, data) => doc.cards.find(c => c.src === 'data:image/png;base64,' + btoa(data))
const left = '南坡地形图', right = '滨河步道图'

test('嵌套 ZIP 不直接展开。按原提示重新选择时继承外层限用范围，独立导入同一对象不继承', async () => {
  const inner = pack({ '册/讲义.md': '# 山道\n山名为「青麓峰」。\n![南坡地形图](a.png)', '册/a.png': 'a' }, '内册.zip')
  const bytes = new Uint8Array(await inner.arrayBuffer())
  for (const [name, folder, restricted] of [
    ['仅供内部.zip', '会务', true], ['合辑.zip', '仅供评审查阅', true], ['合辑.zip', '场馆内部结构', false],
  ]) {
    const outer = pack({ [folder + '/展品/内册.zip']: bytes, '普通说明.txt': '山路。' }, name)
    const { preview } = await add([outer], { preview: true })
    assert.deepEqual(preview.sections.map(s => s.text), ['山路。'])
    const partial = await add([], { batch: preview, selection: preview.sections })
    assert.match(partial.warnings[0], /不展开嵌套/u)
    const { doc } = await add([inner], { link: partial.issues[0].link }, partial.doc)
    const active = approve(doc)
    assert.equal(active.cards.length, 1)
    assert.equal(!!active.cards[0].quickGranted, !restricted)
    assert.equal(presentationHints(active).includes('青麓峰'), !restricted)
    assert.doesNotMatch(JSON.stringify(doc), /展品\/|\.zip|仅供评审查阅/u)
    assert.ok(approve((await add([inner])).doc).cards[0].quickGranted)
  }
})

test('缺图、解码失败和再次选错原件后，继续按第一项的目录保护补图', async () => {
  for (const missing of [true, false]) {
    const path = '说明/请勿外传/插页/a.png'
    const source = pack({
      '说明/导览.md': '# 手册\n![南坡地形图](请勿外传/插页/a.png)\n![滨河步道图](b.png)',
      ...(!missing && { [path]: 'a' }), '说明/b.png': 'b',
    })
    const partial = await add([source], { readImage: async f => {
      if (f.name === 'a.png') throw Error('解码失败')
      return readImage(f)
    } })
    const retry = await add([photo('错选', 'b')], { link: partial.issues[0].link }, partial.doc)
    // The identical bytes now have conflicting uses. They cannot be granted again by undoing the import.
    assert.equal(image(approve(undoImport(partial.doc, retry.doc)), 'b').visibility, 'private')
    const fixed = await add([photo('另选')], { link: retry.issues[0].link }, retry.doc)
    assert.equal(image(fixed.doc, 'a').title, left)
    assert.equal(image(fixed.doc, 'a').sectionId, partial.doc.sections[0].id)
    assert.equal(image(approve(fixed.doc), 'a').visibility, 'private')
    const direct = await add([photo('正确')], { link: partial.issues[0].link }, partial.doc)
    assert.equal(image(approve(direct.doc), 'b').visibility, 'auto')
  }
})

test('括号、空格、换行和引号内的标点不截断图注，单图提示不排除同章普通邻图', async () => {
  for (const [path, ref, deny] of [
    ['图(一)/a.png', '图(一)/a.png "请勿投影"', true],
    ['图(一)/a.png', '<图(一)/a.png> "请勿投影 (仅供内部)"', true],
    ['图 (一).png', '图 (一).png\n"评审专用，请勿公开"', true],
    ['图(一)/a.png', '图\\(一\\)/a.png (严禁外传)', true],
    ['图 (一).png', '图 (一).png "可公开展示"', false],
    ['图(一)/a.png', '<图(一)/a.png> "按类别展示"', false],
  ]) {
    const source = pack({
      '册/讲义.md': '# 导览\n![南坡地形图](' + ref + ')\n![滨河步道图](b.png)',
      ['册/' + path]: 'a', '册/b.png': 'b',
    })
    const { preview } = await add([source], { preview: true })
    assert.equal(preview.sections.length, 1, ref)
    const { doc } = await add([], { batch: preview, selection: preview.sections })
    assert.equal(doc.cards.length, 2)
    assert.ok(doc.cards.every(c => c.sectionId === doc.sections[0].id && c.visibility === 'private'))
    assert.doesNotMatch(JSON.stringify(doc), /\.png|请勿投影|评审专用/u)
    const active = approve(doc)
    assert.equal(!!image(active, 'a').quickGranted, !deny, ref)
    assert.equal(!!presentationCue('请看南坡地形图。', active.cards), !deny, ref)
    assert.equal(presentationCue('请看滨河步道图。', active.cards)?.title, right)
    assert.equal(manualCard(image(doc, 'a'), 'manual').visibility, 'manual')
  }
})

test('普通的内部构造图保留候选。新来源只撤回同图的一键许可，保留讲者的三种手选', async () => {
  for (const title of ['机身内部结构图', '展馆内部空间图', '机箱内部构造图']) {
    const before = approve((await add([photo(title)])).doc)
    assert.ok(before.cards[0].quickGranted)
    for (const flag of ['仅限项目组阅览', '讲者专用', '严禁复制', '内部结构图_禁止外发']) {
      const copy = pack({ [flag + '/资料/底图.png']: 'a' })
      const { doc } = await add([copy], {}, before)
      assert.equal(doc.cards[0].reviewReason, 'conflict')
      assert.equal(approve(undoImport(before, doc)).cards[0].visibility, 'private')
      for (const choice of ['manual', 'auto', 'private']) {
        const card = manualCard(before.cards[0], choice)
        const next = await add([copy], {}, { ...before, cards: [card] })
        assert.equal(next.doc.cards[0].visibility, choice)
        assert.equal(next.doc.cards[0].excluded, card.excluded)
        assert.ok(next.warnings.some(w => w.includes('核对')))
      }
    }
  }
})

test('限用图注中的专名不能成为相邻原图的提示，讲者仍能读到原图注并手选', async () => {
  for (const label of ['名为「荻香堂」', 'Harbor Atlas']) {
    const source = pack({
      '说明.md': '# 山间\n![' + label + '](a.png "请勿投影")\n![滨河步道图](b.png)',
      'a.png': 'a', 'b.png': 'b',
    })
    const { doc } = await add([source])
    assert.ok(doc.sections[0].text.includes(label))
    assert.equal(presentationHints(approve(doc)), '')
    assert.equal(image(approve(doc), 'b').cueHints, undefined)
    assert.equal(manualCard(image(doc, 'a'), 'manual').title, label)
  }
})

test('无标题全文和文件入口对整份手册的限用提示一致，普通正文仍按原节奏分段', async () => {
  for (const [line, deny] of [['本手册请勿转发。', true], ['本手册供参观者取阅。', false]]) {
    const text = line + '\n下面是一座名为「荻香堂」的院落。'
    const imported = (await add([new File([text], '讲稿.txt')])).doc
    const edited = preparePresentation({ outline: text, sections: outlineSections(text) })
    assert.deepEqual(edited.sections.map(s => s.text), imported.sections.map(s => s.text))
    for (const d of [edited, imported]) assert.equal(presentationHints(approve(d)).includes('荻香堂'), !deny)
  }
})

test('散文件按唯一文件名配图时保留原引用的目录限制，包含编码过的目录和普通对照', async () => {
  const picture = photo('春季庭院图')
  for (const folder of ['请勿公开', '仅限讲者', '内部结构', '南楼']) {
    const note = new File(['# 展园\n![春季庭院图](' + encodeURIComponent(folder) + '/春季庭院图.png)'], '原稿.md')
    const { doc } = await add([note, picture])
    assert.equal(doc.cards[0].sectionId, doc.sections[0].id)
    assert.equal(!!approve(doc).cards[0].quickGranted, ['内部结构', '南楼'].includes(folder))
    assert.ok(!JSON.stringify(doc).includes(encodeURIComponent(folder)))
  }
})

test('限用图注里的连续空白和引导句不能把相邻普通图变成同名候选，缺图时也一样', async () => {
  for (const caption of ['请看南坡地形图。', 'Harbor    Atlas']) for (const missing of [true, false]) {
    const input = pack({
      '图册.md': '# 湖岸\n![' + caption + '](a.png "禁止展示")\n![滨河步道图](b.png)',
      ...(!missing && { 'a.png': 'a' }), 'b.png': 'b',
    })
    const { doc } = await add([input])
    const proposed = approve(doc)
    assert.equal(presentationHints(proposed), '')
    assert.equal(presentationCue('请看南坡地形图。', proposed.cards), null)
    assert.equal(image(proposed, 'b').cueHints, undefined)
    assert.equal(manualCard(image(doc, 'b'), 'manual').visibility, 'manual')
  }
})

test('超出字数或章节数时，只给从受限来源重选的文件传递限制', async () => {
  for (const contents of [
    Array.from({ length: 26 }, (_, i) => '# 说明' + i + '\n' + '山'.repeat(823)),
    Array.from({ length: 245 }, (_, i) => '# 分节' + i + '\n湖畔'),
  ]) for (const folder of ['仅供评审', '讲者使用手册']) {
    const source = pack({ [folder + '/子册/说明.md']: contents.join('\n') })
    const { issues, doc } = await add([source])
    const missed = issues.find(item => item.text.includes('超出'))
    assert.ok(missed?.label)
    const repair = photo('北麓湖畔图')
    const result = await add([repair], { link: missed.link }, doc)
    assert.equal(approve(result.doc).cards[0].visibility, folder === '仅供评审' ? 'private' : 'auto')
    assert.equal(approve((await add([repair])).doc).cards[0].visibility, 'auto')
  }
})

test('收件范围和普通描述分开判定，明确限制优先于内部构造等题材', async () => {
  for (const [folder, limited] of [
    ['内部空间图（仅供团队）', true], ['仅供会务组查阅', true], ['仅供参会人员', true],
    ['内部构造（评审专用）', true], ['讲者使用手册', false], ['本人使用体验图', false],
    ['会务组使用方法', false], ['仅限团队报名', false],
  ]) {
    const { doc } = await add([pack({ [folder + '/图解/北麓湖畔图.png']: 'a' })])
    assert.equal(!!approve(doc).cards[0].quickGranted, !limited, folder)
  }
})

test('再次导入相同章节，缺图重选回到实际保留的章节，预览和直接导入一致', async () => {
  for (const folder of ['请勿公开', '园林图库']) for (const preview of [false, true]) {
    const file = pack({
      '册/内容.md': '# 湖岸景点\n![湖岸观景图](' + folder + '/素材.png)\n![青山游览图](b.png)',
      '册/b.png': 'b',
    })
    const first = await add([file])
    let repeated = await add([file], { preview }, first.doc)
    if (preview) repeated = await add([], { batch: repeated.preview, selection: repeated.preview.sections }, first.doc)
    const link = repeated.issues.find(item => item.link?.sectionId)?.link
    assert.equal(link?.sectionId, first.doc.sections[0].id)
    const { doc } = await add([photo('新原图')], { link }, repeated.doc)
    assert.equal(doc.sections.length, 1)
    assert.equal(image(doc, 'a').title, '湖岸观景图')
    assert.equal(image(doc, 'a').sectionId, doc.sections[0].id)
    assert.equal(image(approve(doc), 'a').visibility, folder === '请勿公开' ? 'private' : 'auto')
    assert.equal(image(approve(doc), 'b').visibility, 'auto')
  }
})
