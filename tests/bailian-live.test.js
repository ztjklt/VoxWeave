import test from 'node:test'
import assert from 'node:assert/strict'
import { group2 } from '../src/modelGroup.js'
import { localReview, routeDefaults } from '../src/ai.js'
import { routesFor } from '../src/launch.js'
import { microphoneLink } from '../src/recording.js'
import { stagePerformances } from '../src/motion/score.js'
import { layoutField } from '../src/fieldLayout.js'
import { resolveFieldView, insideFrame } from '../src/fieldCamera.js'
import { speakerFeeling } from '../src/motion/feelings.js'

const services = {
  aliyun: true,
  openai: true,
  deepseek: true,
  gemini: true,
  modelGroups: [group2],
  qwen: true,
  whisper: true,
  speakers: true,
}
test('现场优先选百炼和 DeepSeek Flash，不受无限画布影响，文件从不继承远程麦克风', () => {
  assert.equal(routeDefaults(services).speech, 'aliyun')
  assert.deepEqual(routesFor(services, 'voice'), { speech: 'aliyun', writer: 'deepseek' })
  assert.deepEqual(routesFor(services, 'voice', { writer: group2 }), { speech: 'aliyun', writer: group2 })
  assert.deepEqual(routesFor(services, 'voice', { writer: 'excerpt' }), {
    speech: 'aliyun',
    writer: 'excerpt',
  })
  assert.equal(routesFor({ ...services, waiting: true }, 'voice').speech, '')
  assert.equal(routesFor({ ...services, aliyun: false }, 'voice', { speech: 'aliyun' }).speech, '')
  assert.equal(routesFor(services, 'file', { speech: 'aliyun' }).speech, 'whisper-speakers')
  assert.equal(routesFor({ ...services, gemini: false }, 'voice').writer, 'deepseek')
  assert.equal(localReview(services, 'aliyun'), false)
  assert.equal(localReview(services, 'whisper'), true)
})
test('旧场次的复听配置不再改变百炼实时语音连接', () => {
  const oldLocation = globalThis.location
  const Original = globalThis.WebSocket
  let url
  try {
    globalThis.location = { protocol: 'http:', host: 'localhost:5555' }
    globalThis.WebSocket = class {
      constructor(path) {
        url = path
      }
      close() {}
    }
    const link = microphoneLink({ service: 'aliyun', review: true, clauses: true, finish() {} })
    link.cancel()
    assert.equal(url, 'ws://localhost:5555/api/forma/listen?provider=aliyun&live=1&review=0')
  } finally {
    if (oldLocation === undefined) delete globalThis.location
    else globalThis.location = oldLocation
    globalThis.WebSocket = Original
  }
})

function direct(text, cue, extra) {
  const graph = {
    activeId: 'p',
    narrated: true,
    engineVersion: 2,
    theme: 'ink',
    sceneMode: 'auto',
    branches: [
      { id: 'topic', label: '现场见闻', groups: [{ items: [{ id: 'p', text, role: 'claim', ...extra }] }] },
    ],
  }
  stagePerformances(graph, ['p'], new Map([['p', cue]]))
  return { graph, shot: graph.branches[0].groups[0].items[0].performance }
}
test('模型选中另一个原词，支持词库外的原词，拒绝冲突图片、拼接和被遮挡的信息', () => {
  const cue = { word: '典籍', picture: 'book', layout: 'left' }
  const { shot } = direct('每次坐下来翻阅典籍', cue)
  assert.equal(shot.picture, 'book')
  assert.equal(shot.artSide, 'left')
  assert.equal(shot.accent, '典籍')
  const mixed = direct('相机和书架都在桌上', { ...cue, word: '书架' }).shot
  assert.equal(mixed.word, '书架')
  assert.equal(mixed.picture, 'book')
  assert.equal(direct('我拍了一张照片', { ...cue, word: '照片', picture: 'meal' }).shot.picture, 'camera')
  for (const text of ['我没有翻阅典籍', '典籍值得翻阅吗？', '典籍暂不公开', '我自己慢慢走回家']) {
    assert.equal(direct(text, cue).shot?.picture, undefined)
  }
  for (const extra of [
    { poster: true },
    { draft: true },
    { private: true },
    { withdrawn: true },
    { image: 'author' },
  ])
    assert.equal(direct('每次坐下来翻阅典籍', cue, extra).shot, undefined)
})
test('模型可以挑选本人先说的情绪，不能替他人表态或添加情绪', () => {
  const cue = { word: '开心', picture: 'none', layout: 'quote', emotion: 'joy' }
  const text = '我特别开心，后来我有点紧张'
  assert.equal(speakerFeeling(text).mood, 'worry')
  assert.equal(direct(text, cue).shot.feeling.mood, 'joy')
  assert.equal(direct('我朋友特别开心', cue).shot?.feeling, undefined)
  assert.equal(direct('我不开心', cue).shot?.feeling, undefined)
})
test('回看镜头沿真实分支带出父节点，画面保留原词', () => {
  const { graph, shot } = direct('我们靠彼此的信任走到今天', { word: '信任', picture: 'none', layout: 'map' })
  assert.equal(shot.accent, '信任')
  assert.equal(shot.picture, 'verse')
  assert.equal(shot.layout, 'map')
  const world = { ...layoutField(graph), narration: true }
  const view = resolveFieldView(world, null, 1366, 720)
  for (const id of ['topic', 'p']) assert.ok(insideFrame(world.byId.get(id), view, 1366, 720))
})
