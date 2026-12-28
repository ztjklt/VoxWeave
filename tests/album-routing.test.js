import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pictureFor, illustrateRows } from '../src/motion/album.js'
import { voiceRehearsal } from '../src/voiceRehearsal.js'

test('名词跨词边界、抽象术语和工具名不误触发风景、花卉与电影', () => {
  for (const text of [
    '明日出发',
    '今日出席发布会',
    '12日出差',
    '事情终于浮出水面',
    '我打开花洒',
    '打算开花店',
    '这次讨论的是成长理论',
    '研究种子基金',
    '我在滚动画布',
    '我找到了拖动画面的手柄',
    '开个视频会议',
    '电话改成了视频通话',
    '我打开了视频剪辑软件',
    '这是建筑模型',
    '我们在组装飞机模型',
    '花园这个词的拼写',
  ])
    assert.equal(pictureFor(text), undefined, text)
})
test('跳过无关或被否定的首次匹配，选用同句话中明确的主体并保留字面索引', () => {
  for (const [text, picture, word] of [
    ['明日出发，去湖边散步', 'river', '湖边'],
    ['没去花园，蝴蝶飞到了我的房间', 'garden', '蝴蝶'],
    ['我不是在拍摄，而是在放映电影', 'cinema', '放映'],
    ['开完视频会议，我们去电影院', 'cinema', '电影院'],
    ['数据和插件由智能助手整理', 'workshop', '智能助手'],
    ['📚 在插件里运行的 Agents 正在协作', 'workshop', 'Agents'],
    ['我们用大语言模型做分类', 'workshop', '大语言模型'],
    ['整理数据时，我看见机器人走了过来', 'workshop', '机器人'],
    ['数据库连接多个云端', 'orbit', '数据库'],
    ['不是花园而是湖畔', 'river', '湖畔'],
    ['我们部署了蝴蝶算法', 'orbit', '算法'],
  ])
    assert.deepEqual(pictureFor(text), { picture, word, index: text.indexOf(word) }, text)
})
test('保留展示限制、否定、问句和撤回语境，切出的公开短句不能绕过限制', () => {
  for (const text of [
    '别放动画',
    '我没去湖边',
    '哪个是智能体？我们回去看',
    '不能对外展示花园',
    '撤回那张山水画',
    '我说错了，那是蝴蝶',
    '我不拍视频',
    '没有人用机器人',
  ]) {
    assert.equal(pictureFor(text), undefined, text)
  }
  const item = { id: '1', text: '这个花园' }
  for (const row of [
    { text: '我没去过这个花园' },
    { text: '这个花园，不展示给大家' },
    { private: true },
    { partial: '临时' },
    { withdrawn: true },
    { speakerReview: 'short' },
    { draft: true },
  ]) {
    const shots = []
    illustrateRows([item], [row], shots, new Map())
    assert.deepEqual(shots, [])
  }
})
test('图文遵守作者素材与既有动作，连续同类题材交替留白，左右布局可重现', () => {
  const entries = ['星空', '星球', '银河', '我在湖边', '这段电影', '盛开的花朵'].map((text, i) => ({
    text,
    id: i,
  }))
  entries[3].image = 'poster'
  const run = () => {
    const shots = [{ id: 4, owner: 4, kind: 'media', action: 'expand' }]
    illustrateRows(entries, entries, shots, new Map())
    return shots.map(({ id, picture, artSide, variant }) => [id, picture, artSide, variant])
  }
  assert.deepEqual(run(), [
    [4, undefined, undefined, undefined],
    [0, 'orbit', 'right', 'sky'],
    [2, 'orbit', 'left', 'sky'],
    [5, 'garden', 'right', undefined],
  ])
  assert.deepEqual(run(), run())
})
test('九个试讲段落仍使用当时公开的措辞', () => {
  const words = voiceRehearsal('album').lines.map((row) => pictureFor(row[3])?.word)
  assert.deepEqual(words, [
    '春天',
    '远山',
    undefined,
    '山水画',
    '小助手',
    '数据',
    '电影',
    undefined,
    '山茶花',
  ])
})
