import test from 'node:test'
import assert from 'node:assert/strict'
import { finishImport, readMaterials, undoReceipt } from '../src/materialReceipt.js'
import { preparePresentation } from '../src/presentationMaterials.js'
import { applyRecommendations, manualCard } from '../src/presentationGrant.js'
import { recommendedCards } from '../src/recommendedCards.js'
import { recommendedTerms } from '../src/recommendedTerms.js'

const empty = () => preparePresentation({})
const photo = (value, name = '看台布局') => new File([value], name + '.png', { type:'image/png' })
const paragraph = text => new File([text.trim()], '导入.txt')
const asImage = async file => 'data:image/png;base64,' + btoa(await file.text())
const read = (doc, files, options) => readMaterials(doc, files, {
  readImage: asImage, recognize: async () => ({ empty:true }), ...options,
})
const approve = doc => applyRecommendations(doc, {cards:recommendedCards(doc), terms:recommendedTerms(doc)})

for (const names of [
  ['原图','场馆布局'], ['看台','看台'], ['看台布局','看台布局'],
  ['仅供内部','看台布局'], ['外墙','内部资料'],
]) {
  test('重选后再遇读图中断，下一次重试读取最后选择的文件 · ' + names.join(' / '), async () => {
    const seen = []
    const decode = async f => {
      seen.push(await f.text())
      if (seen.length < 3) throw Error('读图暂时中断')
      return asImage(f)
    }
    const a = photo('first',names[0]), b = photo('second',names[1])
    const start = empty()
    const report = finishImport(null, start, [await read(start,[a], {readImage:decode})])
    const issue = report.notices[0]
    const again = finishImport(report,report.after,
      [await read(report.after,[b],{readImage:decode,link:issue.link})], issue)
    const pending = again.notices[0]
    assert.equal(pending.slot,issue.slot)
    assert.equal(pending.serial,issue.serial)
    assert.equal(pending.retry.name,b.name)
    assert.equal(pending.label, b.name.replace(/\.png$/,''))
    const fixed = finishImport(again,again.after,
      [await read(again.after,[pending.retry],{readImage:decode,link:pending.link})], pending)
    assert.deepEqual(seen,['first','second','second'])
    assert.equal(fixed.after.cards[0].src,await asImage(b))
    const limited = names.some(n => n.includes('内部'))
    assert.equal(fixed.notices.length,limited ? 1 : 0)
    if (limited) {
      assert.match(fixed.notices[0].text,/限用/)
      assert.equal(fixed.after.cards[0].reviewReason, 'sensitive')
    }
    // Short, ambiguous titles keep the normal opt-in rule.
    const direct = approve((await read(empty(),[b])).doc).cards[0].visibility
    assert.equal(approve(fixed.after).cards[0].visibility,limited ? 'private' : direct)
    const undone = undoReceipt(fixed,fixed.after)
    assert.equal(undone.notices[0].retry,pending.retry)
    assert.equal(undone.after.cards.length,0)
  })
}

test('同图限用后，继续撤销可以取回手输原稿，仍不恢复旧的一键许可', async () => {
  const input = (await read(empty(),[photo('old'),photo('manual','河道图'),photo('held','塔楼图')])).doc
  const original = approve(input)
  assert.equal(original.cards[0].visibility,'auto')
  original.cards[1] = manualCard(original.cards[1],'manual')
  original.cards[2] = manualCard(original.cards[2],'private')
  const draft = '  追加一段。  '
  const first = await read(original,[paragraph(draft)])
  const second = await read(first.doc,[paragraph('第二次整理。')])
  const third = await read(second.doc,[photo('old','仅供内部')])
  const r = finishImport(null, original, [first, second, third], undefined, draft)
  const one = undoReceipt(r,r.after)
  assert.equal(one.after.sections.length,1)
  assert.equal(one.history[0]?.draft,draft)
  const two = undoReceipt(one,one.after)
  assert.equal(two.after.sections.length,0)
  for (const report of [r,one,two]) {
    const [a,b,c] = approve(report.after).cards
    assert.equal(a.visibility,'private')
    assert.equal(a.reviewReason,'conflict')
    assert.ok(!a.quickGranted && !a.cueHints)
    assert.equal(b.visibility,'manual')
    assert.equal(c.visibility,'private')
  }
  assert.equal(undoReceipt(two,two.after),undefined)
  assert.equal(original.cards[0].visibility,'auto')
})
