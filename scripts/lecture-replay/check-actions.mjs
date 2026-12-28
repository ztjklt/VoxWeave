// Join historical word ends, live caption paints, the filmed app and a
// *separate* local transcription run. Never infer a paint from an ASR event.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const [loss, promise, mac, local] = process.argv.slice(2)
assert.ok(loss && promise && mac, '需要两次场景实录目录和 Mac 双窗核验目录')
const read = (path) => JSON.parse(readFileSync(path, 'utf8'))
const scenes = JSON.parse(
  execFileSync(process.execPath, [
    fileURLToPath(new URL('./scene-audit.mjs', import.meta.url)),
    loss,
    promise,
  ]),
)
const timings = readFileSync('output/城市规划字幕对齐/timings.csv', 'utf8').trim().split(/\r?\n/u)
const headings = timings.shift().split(',')
const ends = timings.map((row) => Object.fromEntries(row.split(',').map((v, i) => [headings[i], v])))
const actions = [
  // Word ends are the historical alignment's last syllable in ms.
  [
    ['推平', 394720, /推平/u, 'grade'],
    ['描河', 397900, /填/u, 'trace'],
    ['填埋', 398260, /填埋/u, 'silt'],
    ['开始倾倒', 401540, /砍/u, 'tilt'],
  ],
  [
    ['保留水道', 491470, /河涌原地保留/u, 'water-kept'],
    ['保留林木', 494610, /红树.{0,5}保留/u, 'trees-kept'],
    ['补种计划旗', 500870, /补种/u, 'flag'],
  ],
]
const result = []
for (const [i, scene] of scenes.entries()) {
  const name = i ? '保留与补种' : '湿地受损'
  const { milestones, samples } = read(join(mac, name + '·原声时序.json'))
  const source = local && read(local + '-' + (i ? 'promiseContinuous' : 'lossContinuous') + '.json')
  if (source) {
    assert.equal(source.audioHash, scene.run.hash)
    assert.equal(source.timing, 'wall')
    assert.equal(source.start, scene.run.from)
  }
  const initial = scene.run.from * 1000
  assert.ok(samples.length > 100 && samples.at(-1).presenter.voice.ended)
  if (i) {
    assert.ok(samples.every((x) => !x.presenter.sapling && !x.audience.sapling))
    assert.ok(milestones.filter((m) => m.name === '正式补种计划').length === 2)
  }
  for (const [action, end, test, layer] of actions[i]) {
    const word = ends.find((x) => +x.end === end && +x.end > +x.start)
    assert.ok(word, action + ' 对齐点没有匹配到有效时长')
    const caption = scene.changes.find((c) => c.screenText && test.test(c.screenText))
    const drawing = scene.drawings[1].find(([at, state]) => at >= end && state.split(' ').includes(layer))
    const macMoment = (side) => milestones.find((m) => m.name === action && m.side === side)?.time
    assert.ok(
      caption?.hostMs && caption.screenMs && drawing && macMoment('投影') && macMoment('讲者'),
      action,
    )
    const first = source && source.events.find((e) => test.test(e.item.partial || e.item.final || ''))
    result.push({
      action,
      clip: name,
      endMs: end - initial,
      historicalEventMs: caption.eventMs - initial,
      hostMs: caption.hostMs - initial,
      screenMs: caption.screenMs - initial,
      drawingMs: drawing[0] - initial,
      appHostMs: Math.round(macMoment('讲者') * 1000),
      appScreenMs: Math.round(macMoment('投影') * 1000),
      ...(source && {
        localFirstMs: first?.ms ?? null,
        localDelayMs: first ? first.ms - (end - initial) : null,
      }),
    })
  }
}
console.log(JSON.stringify(result, null, 2))
