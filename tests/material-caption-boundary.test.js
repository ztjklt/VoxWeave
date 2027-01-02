import assert from 'node:assert/strict'
import test from 'node:test'
import { strToU8, zipSync } from 'fflate'
import { indexMaterials, indexOffice } from '../src/presentationImport.js'

// Indexing is deliberately before image decoding.
test('长段落分段处的 Markdown 配图不消失，标题不残留内部占位符', async () => {
  for (const length of [847, 848, 849, 850, 851, 1698, 1699]) {
    const text = '纸'.repeat(length) + '![衬板轮廓](纸样.png)继续说明。'
    const batch = await indexMaterials([
      new File([text], '材料.md'), new File(['sample'], '纸样.png', { type: 'image/png' }),
    ])
    const pics = batch.sections.flatMap(s => s.images)
    assert.deepEqual(pics.map(pic => pic.title), ['衬板轮廓'], '前文长度 ' + length)
    assert.equal(batch.sections.filter(s => s.images.length && s.text.includes('衬板轮廓')).length, 1)
    assert.equal(batch.sections.map(s => s.text).join('').replaceAll('\n', ''), '纸'.repeat(length) + '衬板轮廓继续说明。')
    assert.deepEqual(batch.warnings, [])
    batch.dispose()
  }
})

test('Word 同一段中两个绘图各取所属 docPr，不借前图，不覆盖已有图片说明', () => {
  const picture = (id, tag, alt, inner) =>
    '<w:r><w:drawing><wp:' + tag + '><wp:docPr id="' + id + '" ' + alt + '/><a:graphic><a:graphicData>' +
    '<pic:pic><pic:nvPicPr><pic:cNvPr name="Image" ' + inner + '/></pic:nvPicPr>' +
    '<pic:blipFill><a:blip r:embed="r' + id + '"/></pic:blipFill></pic:pic>' +
    '</a:graphicData></a:graphic></wp:' + tag + '></w:drawing></w:r>'
  const body = '<w:document xmlns:w="urn:word" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
    'xmlns:pic="urn:pic" xmlns:r="urn:rels" xmlns:a="urn:draw"><w:body><w:p><w:r><w:t>折线试样</w:t></w:r>' +
    picture(1, 'inline', 'descr="单层折角"', '') + picture(2, 'anchor', 'title="双层折角"', '') +
    picture(3, 'anchor', 'descr="外层描述"', 'descr="保留原图说明"') + picture(4, 'inline', '', '') +
    '</w:p></w:body></w:document>'
  const files = { 'word/document.xml': strToU8(body) }
  let rels = '<Relationships>'
  for (const id of [1, 2, 3, 4]) {
    files['word/media/' + id + '.png'] = Uint8Array.of(id)
    rels += '<Relationship Id="r' + id + '" Target="media/' + id + '.png"/>'
  }
  files['word/_rels/document.xml.rels'] = strToU8(rels + '</Relationships>')
  const { sections, warnings } = indexOffice(zipSync(files), 'docx')
  assert.deepEqual(warnings, [])
  assert.equal(sections.length, 1)
  assert.deepEqual(sections[0].images.map(p => p.title), ['单层折角', '双层折角', '保留原图说明', '折线试样'])
})
