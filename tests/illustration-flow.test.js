import test from 'node:test'
import assert from 'node:assert/strict'
import { illustrateRows, livingDetail, nextPicture, pictureFor } from '../src/motion/album.js'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'
import { sketchMemory } from '../src/motion/previewMemory.js'
import { createCanvas } from '@napi-rs/canvas'
import { paintPerformance } from '../src/motion/painting.js'

function sequence(lines) {
  const entries = lines.map((text, i) => ({ id: 's' + i, role: 'claim', text }))
  const shots = []
  illustrateRows(entries, entries, shots, new Map())
  for (const s of shots) assert.ok(entries.find((e) => e.id === s.id).text.includes(s.word))
  return entries.map((e) => shots.find((s) => s.id === e.id)?.picture)
}

test('收藏须有对象，前文可以消歧，新的话题和屏蔽材料会中断上下文', () => {
  assert.equal(pictureFor('这是我的收藏'), undefined)
  assert.deepEqual(sequence(['电影的放映时间', '我把收藏的这部翻出来']), ['cinema', 'filmShelf'])
  assert.deepEqual(sequence(['先说说情节和口碑', '从我的收藏里翻出来']), ['cinema', 'filmShelf'])
  assert.deepEqual(sequence(['我在书店里选了小说', '接下来从收藏里翻出来']), ['book', undefined])
  assert.deepEqual(sequence(['大家看了电影', '我在湖畔散步', '这是我的收藏']), ['cinema', 'river', undefined])
  assert.deepEqual(sequence(['刚才说的电影不上屏', '我把收藏的给他']), [undefined, undefined])
  assert.deepEqual(sequence(['不是电影，是照片', '再看收藏的']), ['camera', undefined])
  assert.deepEqual(sequence(['我把收藏的图书放回书架']), ['book'])
  assert.deepEqual(sequence(['我把收藏的电影放进片单']), ['filmShelf'])
})

test('换成没有在样片里出现的说法，同一类素材也能按动作分开', () => {
  assert.deepEqual(sequence(['出去拍照', '回家剪辑', '填写片名', '放进片单']), [
    'camera',
    'cut',
    'cinema',
    'filmShelf',
  ])
  assert.deepEqual(sequence(['下班去练杠铃', '今天开始慢跑', '测完心率', '整理一下药瓶']), [
    'weights',
    'sport',
    'vital',
    'cabinet',
  ])
  assert.deepEqual(sequence(['小助手在做事', '机器人也来帮忙', '安装插件', '调整语言模型']), [
    'workshop',
    'automaton',
    'module',
    'neural',
  ])
  assert.deepEqual(sequence(['湖面', '远山', '湖面']), ['river', undefined, 'river'])
})

test('提问的短摘录不单独配图，同段下一句仍可以配图', () => {
  for (const [text, detail, expected] of [
    ['这部电影', '你确定这部电影吗？', undefined],
    ['我说的是相机', '拍照吗？我说的是相机。', 'camera'],
    ['这张照片好不好看', '这张照片好不好看', undefined],
    ['你看了哪部电影', '你看了哪部电影', undefined],
    ['大家想看什么电影', '大家想看什么电影', undefined],
    ['从片单中选一部', '我不确定要不要从片单中选一部。', undefined],
    ['字幕怎么做', '字幕怎么做', undefined],
  ]) {
    const shots = []
    illustrateRows([{ id: 's', text }], [{ id: 's', text: detail }], shots, new Map())
    assert.equal(shots[0]?.picture, expected, detail)
  }
})

test('同句前缀改字允许重定位唯一原词，但撤回、否定、改口始终即时清屏', () => {
  const a = { serial: 4, text: '工具 Beta 里面有一个插件' }
  const b = { serial: 4, text: '工具Beta里面有一个插件，很好用' }
  const shown = livingDetail(a, b)
  assert.equal(shown?.picture, 'module')
  assert.equal(shown.index, b.text.indexOf('插件'))
  assert.equal(nextPicture(a, b)?.picture, shown.picture)
  assert.equal(livingDetail(a, b, null, 900, null, ['module', 'engine']), undefined)
  for (const patch of [
    { draft: true },
    { serial: 5 },
    { private: true },
    { withdrawn: true },
    { text: '我没有安装插件' },
    { text: '是插件，我说错了' },
  ])
    assert.equal(livingDetail(a, { ...b, ...patch }, shown, 70), undefined)
  assert.equal(
    livingDetail(
      { serial: 4, text: '这笔账单由智能体查找' },
      { serial: 4, text: '这笔账单由智能体查找完成' },
      null,
      0,
      { kind: 'receipt' },
    )?.picture,
    'workshop',
  )
  assert.equal(nextPicture({ serial: 1, text: '和我的同事' }, { serial: 1, text: '和我的同事们' }), undefined)
})

function page(text, role = 'claim', other = {}) {
  const item = { id: 'page', text, role, ...other }
  const graph = {
    activeId: 'page',
    sceneMode: 'auto',
    theme: 'ink',
    engineVersion: 2,
    narrated: true,
    branches: [{ id: 'b', label: '我的专题', groups: [{ id: 'g', label: '', items: [item] }] }],
  }
  stagePerformances(graph)
  const world = layoutField(graph)
  return { graph, point: world.byId.get('page') }
}
test('命名使用原话中的名字。章节中的普通陈述、反问和未标点的疑问也能保留画布镜头', () => {
  const title = page('给小猫起了个名叫秋月').point
  assert.equal(title.performance.picture, 'scroll')
  assert.equal(title.performance.word, '秋月')
  for (const [text, role, variant] of [
    ['在下一站遇见了他', 'claim', 'quote'],
    ['现在究竟选哪一张？', 'question', 'question'],
    ['不知道大家最近睡得咋样', 'claim', 'question'],
  ]) {
    const { graph, point } = page(text, role)
    assert.equal(graph.branches[0].groups[0].items[0].performance, undefined)
    assert.equal(point.performance.variant, variant)
    assert.equal(point.performance.phrase, text)
    assert.deepEqual([point.w, point.h, point.owner], [800, 424, 'b'])
    assert.equal(layoutField(graph, { scenes: false }).byId.get('page').performance, undefined)
    const render = (t, still = false) => {
      const g = createCanvas(800, 424).getContext('2d')
      paintPerformance(g, point.performance, { landscape: true, age: 8, time: t, pictureTime: t, still })
      return g.canvas.toBuffer('image/png')
    }
    assert.equal(render(2).equals(render(4)), false)
    assert.ok(render(2, true).equals(render(4, true)))
  }
  for (const extra of [
    { hasNotes: true },
    { private: true },
    { poster: true, image: 'picture' },
    { speakerReview: true },
    { draft: true },
    { withdrawn: true },
  ])
    assert.equal(page('这一页讲些什么？', 'question', extra).point.performance, undefined)
})

test('预览只记本场最近使用的画面，换频道和静默一分钟后从头选', () => {
  const c = {},
    history = sketchMemory(c)
  for (const [index, picture] of ['workshop', 'automaton', 'assistant'].entries()) {
    const a = { text: '智能体在工作', serial: index }
    const b = { ...a, text: '智能体在工作中' }
    const hit = livingDetail(a, b, null, 0, null, [], history.recent(index * 2000))
    assert.equal(hit.picture, picture)
    history.remember(hit.picture, index * 2000)
    assert.equal(
      livingDetail(a, b, hit, 1400, null, [], history.recent(index * 2000 + 1400)).picture,
      picture,
    )
  }
  assert.deepEqual(sketchMemory(c).recent(5500), ['assistant', 'automaton', 'workshop'])
  assert.deepEqual(sketchMemory({}).recent(5500), [])
  assert.deepEqual(history.recent(65000), [])
  assert.deepEqual(sequence(['这家餐饮店', '我叫了外卖']), ['meal', 'delivery'])
})

test('定稿可以续接同一幅画的动作，超时和换图不带入旧进度', () => {
  const history = sketchMemory({})
  history.release('garden', 1000, 2400)
  assert.equal(history.resume('camera', 2480), 0)
  assert.equal(history.resume('garden', 2500), 1.5)
  assert.equal(history.resume('garden', 2500), 0)
  history.release('cinema', 2000, 4400)
  assert.equal(history.resume('cinema', 5700), 0)
})

test('区分同一器材和动作的具体用法，临时图也保留这一区别', () => {
  for (const [text, expected] of [
    ['我们检查中文字幕', 'subtitles'],
    ['正在核对原片字幕', 'subtitles'],
    ['我给短片制作字幕', 'cut'],
    ['我在做自重深蹲', 'squat'],
    ['开始徒手深蹲', 'squat'],
    ['练一组杠铃深蹲', 'weights'],
  ]) {
    assert.deepEqual(sequence([text]), [expected])
    assert.equal(nextPicture({ serial: 1, text }, { serial: 1, text: text + '呢。' })?.picture, expected)
  }
})
