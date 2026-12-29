import test from 'node:test'
import assert from 'node:assert/strict'
import { draftHints } from '../server/local.js'
import { sessionSpellings, venueHint } from '../src/phonetics.js'

test('unrelated Latin words and people keep their own spelling across topic and speaker changes', () => {
  const spell = sessionSpellings('Pat Lee、SPRING、Echo')
  assert.equal(spell('软件叫 PatLee。').text, '软件叫 Pat Lee。')
  for (const phrase of ['同事 PatLee 今天出差。', '我叫 echo。', 'spring 是一个季节。', '刚才的是 PatLee 同学。'])
    assert.deepEqual(spell(phrase), { text: phrase, changes: [] })
  assert.equal(spell('品牌叫 spring。').text, '品牌叫 SPRING。')
  assert.equal(spell('这个平台不叫 spring。').text, '这个平台不叫 spring。')
  assert.equal(sessionSpellings('Map Set、MapSet')('应用叫 mapset。').text, '应用叫 mapset。')
})

test('venue hints depend on the facility actually spoken and one applicable local spelling', () => {
  for (const [place,heard,kind] of [
    ['春安镇','椿安镇','体育馆'], ['百林县','柏琳县','档案馆'],
    ['明州区','名洲区','科技馆'], ['平湖市','萍湖市','体育馆'], ['海原区','海源区','文化馆']
  ]) {
    assert.equal(draftHints(place, heard+kind), place+kind)
    assert.equal(venueHint([place+kind], heard+kind), place+kind)
    for (const words of [[], [place,'临溪'+place.at(-1)], [place,'别的'+kind]])
      assert.equal(venueHint(words, heard+kind), '')
    for (const phrase of [heard, heard+'，'+kind, heard+kind+'旁边', '并非'+heard+kind])
      assert.equal(venueHint([place],phrase), '')
    assert.equal(sessionSpellings(place)(heard+kind).text,heard+kind)
  }
})
