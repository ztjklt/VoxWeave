// Standalone, synthetic public claims. No assets, real session or renderer.
import assert from 'node:assert/strict'
import { illustrateRows, livingDetail, pictureFor, retainedPicture } from '../src/motion/album.js'
import { stagePerformances } from '../src/motion/score.js'

const entries = lines => lines.map((item, i) => ({
  id: 's' + i, role: 'claim', ...(typeof item === 'string' ? { text: item } : item),
}))
function album(lines, directions, shots = []) {
  const items = entries(lines)
  const rows = items.map(p => ({ ...p, text: p.detail || p.text }))
  illustrateRows(items, rows, shots, new Map(), directions)
  return items.map(p => shots.find(s => s.id === p.id))
}
function project(lines, directions) {
  const items = entries(lines)
  const graph = {
    sceneMode: 'talk', theme: 'ink', simpleMotion: true, narrated: true,
    engineVersion: 2, reactions: false, activeId: items.at(-1).id,
    branches: [{ id: 'b', label: '片段 1', groups: [{ id: 'g', label: '', items }] }],
  }
  stagePerformances(graph, items.map(p => p.id), directions)
  return graph
}
const points = graph => graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
const mapped = graph => points(graph).map(p => {
  const s = p.performance
  if (s?.kind !== 'spread' || !s.picture || s.picture === 'verse') return undefined
  assert.equal(s.owner, p.id)
  assert.equal(s.id, p.id)
  assert.equal(s.phrase, p.text)
  assert.equal(s.source, p.text)
  assert.ok(p.text.includes(s.word))
  assert.ok(retainedPicture(p.text, p.detail, s))
  return [s.picture, s.word, s.artSide]
})
const names = (lines, cues) => album(lines, cues).map(s => s?.picture)
const lines = [
  '这部影片开场时十分安静', '大家看完都沉默片刻', '电影里的节奏很慢',
  '一部短片也在同场放映', '放映机换上了新灯泡', '影片的配乐由小组完成',
  '电影字幕已经校准', '这段影片拍摄采用了自然光', '这段影片剪辑得很短', '新的片单公布了',
]
const expected = ['cinema', undefined, undefined, undefined, 'cinema', 'sound', 'subtitles', 'camera', 'cut', 'filmShelf']
assert.deepEqual(names(lines), expected)
const first = mapped(project(lines))
assert.deepEqual(first.map(s => s?.[0]), expected)
for (let n = 1; n <= lines.length; n++) {
  const prefix = lines.slice(0, n)
  assert.deepEqual(mapped(project(prefix)), first.slice(0, n))
  assert.deepEqual(album(prefix), album(lines).slice(0, n))
}
for (let i = 0; i < 3; i++) assert.deepEqual(mapped(project(lines)), first)
const repeated = [
  '这部影片刚刚开场', '电影里的光线柔和', '观众开始鼓掌', '这部影片来到尾声',
  '另一部电影已经修复', '大家看完都很安静', '影片的细节值得留意', '这部电影引发讨论',
]
assert.deepEqual(mapped(project(repeated)).map(s => s?.[0]),
  ['cinema', undefined, undefined, undefined, 'cinema', undefined, undefined, undefined])

// Other families share the same policy. Pauses, synonyms and paraphrases
// must not produce a random substitute or keep a motif out indefinitely.
for (const [kind, batch] of [
  ['river', ['湖畔有一座木屋', '远处有光', '渔船慢慢靠岸', '河流穿过峡谷', '湖畔长出芦苇']],
  ['book', ['书店已经开门', '小说摆在入口', '书架摆满了', '今天有很多读者', '书店的橱窗换了颜色']],
  ['cloud', ['机房正在维护', '今天很安静', '网盘已经整理完毕', '服务器正常运行', '我们完成了备份']],
]) {
  assert.deepEqual(names(batch), [kind, undefined, undefined, undefined, kind])
  assert.deepEqual(names([...batch, batch[0] + '。']).at(-1), undefined)
}
assert.deepEqual(names(['山谷', '河畔', '山谷']), ['river', undefined, 'river'])
assert.deepEqual(names(['这部影片有新的字幕', '帆船靠岸了', '这部影片有新的字幕。']),
  ['subtitles', 'river', undefined])
assert.deepEqual(names(['我们在整理电影', '这个故事有转折', '我收藏了一枚石头']),
  ['cinema', undefined, undefined])
assert.deepEqual(names(['现场放映影片', '我把收藏的那部找出来了']), ['cinema', 'filmShelf'])
assert.deepEqual(names(['现场放映影片', '我收藏了一枚石头']), ['cinema', undefined])
assert.deepEqual(names(['这本书的剧情离奇']), [undefined])
assert.deepEqual(names(['小说的剧情离奇']), ['book'])
assert.deepEqual(names(['不是相机而是录音笔']), ['sound'])
assert.deepEqual(names(['现场放映影片', {text: '花园旁有一棵大树', private: true}, '我的收藏']),
  ['cinema', undefined, undefined])

// A direction may choose among grounded subjects, never spend the same
// plate twice or transfer a discarded layout to the replacement.
const guide = new Map([
  ['s0', { picture: 'cinema', word: '影片', layout: 'map' }],
  ['s1', { picture: 'cinema', word: '电影', layout: 'map' }],
  ['s2', { picture: 'cinema', word: '影片', layout: 'map' }],
])
const directed = album(['影片有新的配音', '电影在展厅开场', '影片经由三台相机拍摄'], guide)
assert.deepEqual(directed.map(s => s.picture), ['sound', 'cinema', 'camera'])
assert.deepEqual(directed.map(s => s.layout), [undefined, 'map', undefined])
assert.deepEqual(names(['影片刚刚开场', '电影进入尾声'], guide), ['cinema', undefined])
assert.equal(names(['影片有新的配音'], new Map([['s0', { picture: 'none', word: '影片', layout: 'quote' }]]))[0], 'verse')
for (const word of ['想看', '看完', '听到', '读完', '观众', '口碑', '然后']) {
  const text = word + '以后另有安排'
  const cue = { picture: 'cinema', word }
  assert.equal(retainedPicture(text, text, cue), false)
  assert.ok(!album([text], new Map([['s0', cue]]))[0]?.word?.includes(word))
}
for (const text of ['看完了才明白', '听到之后才理解', '观众已经离场']) assert.equal(pictureFor(text), undefined)
for (const text of ['我没看电影', '尚未拍摄照片', '我不需要配音', '私下保留这个片单',
  '我还没拍摄影片', '这部电影我没看', '我没法使用相机', '我不会去放映厅', '别给视频配音',
  '明明是字幕，刚才我说成了配音', '我们停止配音', '不会播放这段影片',
  '更正上一句，电影刚刚开场', '这句换成字幕', '有人说这部影片刚完成', '这部纪录片讲述哪段经历？',
  '《放映机》是它的名字', '这段字幕不再展示', '如果拍摄影片就通知我']) {
  assert.equal(names([text])[0], undefined, text)
}
for (const flag of ['private', 'withdrawn', 'partial', 'draft', 'generated', 'provisional', 'verifiedShort',
  'speakerReview', 'captionCheck', 'gapReview', 'hasNotes', 'formula', 'variable', 'listPart', 'ordinal', 'mark', 'image']) {
  assert.equal(names([{text: '一台相机摆在架子上', [flag]: true}])[0], undefined, flag)
}
assert.equal(names([{ text: '字幕已经校准', allowArt: false }])[0], undefined)
assert.equal(names([{ text: '字幕已经校准', detail: '这段保密，字幕已经校准' }])[0], undefined)
assert.equal(names([{ text: '光线柔和', detail: '在花园旁边光线柔和' }])[0], undefined)
const control = {id: 's0', owner: 'prior', action: 'expand', kind: 'media'}
assert.deepEqual(album(['影片加入了字幕'], undefined, [control])[0], {id: 's0', owner: 'prior', action: 'expand', kind: 'media'})

const previous = { serial: 7, text: '影片有新的配音' }
const event = { ...previous, text: previous.text + '版本' }
const held = livingDetail(previous, event)
assert.equal(held?.picture, 'sound')
assert.equal(livingDetail(previous, event, held, 300)?.picture, 'sound')
assert.equal(livingDetail(previous, event, null, 0, null, [], ['sound']), undefined)
for (const extra of [{private: true}, {withdrawn: true}, {allowArt: false}, {serial: 8}, {text: event.text + '，我改口'}])
  assert.equal(livingDetail(previous, { ...event, ...extra }, held, 300), undefined)
const robot = { serial: 8, text: '机器人来了' }
assert.deepEqual([[], ['workshop'], ['automaton', 'workshop']].map(recent =>
  livingDetail(robot, robot, null, 0, null, [], recent)?.picture), ['workshop', 'automaton', 'assistant'])

const updated = project(['这台相机摆在架子上'])
assert.equal(mapped(updated)[0][0], 'camera')
points(updated)[0].text = '这台相机不再展示'
stagePerformances(updated, ['s0'])
assert.equal(points(updated)[0].performance, undefined)
assert.equal(updated.branches[0].subjectTitle, undefined)
assert.equal(points(updated)[0].text, '这台相机不再展示')
console.log('stock-subject: synthetic checks passed')
