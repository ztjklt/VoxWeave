import { syntheticMobile } from './fixtures/privacy.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import { pixelBox, privateCopy } from '../src/posterPrivacy.js'
import { scanReview, sensitivePrint } from '../src/materialPrivacy.js'
import { importNotices } from '../src/materialIssues.js'
import { organizeMaterials } from '../src/materialIntake.js'
import { preparePresentation } from '../src/presentationMaterials.js'
import { applyRecommendations } from '../src/presentationGrant.js'
import { recommendedCards } from '../src/recommendedCards.js'
import { safePresentation } from '../src/presentation.js'

const make = () => createCanvas(1, 1)
const pixel = (ctx,x,y) => Array.from(ctx.getImageData(x,y,1,1).data)
const file = (name, bytes) => new File([bytes],name)
const readImage = async f => 'data:image/png;base64,' + Buffer.from(await f.arrayBuffer()).toString('base64')
const caption = '潮间带剖面'
const note = file('地貌.md','# 地貌\n![' + caption + '](剖面.png)')
const panel = file('剖面.png',createCanvas(24,24).toBuffer('image/png'))
const empty = () => preparePresentation({})

for (let i=0;i<10;i++) {
  test('only selected pixels reach a crop, redacted areas are an opaque new bitmap ' + i, async () => {
    const w = 77 + i * 3, h = 53 + i
    const canvas = createCanvas(w, h)
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#ee0229'
    ctx.fillRect(0,0,w,h)
    const choice = [(4 + i + .3)/w, 4.1/h, (w - 12.4)/w, (h - 3.4)/h]
    const inside = [5 + i, 5, w - 13 - (5 + i), h - 4 - 5]
    assert.deepEqual(pixelBox(choice,w,h),inside)
    ctx.fillStyle = '#348c3b'
    ctx.fillRect(...inside)
    const crop = privateCopy(canvas,[choice],false,make)
    const image = await loadImage(crop.src)
    assert.equal(image.width,inside[2])
    assert.equal(image.height,inside[3])
    const result = createCanvas(image.width,image.height).getContext('2d')
    result.drawImage(image,0,0)
    const data = result.getImageData(0,0,image.width,image.height).data
    for(let p=0;p<data.length;p+=4){
      assert.equal(data[p],52)
      assert.equal(data[p+1],140)
      assert.equal(data[p+2],59)
      assert.equal(data[p+3],255)
    }
    assert.deepEqual(crop.region,choice)
    // The receiving device decodes the PNG by itself, with no CSS or clip.
    const boxes = [[0,0,5.1/w,6.1/h],[(w-9.1)/w,(h-9.1)/h,1,1]]
    const masked = privateCopy(canvas,boxes,true,make)
    assert.equal(masked.reviewReason,'masked')
    assert.ok(!Object.hasOwn(masked,'region'))
    const decoded = await loadImage(masked.src)
    const restored = createCanvas(w,h).getContext('2d')
    restored.drawImage(decoded,0,0)
    const color=[23,46,42,255]
    for (const [x,y] of [[0,0],[5,6],[w-1,h-1],[w-10,h-10]]) assert.deepEqual(pixel(restored,x,y),color)
    for (const [x,y] of [[6,6],[5,7],[w-11,h-10],[w-10,h-11]]) assert.deepEqual(pixel(restored,x,y),pixel(ctx,x,y))
    assert.notEqual(masked.src,canvas.toDataURL('image/png'))
  })
}
test('reversed, out of bounds, partial, or nonfinite masks never return the original', () => {
  for(const b of [[0,0,0,0],[1,1,0,0],[0,0,1.001,1],[NaN,0,1,1],[0,0,1],[-.02,0,.5,1]]) {
    assert.equal(privateCopy(createCanvas(40,40),[[0,0,.1,.1],b],true,make),undefined)
    assert.equal(pixelBox(b,30,30),undefined)
  }
  assert.equal(pixelBox([0,0,.01,.01],30,30),undefined)
})
for (const confidence of [0, 1, 10, 25, 33, 46, 55, 70, 76, 79]) {
  test('low confidence on a picture with a linked, readable chapter is held ' + confidence, async () => {
    const {doc, warnings} = await organizeMaterials(empty(),[note,panel],{
      readImage,
      recognize:async(_,__,opts)=>{
        assert.equal(opts.inspect,true)
        return {text:'额外说明',confidence}
      },
    })
    const card=doc.cards[0]
    assert.equal(card.reviewReason,'unclear')
    assert.equal(card.visibility,'private')
    assert.equal(recommendedCards(doc).size,0)
    assert.equal(warnings.length,1)
    assert.ok(!JSON.stringify(doc).includes('额外说明'))
    assert.equal(applyRecommendations(doc,{terms:new Set(),cards:new Map([[card,'额外说明']])}).cards[0],card)
    assert.equal(safePresentation(doc).cards[0].reviewReason,'unclear')
  })
}
test('sensitive signal blocks approval even with high line confidence or an empty main reading', () => {
  for(const text of ['私密','私 人','仅供内部','保密','机密','请勿外传','隐私','手机号码','密钥','机 密','私密資料',
                    'PRIVATE','internal only','do not show','ＰＡＳＳＷＯＲＤ','０１２３-４５６-７８９',[syntheticMobile.slice(0,3),syntheticMobile.slice(3,7),syntheticMobile.slice(7)].join(' ')]){
    assert.equal(sensitivePrint(text),true,text)
    assert.equal(scanReview({text,confidence:99}),'sensitive')
  }
  assert.equal(scanReview({empty:true,sensitive:true}),'sensitive')
  assert.equal(scanReview({text:'新闻',confidence:85,sensitive:true}),'sensitive')
  assert.equal(scanReview(null),'unavailable')
})
test('missing markdown image can be replaced locally without importing the text or a sibling twice',async()=>{
  const issues=[]
  const missing = await organizeMaterials(empty(),[note],{readImage,onIssue:v=>issues.push(v)})
  const [failure]=importNotices(missing.warnings,issues)
  assert.equal(failure.link.sectionId,missing.doc.sections[0].id)
  assert.equal(failure.retry,undefined)
  const restored = await organizeMaterials(missing.doc,[panel],{readImage,link:failure.link})
  assert.equal(restored.doc.sections.length,1)
  assert.equal(restored.doc.cards.length,1)
  assert.equal(restored.doc.cards[0].sectionId,missing.doc.sections[0].id)
  assert.equal(restored.doc.cards[0].title,caption)
  const duplicate = await organizeMaterials(restored.doc,[panel],{readImage,link:failure.link})
  assert.equal(duplicate.doc,restored.doc)
  assert.match(duplicate.warnings[0],/重复图片/u)
  await assert.rejects(organizeMaterials(empty(),[panel],{readImage,link:failure.link}),/原章节/)
})
test('literal text cannot stand in for an attachment marker or make a web request',async()=>{
  const text='示意 \uE0001\uE001\n![仅作说明](https://example.invalid/hidden.png)'
  const d=await organizeMaterials(empty(),[file('材料.md',text)],{readImage})
  assert.ok(d.doc.sections[0].text.includes('\uE0001\uE001'))
  assert.equal(d.doc.cards.length,0)
  assert.ok(!JSON.stringify(d.doc).includes('example.invalid'))
})
