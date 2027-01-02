import test from 'node:test'
import assert from 'node:assert/strict'
import { glossary } from '../src/terms.js'
import { sessionSpellings } from '../src/phonetics.js'
import { buildAsrContext } from '../server/asrContext.js'
import { lostVocabulary, narrowAliases, speechHints, vocabularyBook } from '../server/speechPrivacy.js'

test('a short explicit alias is never a substring replacement in another word, model or identifier', () => {
  const book = glossary('云栈=ARC')
  for (const other of [
    'MARCH', 'ARCH', 'MARC', 'ARC2', '2ARC', 'ARC_5', 'XA_ARC', 'ARC-5', 'B-ARC',
    'ARC.NET', 'dev.ARC', 'ARC++', 'ARC#', 'ARC/3', 'ÉARC', 'ARCＺ', 'ARC１２',
    'ARC\u0301', 'A\u0301ARC', 'ARC𝟚', '𝟛ARC', 'ARC𝘻', '𝘷ARC', 'ARC−5', 'ARC‑Pro', 'ARC·N', 'ARC@example.test',
  ]) {
    const text = '对比' + other + '和ARC'
    assert.equal(book.correct(text), '对比' + other + '和云栈', other)
  }
})

test('an approved whole spelling still matches Han adjacency, speech punctuation and space', () => {
  const book = glossary('云栈=ARC')
  for (const text of ['ARC', '看ARC产品', '“ARC”', 'ARC。', 'ARC.', '🌱ARC🪻', 'ARC. Next', 'A, ARC!', '这次选 ARC 标准版']) {
    assert.equal(book.correct(text), text.replace('ARC', '云栈'))
  }
  assert.equal(book.correct('ARC、ARC和MARCH'), '云栈、云栈和MARCH')
  assert.equal(book.correct('arc'), 'arc')
})

test('mixed aliases only need a boundary on their Latin or numeric side', () => {
  const book = glossary('北岸=AZ桥,落架=桥ZD,样机=AR 7')
  assert.equal(book.correct('去AZ桥测试桥ZD，使用AR 7。'), '去北岸测试落架，使用样机。')
  assert.equal(book.correct('YAZ桥、桥ZD2、AR 75、RAR 7'), 'YAZ桥、桥ZD2、AR 75、RAR 7')
})

test('explicit longer variants and existing canonical names still win over shorter fragments', () => {
  const book = glossary('北岸=AR,青釉=AR-6,AR-7,云海=AR Pro')
  assert.equal(book.correct('看AR-6和AR-7、AR Pro和AR。'), '看青釉和AR-7、云海和北岸。')
  assert.equal(book.correct('AR-60、AR-7、AR Proxy、XAR Pro'), 'AR-60、AR-7、AR Proxy、XAR Pro')
  assert.equal(glossary('蓝釉=AU,春雨=AU').correct('AU'), 'AU')
  assert.equal(glossary('蓝釉=AU,AU').correct('AU'), 'AU')
  assert.equal(glossary('海岚=海蓝').correct('今天看海蓝'), '今天看海岚')
})

test('actual ASR context and queued vocabulary keep their original restrictions and prevent partial edits', () => {
  const hints = speechHints('Kite=ARC,山窗=JZ')
  const snapshot = buildAsrContext({ hints })
  const input = 'MARCH和ARC、JZ-7和JZ'
  assert.equal(snapshot.correct(input), 'MARCH和Kite、JZ-7和山窗')
  assert.deepEqual(snapshot.terms, ['Kite', '山窗'])
  assert.deepEqual(snapshot.hotwords, { Kite: 5, 山窗: 5 })
  const captured = { vocabulary: { hints } }
  const before = vocabularyBook({ hints })
  const next = vocabularyBook({ hints: '山窗=JZ' })
  assert.equal(lostVocabulary(before, next), true)
  narrowAliases(captured, next)
  assert.equal(captured.allowedAliases.correct(input), 'MARCH和ARC、JZ-7和山窗')
  narrowAliases(captured, before)
  assert.equal(captured.allowedAliases.correct(input), 'MARCH和ARC、JZ-7和山窗')
  assert.equal(snapshot.correct(input), 'MARCH和Kite、JZ-7和山窗')
})

test('cloud spelling does not expand aliases, case or near-spellings inside a different model', () => {
  for (const hints of ['Kite=ARC', 'Arc', 'Arco']) {
    for (const identifier of ['ARC-5', 'ARC.NET', 'ARC++', 'ARC_6', 'ARC‑Pro', 'ARC#', 'ARC/7']) {
      const text = '这个项目叫' + identifier
      const output = sessionSpellings(hints)(text)
      assert.equal(output.text, text, [hints, identifier].join(' '))
      assert.deepEqual(output.changes, [])
    }
  }
})

test('cloud spelling still requires its original qualifying context for stand-alone names', () => {
  for (const hints of ['Kite=ARC', 'Arc']) {
    const normalize = sessionSpellings(hints)
    const phrase = '这个项目叫ARC。'
    const result = normalize(phrase)
    assert.equal(result.text, '这个项目叫' + hints.split('=')[0] + '。')
    assert.equal(result.changes[0].heard, 'ARC')
    assert.equal(result.changes[0].name, hints.split('=')[0])
    assert.equal(normalize('项目不叫ARC。').text, '项目不叫ARC。')
    assert.equal(normalize('ARC-5').text, 'ARC-5')
  }
})
