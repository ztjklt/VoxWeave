import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas } from '@napi-rs/canvas'
import { privateCopy } from '../src/posterPrivacy.js'
import { keepPrivateCopy, manualCard, releaseRecommendations } from '../src/presentationGrant.js'
import { revoked } from '../src/engine/publication.js'
import { audienceMap } from '../src/engine/audienceMap.js'
import { recommendedCards } from '../src/recommendedCards.js'
import { presentationCue } from '../src/presentation.js'
import { make, decode, edit, display, frame } from './fixtures/mask-region-cases.js'

const title = '湖岸测量图'
const sheet = () => {
  const canvas = createCanvas(1200, 500), g = canvas.getContext('2d')
  g.fillStyle = '#fbfbfb'
  g.fillRect(0, 0, 1200, 500)
  g.fillStyle = '#de007b'
  g.fillRect(50, 58, 60, 25)
  g.fillRect(1100, 150, 3, 62)
  return canvas
}
const original = c => ({ id: 'original', title, keywords: '', visibility: 'auto', src: c.toDataURL('image/png') })
function begin(canvas) {
  const ui = edit(original(canvas), canvas)
  assert.ok(ui.click('遮盖隐私'))
  ui.drag([45, 50], [114, 91])
  assert.ok(ui.click('再遮一处'))
  return ui
}
const ask = '请看' + title + '的遮盖版。'

test('两处遮盖保留窄框和抬手终点，检查接收方解码后的每个敏感像素及预览一致性', async () => {
  for (const thin of [true, false]) {
    const canvas = sheet(), ui = begin(canvas)
    if (thin) ui.drag([1104, 215], [1099, 149])
    else ui.drag([1087, 138], [1096, 165], [1110, 224])
    assert.ok(ui.click('预览副本'))
    const preview = ui.preview()
    assert.ok(ui.click('另存已遮盖副本'))
    const [parent, copy] = keepPrivateCopy([original(canvas)], 0, ui.saved(), 'copy')
    assert.ok([parent, copy].every(c => c.visibility === 'private'))
    const closed = frame([parent, copy], ask)
    assert.equal(closed.posters.length, 0)
    assert.equal(recommendedCards(closed.desk.presentation).size, 0)
    const active = frame([parent, manualCard(copy, 'auto')], ask)
    assert.equal(active.posters.length, 1)
    assert.ok(active.posters[0].image === preview && !JSON.stringify(active.packet).includes(parent.src))
    assert.equal(active.posters[0].posterMasked, true)
    assert.ok(!JSON.stringify(audienceMap(active.packet.data)).includes('data:image/'))
    const pixels = (await decode(active.posters[0].image)).getContext('2d')
    for (const rect of [[50, 58, 60, 25], [1100, 150, 3, 62]]) {
      const data = pixels.getImageData(...rect).data
      assert.ok(data.every((v, i) => v === [23, 46, 42, 255][i % 4]))
    }
    assert.deepEqual([...pixels.getImageData(500, 45, 1, 1).data], [251, 251, 251, 255])
    const reopened = releaseRecommendations(active.desk.presentation)
    assert.ok(frame(reopened.cards, ask).posters[0].image === preview)
    for (const choice of ['manual', 'private']) {
      const denied = frame([parent, manualCard(copy, choice)], ask, active.projection)
      assert.ok(revoked(active.rights, denied.rights))
      assert.ok(!denied.posters.length && !JSON.stringify(denied.packet).includes(preview))
    }
  }
})

test('中断、失去捕获和零宽框均不能悄悄只存第一处，允许撤销或重画', () => {
  for (const event of ['PointerCancel', 'LostPointerCapture', 'PointerUp']) {
    const ui = begin(sheet())
    ui.event('PointerDown', 1099, 140)
    ui.event('PointerMove', 1110, 222)
    ui.event('PointerUp', 1110, 222, 2)
    assert.equal(ui.click('预览副本'), false)
    ui.event(event, 1099, 222)
    assert.equal(ui.click('预览副本'), false)
    assert.ok(ui.click('撤销') && ui.click('预览副本') && ui.click('继续修改'))
    ui.drag([1095, 130], [1115, 230])
    assert.ok(ui.click('预览副本') && ui.click('另存已遮盖副本'))
    assert.equal(ui.saved().reviewReason, 'masked')
  }
})

test('点名遮盖版时，缺席、被收回、只给别名或标题冒充都不准改放原图', () => {
  const canvas = sheet(), raw = original(canvas)
  const part = privateCopy(canvas, [[0, 0, 1, .5]], true, make)
  const copy = keepPrivateCopy([raw], 0, part, 'hidden')[1]
  for (const ending of ['的遮盖版', '的脱敏版', '打码后的版本', '隐去号码的部分', '去掉姓名的版本']) {
    const line = '请看' + title + ending + '。'
    for (const c of [raw, { ...raw, title: title + ending }, { ...raw, keywords: title + ending }])
      assert.equal(presentationCue(line, [c, copy]), null)
  }
  assert.equal(frame([raw], '请看' + title + '|的遮盖版。').posters.length, 0)
  assert.equal(frame([raw], '请看已打码的|' + title + '。').posters.length, 0)
  for (const tail of ['|的', '|的遮', '的打', '|的遮|盖版。', '的 redacted 版本。', '的 masked copy。'])
    assert.equal(frame([raw], '请看' + title + tail).posters.length, 0, tail)
  assert.ok(frame([raw], '请看' + title + '|的右上角。').posters[0]?.image === raw.src)
  assert.equal(frame([raw], '请看' + title + '的裁剪选区。').posters.length, 0)
  assert.equal(presentationCue('请看' + title, [raw, copy]), raw)
  const mosaic = { ...raw, title: '马赛克拼贴图' }
  assert.equal(presentationCue('请看马赛克拼贴图的右上角。', [mosaic]), mosaic)
})

test('先遮后裁和先裁后遮只匹配唯一获准的末级图，重开、撤回、同名竞争、拒绝外扩', async () => {
  for (const firstMask of [true, false]) {
    const c = sheet(), raw = original(c)
    const cut = [[.01, .01, .98, .96]], mask = [[0, 0, 1, .53]]
    const one = privateCopy(c, firstMask ? mask : cut, firstMask, make)
    const two = privateCopy(await decode(one.src), firstMask ? cut : mask, !firstMask, make)
    const [parent, sub, last] = keepPrivateCopy(keepPrivateCopy([raw], 0, one, 'part'), 1, two, 'final')
    const active = manualCard(last, 'auto')
    const name = title + (firstMask ? '的遮盖版的选区' : '的选区的遮盖版')
    const line = '请看' + name + '的右下角。'
    const deck = [parent, sub, active]
    const { posters, packet, rights, projection } = frame(deck, line)
    assert.ok(posters.length === 1 && posters[0].image === two.src)
    assert.ok(posters[0].posterPartial && posters[0].posterMasked && posters[0].posterFocus === 'se')
    assert.ok(![raw.src, one.src].some(s => JSON.stringify(packet).includes(s)))
    const stop = line + '|请撤下这张图。'
    const retired = frame(deck, stop, projection)
    assert.ok(revoked(rights, retired.rights) && !JSON.stringify(retired.packet).includes(two.src))
    assert.equal(frame(deck, stop).posters.length, 0)
    assert.ok(frame(deck, line + '|他们说请撤下这张图。').posters[0]?.image === two.src)
    for (const cards of [[raw, manualCard(sub, 'auto')], [raw, manualCard(sub, 'auto'), last],
      [sub, parent, active], [parent, sub, active, { ...parent, id: 'other' }]]) {
      assert.equal(presentationCue(line, cards), null)
    }
    for (const cue of ['先别看' + name, '请看' + name + '的完整原图', '请看“' + name + '”'])
      assert.equal(presentationCue(cue, [parent, sub, active]), null)
  }
})

test('同色普通图可放大，只有遮盖的空白区退回已授权整图，手选往返不改图源', async () => {
  const c = createCanvas(400, 248), g = c.getContext('2d')
  g.fillStyle = '#fefefe'
  g.fillRect(0, 0, 400, 248)
  const copy = privateCopy(c, [[.63, .65, .91, .81]], true, make)
  const node = { image: copy.src, posterFocus: 'se', poster: true, id: 'point' }
  const bitmap = await decode(copy.src)
  assert.equal(display(node, bitmap)().images.length, 2)
  const show = display({ ...node, posterMasked: true }, bitmap)
  assert.deepEqual(show().images, [copy.src])
  const hand = { posterRegion: [.25, .25, .75, .75] }
  const detail = show(hand)
  assert.deepEqual(detail.area, hand.posterRegion)
  assert.deepEqual(detail.images, [copy.src, copy.src])
  assert.deepEqual(show({ ...hand, posterWhole: true }).images, [copy.src])
  assert.deepEqual(show(hand), detail)
  const thin = privateCopy(c, [[.72, .68, .725, .9]], true, make)
  const narrow = display({ ...node, image: thin.src, posterMasked: true }, await decode(thin.src))
  assert.deepEqual(narrow().images, [thin.src])
})

test('不等宽图表的栏缝被遮盖穿过时仍按实测边界取右上图，不按纸张中心切半', async () => {
  const c = createCanvas(400, 280), g = c.getContext('2d')
  g.fillStyle = '#fefefe'
  g.fillRect(0, 0, 400, 280)
  g.fillStyle = '#243754'
  for (const [left, right] of [[12, 263], [279, 391]]) {
    for (const [top, bottom] of [[37, 119], [137, 268]]) {
      g.fillRect(left, top, (right - left) / 2, 4)
      g.fillRect(left + 5, top + 8, 2, bottom - top - 10)
      g.fillRect(left + 5, bottom - 4, right - left - 7, 2)
      for (let x = left + 12; x < right - 11; x += 13) {
        const h = (x * 3) % (bottom - top - 24) + 12
        g.fillRect(x, bottom - 5 - h, 7, h)
      }
    }
  }
  const { src } = privateCopy(c, [[.62, .29, .73, .39]], true, make)
  const render = display({ id: 'board', image: src, posterFocus: 'ne', posterMasked: true }, await decode(src))
  const { images, area } = render()
  assert.ok(images.length === 2 && images.every(value => value === src))
  const expected = [279 / 400, 37 / 280, 391 / 400, 119 / 280]
  assert.ok(area?.every((v, i) => Math.abs(v - expected[i]) < .03))
})
