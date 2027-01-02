import test from 'node:test'
import assert from 'node:assert/strict'
import { emptyGrid, strokeCluster } from '../src/materialPrintCheck.js'
import { organizeMaterials } from '../src/materialIntake.js'
import { preparePresentation } from '../src/presentationMaterials.js'
import { recommendedCards } from '../src/recommendedCards.js'
import { manualCard } from '../src/presentationGrant.js'

const width = 312, height = 216
function background() {
  return Uint8Array.from({ length: width * height }, (_, i) =>
    148 + 8 * Math.sin(i / width / 10) + ((i * 17 + i % width * 37) % 19))
}

function stamp(gray, degrees, value) {
  const angle = degrees * Math.PI / 180
  const c = Math.cos(angle), s = Math.sin(angle)
  for (let y = -50; y < 50; y++) for (let x = -50; x < 50; x++) {
    const u = Math.round(x * c + y * s) + 36, v = Math.round(y * c - x * s) + 9
    if (u < 0 || u >= 72 || v < 0 || v >= 18) continue
    const col = u % 18
    if (col < 14 && (col < 2 || col === 6 || col === 12 || v % 7 < 2 || v === col))
      gray[(y + 95) * width + x + 134] = value
  }
}

test('纹理上斜排的明暗两种笔画只触发核查，纯纹理与一根直线不触发', () => {
  for (const degrees of [17, 35, -29, 68, -74]) for (const ink of [32, 235]) {
    const data = background()
    assert.equal(strokeCluster(data, width, height), false)
    stamp(data, degrees, ink)
    const before = data.slice()
    assert.equal(strokeCluster(data, width, height), true, String(degrees))
    assert.deepEqual(data, before)
  }
  const data = background()
  for (let i = 25; i < 182; i++) data[(i + 7) * width + i] = 30
  assert.equal(strokeCluster(data, width, height), false)
})

function grid() {
  const data = new Uint8Array(width * height).fill(245)
  for (let y = 5; y < height - 5; y++) for (let x = 5; x < width - 5; x++)
    if (x % 50 === 5 || y % 35 === 5) data[y * width + x] = 166
  return data
}

test('空表格需要双向长线和平整单元格。角落笔画、同亮度彩字和额外小字都保留警告', () => {
  const data = grid()
  assert.equal(emptyGrid(data, width, height), true)
  assert.equal(emptyGrid(background(), width, height), false)
  const pixels = new Uint8Array(width * height * 4).fill(245)
  pixels[(width * 32 + 38) * 4] = 56
  assert.equal(emptyGrid(data, width, height, pixels), false)
  for (const i of [width * 9 + 13, (height - 4) * width + width - 4]) {
    const sample = data.slice()
    sample[i] = 54
    assert.equal(emptyGrid(sample, width, height), false)
  }
  stamp(data, 23, 90)
  assert.equal(emptyGrid(data, width, height), false)
})

test('空读但有可疑笔画、低置信或有明确限用文字时，给出原图核对提示，不保存猜测，仍能手选', async () => {
  for (const result of [{ empty: true, unclear: true }, { text: '待辨小字', confidence: 51 },
    { text: '严禁复制', confidence: 99 }, { text: '个人得分别展示', confidence: 91 }]) {
    const { doc, warnings } = await organizeMaterials(preparePresentation({}), [new File(['a'], '展品位置图.png')], {
      readImage: async () => 'data:image/png;base64,YQ==', recognize: async () => result,
    })
    assert.equal(doc.sections.length, 0)
    assert.equal(recommendedCards(doc).size, 0)
    assert.ok(warnings.some(w => w.includes('请在原图中核对') && w.includes('仅自己')))
    assert.equal(manualCard(doc.cards[0], 'manual').visibility, 'manual')
    assert.equal(doc.cards[0].visibility, 'private')
  }
})
