import test from 'node:test'
import assert from 'node:assert/strict'
import { matchPresentation } from '../src/presentationMatch.js'

const blue = {
  id: 'blue',
  title: '蓝色初稿',
  keywords: '第一版海报，蓝底草图、海边日出;海边初稿\n开场主视觉；蓝色方案,Blue Sky',
}
const print = { id: 'print', title: '印刷样张', keywords: '第2版海报，打样效果' }
const cards = [blue, print]

test('a whole title or any speaker-supplied alias returns the original card', () => {
  for (const cue of [
    '蓝色初稿',
    '第一版海报',
    '蓝底草图',
    '海边日出',
    '海边初稿',
    '开场主视觉',
    '蓝色方案',
    'BLUE SKY',
  ]) {
    assert.equal(matchPresentation('我们看看' + cue + '。', cards), blue)
  }
  assert.equal(matchPresentation('看一下印 刷，样 张！', cards), print)
  assert.equal(matchPresentation('印刷', cards), null)
})

test('spoken ordinals, punctuation, case and full-width characters normalize symmetrically', () => {
  assert.equal(matchPresentation('第一 版，海 报', cards), blue)
  assert.equal(matchPresentation('第 １ 版 海报', cards), blue)
  assert.equal(matchPresentation('第 二 版海报', cards), print)
  const late = { title: '第十二张海报' }
  assert.equal(matchPresentation('请看第12张海报', [late]), late)
  const latin = { title: 'VIP' }
  assert.equal(matchPresentation('这套 ｖｉｐ 的配色', [latin]), latin)
  assert.equal(matchPresentation('VIPER', [latin]), null)
  assert.equal(matchPresentation('第十二版海报', cards), null)
})

test('generic, single-character, blank and absent signals do not disclose materials', () => {
  const targets = [{ title: '海报', keywords: '蓝,第一张、图片，１、２２、下一页，。' }, null, {}]
  for (const text of [
    '一张蓝图',
    '这里有张海报',
    '图片',
    '第一张',
    '翻到下一页',
    '22',
    '。',
    '',
    undefined,
  ]) {
    assert.equal(matchPresentation(text, targets), null)
  }
  assert.equal(matchPresentation('蓝色初稿', []), null)
  assert.equal(matchPresentation('蓝色初稿', null), null)
  assert.equal(matchPresentation('蓝色初稿', [{ src: '蓝色初稿.png' }]), null)
})

test('a contained cue loses to its specific phrase, independent or shared cues remain ambiguous', () => {
  const sky = { title: '日出' }
  const other = { title: '橙色样张', keywords: '海边日出' }
  for (const choices of [
    [sky, blue],
    [blue, sky],
  ]) {
    assert.equal(matchPresentation('看海边日出', choices), blue)
    assert.equal(matchPresentation('日出和开场主视觉', choices), null)
    assert.equal(matchPresentation('看海边日出', [...choices, other]), null)
  }
  assert.equal(matchPresentation('今天聊印刷样张和第一版海报', cards), null)
  assert.equal(matchPresentation('先看蓝色初稿，就是第一版海报。', cards), blue)
})

test('deferred and negative mentions are suppressed before and after the cue', () => {
  for (const text of [
    '先别放蓝色初稿',
    '现在不需要放蓝色初稿',
    '蓝色初稿之后才讲',
    '不展示蓝色初稿',
    '不是蓝色初稿',
    '下一节再讲蓝色初稿',
    '稍后看蓝色初稿',
    '一会儿给大家看蓝色初稿',
    '蓝色初稿暂不公开',
    '之后会展示蓝色初稿',
    '蓝色初稿我们待会儿再看',
    '这张蓝色初稿呢，先不放。',
    '蓝色初稿要保密',
    '这次跳过蓝色初稿',
    '蓝色初稿，下一部分再讲',
  ])
    assert.equal(matchPresentation(text, cards), null, text)
  assert.equal(matchPresentation('下一节再讲别的。现在看蓝色初稿', cards), blue)
})

test('only a newly completed split cue can depend on the adjacent transcript', () => {
  assert.equal(matchPresentation('初稿', cards, { previousText: '现在来看蓝色' }), blue)
  assert.equal(matchPresentation('初稿', cards, { previousText: '先别放蓝色' }), null)
  assert.equal(matchPresentation('初稿', cards), null)
  assert.equal(matchPresentation('换个话题', cards, { previousText: '蓝色初稿' }), null)
  assert.equal(matchPresentation('。', cards, { previousText: '蓝色初稿' }), null)
  assert.equal(matchPresentation('现在看印刷样张', cards, { previousText: '稍后看蓝色初稿' }), print)
})
