import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { strToU8, zipSync } from 'fflate'
import { indexMaterials, appendMaterials } from '../src/presentationImport.js'
import { preparePresentation } from '../src/presentationMaterials.js'
import { safePresentation } from '../src/presentation.js'

const file = (name, data, type = '') => new File([data], name, { type })
const zip = (entries) =>
  zipSync(
    Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, typeof v === 'string' ? strToU8(v) : v])),
  )
const read = async (f) =>
  'data:' + f.type + ';base64,' + Buffer.from(await f.arrayBuffer()).toString('base64')
const a = createCanvas(6, 3).toBuffer('image/png')
const b = createCanvas(8, 6).toBuffer('image/png')
const empty = () => preparePresentation({})

test('ZIP 保留子目录关联，忽略系统文件，只在同包内解析 Markdown 相对图片', async () => {
  const events = []
  const batch = await indexMaterials(
    [
      file(
        '材料.zip',
        zip({
          '第一章/开场.md': '# 集市\n![北门](./图/入口.png)',
          '第一章/图/入口.png': a,
          '第二章/开场.markdown': '# 青山\n![远山](图/入口.png)',
          '第二章/图/入口.png': b,
          '__MACOSX/._笔记.txt': 'ignored',
          '第一章/.DS_Store': 'ignored',
          '._图片.png': b,
          '第一章/.隐藏.txt': 'ignored',
        }),
      ),
      file('另一份.zip', zip({ '第一章/开场.md': '# 另一章\n![包外](图/入口.png)' })),
    ],
    null,
    { onProgress: (n, total) => events.push(n / total) },
  )
  assert.equal(batch.sections.length, 3)
  assert.equal(batch.warnings.length, 1)
  assert.match(batch.warnings[0], /包外/u)
  assert.equal(events[0], 0)
  assert.equal(events.at(-1), 1)
  assert.deepEqual(
    events,
    events.toSorted((a, b) => a - b),
  )
  const { doc, warnings } = await appendMaterials(empty(), batch.sections, read)
  assert.deepEqual(warnings, [])
  assert.deepEqual(
    doc.cards.map((c) => [c.title, c.sectionId, c.visibility]),
    [
      ['北门', doc.sections[0].id, 'private'],
      ['远山', doc.sections[1].id, 'private'],
    ],
  )
  assert.ok(doc.cards[0].src.endsWith(a.toString('base64')))
  assert.ok(doc.cards[1].src.endsWith(b.toString('base64')))
  assert.deepEqual(safePresentation(doc), doc)
})

test('损坏包、越界路径、嵌套包、超限或未知文件有提示，同批剩余资料可继续整理', async () => {
  const batch = await indexMaterials([
    file('损坏.zip', 'error'),
    file(
      '混合.zip',
      zip({
        '../越界.txt': '不可见',
        'C:/系统.txt': '不可见',
        '第二层.zip': zip({ '信息.txt': '不可见' }),
        '过大.txt': new Uint8Array(1024 * 1024 + 1),
        '示意图.svg': '<svg/>',
        '资料.csv': '名称,数量\n跑道,6',
      }),
    ),
    file('又一份.txt', '新资料'),
  ])
  assert.equal(batch.warnings.length, 6)
  assert.ok(batch.warnings.some((w) => w.includes('越界.txt')))
  assert.ok(batch.warnings.some((w) => w.includes('过大.txt')))
  assert.deepEqual(
    batch.sections.map((s) => s.text),
    ['名称,数量\n跑道,6', '新资料'],
  )
})

test('加密标志即使出现在不压缩的文本上也不读取', async () => {
  const data = zipSync({ '资料.txt': strToU8('隐藏文字') }, { level: 0 })
  const view = new DataView(data.buffer, data.byteOffset)
  const at = view.getUint32(data.length - 6, true)
  data[at + 8] |= 1
  data[6] |= 1
  const batch = await indexMaterials([file('加密.zip', data)])
  assert.equal(batch.sections.length, 0)
  assert.match(batch.warnings[0], /解密/u)
})

test('无扩展名剪贴板图片、空 MIME 图片和常用文本编码可以混合追加，保留手工改过的词', async () => {
  const batch = await indexMaterials([
    file('截图', a, 'image/png'),
    file('现场.PNG', b),
    file('表格.tsv', Buffer.from('\ufeff产品\t数量\n演示台\t５', 'utf16le')),
    file('原文.txt', new Uint8Array([0xd6, 0xd0, 0xce, 0xc4])),
    file('听写.srt', '1\n00:00:01,500 --> 00:00:02,000\n清晨\n\n2\n00:00:04,500 --> 00:00:06,000\n黄昏'),
    file('字幕.vtt', 'WEBVTT\n\n00:00.000 --> 00:01.000\n字幕内容'),
    file('明细.json', '{"参加人数":12}'),
    file('短句', '一句话', 'text/plain'),
  ])
  assert.deepEqual(batch.warnings, [])
  const base = preparePresentation({ outline: '原来的 Bright River' })
  const term = base.terms.find((t) => t.name === 'Bright River')
  Object.assign(term, { selected: true, aliases: '明河' })
  const history = structuredClone(base),
    events = []
  const { doc } = await appendMaterials(base, batch.sections, read, {
    onProgress: (d, t) => events.push(d / t),
  })
  assert.equal(events.at(-1), 1)
  assert.equal(events[0], 0)
  assert.equal(doc.cards.length, 2)
  assert.ok(doc.terms.some((t) => t.name === 'Bright River' && t.aliases === '明河' && t.selected))
  assert.deepEqual(base, history)
  assert.deepEqual(
    doc.sections.slice(1).map((s) => s.text),
    ['产品\t数量\n演示台\t５', '中文', '清晨\n黄昏', '字幕内容', '{"参加人数":12}', '一句话'],
  )
  assert.deepEqual(doc, safePresentation(doc))
})

test('表格只提取可见单元格保存值，隐藏表、行、列、公式正文和外链不参与', async () => {
  const data = zip({
    'xl/workbook.xml':
      '<workbook xmlns:r="urn:r"><sheets><sheet r:id="A" name="宁夏"/><sheet r:id="B" name="隐藏表" state="veryHidden"/><sheet r:id="C" name="附件"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':
      '<Relationships><Relationship Id="A" Target="worksheets/sheet1.xml"/><Relationship Id="B" Target="worksheets/sheet2.xml"/><Relationship Id="C" Target="https://example.invalid/file" TargetMode="External"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><t>站点</t></si><si><t>私人内容</t></si></sst>',
    'xl/worksheets/sheet1.xml':
      '<worksheet><cols><col min="3" max="3" hidden="1"/></cols><sheetData><row><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>产量</t></is></c><c r="C1" t="s"><v>1</v></c></row><row><c r="A2" t="inlineStr"><is><t>固原</t></is></c><c r="B2"><f>SUM(B3:B5)</f><v>28</v></c></row><row hidden="true"><c r="A3"><v>999</v></c></row></sheetData></worksheet>',
    'xl/worksheets/sheet2.xml':
      '<worksheet><sheetData><row><c r="A1" t="s"><v>1</v></c></row></sheetData></worksheet>',
  })
  const result = await indexMaterials([file('数据.xlsx', data)])
  assert.equal(result.warnings.length, 1)
  assert.match(result.warnings[0], /外部/u)
  assert.deepEqual(
    result.sections.map((s) => [s.title, s.text]),
    [['宁夏', '站点 · 产量\n固原 · 28']],
  )
})

test('取消索引时释放 PDF，取消读图不会改动原文档', async () => {
  let count = 0
  const a1 = new AbortController()
  const index = indexMaterials(
    [file('文档.pdf', 'fake')],
    async () => {
      a1.abort()
      return {
        sections: [],
        warnings: [],
        dispose: () => {
          count++
        },
      }
    },
    { signal: a1.signal },
  )
  await assert.rejects(index, { name: 'AbortError' })
  assert.equal(count, 1)
  const b1 = new AbortController()
  const base = empty()
  const batch = await indexMaterials([file('照片.png', a)])
  await assert.rejects(
    appendMaterials(
      base,
      batch.sections,
      async (f) => {
        b1.abort()
        return read(f)
      },
      { signal: b1.signal },
    ),
    { name: 'AbortError' },
  )
  assert.deepEqual(base, empty())
})

test('ZIP 内支持回到上级目录取图，但不能越过压缩包根目录', async () => {
  const batch = await indexMaterials([
    file(
      '说明.zip',
      zip({
        './稿件/说明.md': '# 介绍\n![说明图](../照片/公开图.png)\n![越界](../../照片/公开图.png)',
        './照片/公开图.png': a,
      }),
    ),
  ])
  assert.deepEqual(
    batch.sections[0].images.map((i) => i.title),
    ['说明图'],
  )
  assert.equal(batch.warnings.length, 1)
  assert.match(batch.warnings[0], /越界/u)
})

test('中途取消不得继续读取其余图片或触发最终完成', async () => {
  const controller = new AbortController()
  const batch = await indexMaterials([
    file(
      '多图.zip',
      zip({
        '讲稿.md': '# 第一节\n![一](a.png)\n![二](b.png)',
        'a.png': a,
        'b.png': b,
      }),
    ),
  ])
  const history = []
  let reads = 0
  await assert.rejects(
    appendMaterials(
      empty(),
      batch.sections,
      async (f) => {
        reads++
        return read(f)
      },
      {
        signal: controller.signal,
        onProgress: (d, t) => {
          history.push([d, t])
          if (d === 2) controller.abort()
        },
      },
    ),
    { name: 'AbortError' },
  )
  assert.deepEqual(history, [
    [0, 3],
    [1, 3],
    [2, 3],
  ])
  assert.equal(reads, 1)
})
