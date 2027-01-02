import assert from 'node:assert/strict'
import test from 'node:test'
import { imageFileTitle, noticeFile } from '../src/materialHint.js'
import { imageContext, noticeTarget, reattachRetry } from '../src/materialIssues.js'
import { checkMessage, checkSummary, imageChecks, imageWarning, rememberImageReason } from '../src/imageReview.js'
import { lonePrintLine, verifiedPrintLine } from '../src/smallPrint.js'
import { nativePrintSource } from '../src/blankRuling.js'
import { scanReview } from '../src/materialPrivacy.js'

test('同一节的图片按各自位置说明出处，核对提示不回显讲者的名称', () => {
  const detail = '原文件里的自定义说明'
  for (const [source, reason] of [
    ['source', /文件名/], ['caption', /图注/], ['object', /对象/], ['section', /章节/],
    ['next', /下一张图/], ['document', /整份资料/], ['documentSource', /文档文件名/],
    ['hidden', /隐藏页/], ['conflict', /同图/], ['retry', /原来的配图/],
  ]) {
    const text = imageWarning(3, { source, scan: 'unclear', name: detail })
    assert.match(text, /第 4 张图/)
    assert.match(text, reason)
    assert.match(text, /核对/)
    assert.match(text, /仅自己/)
    assert.match(text, /仅手动/)
    assert.ok(!text.includes(detail))
    assert.notEqual(text, imageWarning(4, { source, scan: 'unclear', name: detail }))
  }
  const chapters = [{ id: 'a', title: detail }, { id: 'b', title: detail, page: 8 }]
  assert.equal(imageContext({}, 3, { sectionId: 'a' }, chapters), '原图来自文件 3 · 关联第 1 节')
  assert.equal(imageContext({}, 2, { sectionId: 'b' }, chapters), '原图来自文件 2 · 关联第 8 页')
  assert.equal(imageContext({ conflict: true }, 3, { sectionId: 'b' }, chapters), '冲突来自文件 3')
  assert.equal(imageContext({}, 1, undefined, chapters), '')
  for (const [visibility, pattern] of [['auto', /自动展示.*仍有效/], ['manual', /手动上屏/], ['private', /现为「仅自己」/]])
    assert.match(imageWarning(1, { source: 'conflict', visibility }), pattern)
  const held = Object.freeze({ visibility: 'private', title: '同名', reviewReason: 'sensitive' })
  const other = { ...held }
  rememberImageReason(held, 'next')
  const checks = imageChecks({ sections: [], cards: [held, other] })
  assert.match(checkMessage(held, checks.get(held)), /下一张图.*仅自己.*遮盖/)
  assert.doesNotMatch(checkMessage(other, checks.get(other)), /下一张图/)
  assert.match(checkSummary(imageChecks({ sections: [], cards: [held] })), /下一张图/)
  assert.doesNotMatch(checkSummary(checks), /同名|下一张图/)
  assert.doesNotMatch(JSON.stringify(held), /下一张图|next/)
})

test('单独导入、漏图重选和本机识字都不得把敏感文件名当成可展示的图名', () => {
  for (const file of ['联系人资料.png', '标牌' + ' '.repeat(100) + '不得外发.jpg',
    '封面_未授权.webp', '纹样_do-not-publish.png', 'user@invalid.test.png',
    '压缩册/藏品\u202e.png', 'file:///directory/display.png', '像素%40例图.png']) {
    assert.equal(imageFileTitle(file), '')
    assert.equal(noticeFile(file), '此文件')
    assert.ok(!imageWarning(0, { scan: 'unclear', name: file }).includes(file))
  }
  assert.equal(imageFileTitle('资料/北厅 内部结构.png'), '北厅 内部结构')
  assert.equal(imageFileTitle('航道' + ' '.repeat(170) + '巡查图.jpg'), '航道')
  assert.equal(imageFileTitle('航道' + ' '.repeat(170) + '请勿投影.jpg'), '')
  assert.equal(imageFileTitle('书页插画' + ' '.repeat(100) + '第三稿.jpg'), '书页插画')
  assert.match(imageWarning(2, { scan: 'scanned' }), /第 3 张图.*识字.*授权/)
  assert.match(imageWarning(2, { scan: 'skipped' }), /跳过/)
  assert.match(imageWarning(2, { scan: 'unavailable' }), /未能完成/)
  assert.match(imageWarning(2, { scan: 'animated' }), /每一帧/)
  const link = { sectionId: 'd', title: '原图说明', limited: true, limitedBy: 'next' }
  const owner = { id: 'd', title: '标题' }
  const result = reattachRetry({ standalone: true, images: [{ title: '新图名称' }] }, link, { sections: [owner] })
  assert.equal(result.images[0].title, link.title)
  assert.ok(result.images[0].limited)
  assert.equal(result.images[0].limitedBy, 'next')
  const target = noticeTarget({ link, serial: 4, label: '未授权_手稿.jpg', text: '' }, 2, [owner])
  assert.doesNotMatch(target.label, /未授权|手稿|原图说明/)
  assert.match(target.label, /文件 2.*问题 4/)
})

function raster(inverse = false) {
  const width = 181, height = 84
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const u = (x - 46) % 13, v = y - 35
    const ink = x >= 46 && x < 98 && v >= 0 && v < 12 && u < 11 &&
      (u === 1 || u === 9 || v === 0 || v === 5 || v === 11 || u === v)
    const shade = ink !== inverse ? 38 : 224
    data.set([shade, shade, shade, 255], (y * width + x) * 4)
  }
  return { data, width, height }
}

test('完整的单行小字可在两种底色上请求复读，另一处笔画、同亮度彩点、透明像素和残图不能借用这一行', () => {
  for (const dark of [false, true]) {
    const image = raster(dark)
    const before = image.data.slice()
    const line = lonePrintLine(image)
    assert.equal(line?.depth, 12)
    assert.equal(line.span, 50)
    assert.deepEqual(image.data, before)
    for (const mark of [[180, 180, 180, 255], [224, 224, 224, 254],
      dark ? [98, 8, 38, 255] : [164, 254, 224, 255]]) {
      const data = before.slice()
      data.set(mark, 4 * (image.width * 6 + 145))
      assert.equal(lonePrintLine({ ...image, data }), undefined)
    }
    assert.equal(lonePrintLine({ ...image, data: before.subarray(4) }), undefined)
  }
  assert.equal(nativePrintSource('data:image/gif;base64,Qg==', 200, 80), false)
  assert.equal(nativePrintSource('data:image/png;base64,FA==', 200, 80), false)
  assert.equal(nativePrintSource('data:image/jpeg;base64,/9j/', 1801, 400), false)
})

test('整行复读不以标题或单次分数解锁，任何分歧、否定、转述、改口和未解释的字迹都保留核对', () => {
  const line = lonePrintLine(raster())
  const prior = [{ text: '' }, { text: '投梭 方向', confidence: 51 }]
  const a = { text: '投梭方向', confidence: 95 }, b = { ...a, confidence: 92 }
  assert.equal(scanReview(prior[1]), 'unclear')
  assert.ok(verifiedPrintLine(line, prior, a, b))
  for (const readings of [[], [{ text: '' }], [...prior, { text: '别的说明' }], [...prior, { text: '@' }],
    [...prior, { text: '投梭方向', sensitive: true }], [{ text: '投梭方向', unclear: true }]])
    assert.equal(verifiedPrintLine(line, readings, a, b), false)
  for (const next of [undefined, { ...b, confidence: 89 }, { ...b, confidence: 101 },
    { ...b, text: '投梭位置' }, { ...b, error: true }, { ...b, sensitive: true }])
    assert.equal(verifiedPrintLine(line, prior, a, next), false)
  for (const text of ['仅供个人', '禁止上屏', '更正图例', '引述原文', '他说明天', '展图编号7', '投梭', '温度变化图表']) {
    const read = { text, confidence: 98 }
    assert.equal(verifiedPrintLine(line, [read], read, read), false)
  }
})
