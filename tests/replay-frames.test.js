import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { checkWarnings } from '../scripts/lecture-replay/listen-warnings.mjs'

test('实听录制保留被拦截的审查区间，投影泄漏、普通警告、识别中断仍会失败', () => {
  const item = { warning: '发现疑似无关字幕，已单独保留在「长段复听」，未送入画布。',
    captionCheck: true, review: '字幕志愿者小吴', at: 10, to: 12 }
  const frame = { caption: '沿岸红树', items: [] }
  const result = { points: ['湿地保护'], packets: [{ ms: 14000, item }], samples: [{ presenter: frame, audience: frame }] }
  assert.deepEqual(checkWarnings(result), [{ arrivalMs: 14000, capturedFrom: 10, capturedTo: 12 }])
  assert.throws(() => checkWarnings({ ...result, points: ['字幕志愿者 小吴'] }))
  assert.throws(() => checkWarnings({ ...result, packets: [{ item: { ...item, warning: '模型未就绪' } }] }))
  assert.throws(() => checkWarnings({ ...result, packets: [{ item: { error: '收音中断' } }] }))
  assert.throws(() => checkWarnings({ ...result, samples: [{ presenter: frame, audience: { ...frame, caption: '字幕志愿者小吴。' } }] }))
})
import {
  frameBytes,
  frameStore,
  frameFile,
  frameName,
  frameUrl,
} from '../scripts/lecture-replay/frame-store.mjs'

test('并排采集按块保存，记录时刻和图像字节不随块边界变化', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'zhiyu-frame-test-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const dir = join(folder, 'screen')
  mkdirSync(dir)
  const store = frameStore(dir, 3)
  const pictures = Array.from({ length: 7 }, (_, i) => Buffer.alloc(i * 351 + 13, i + 17))
  const times = pictures.map((_, i) => 2.25 + i * 120)
  const files = pictures.map((data, i) => store.push(times[i], data))
  store.close()
  assert.equal(new Set(files).size, 3)
  assert.equal(readdirSync(dir).length, 4)
  for (const [i, row] of readFileSync(join(dir, 'frames.tsv'), 'utf8').trim().split('\n').entries()) {
    const [time, name] = row.split('\t')
    assert.equal(+time, times[i])
    assert.equal(frameFile(name), files[i])
    assert.deepEqual(frameBytes(dir, name), pictures[i])
    assert.match(frameUrl(folder, 'screen', name), /^subfile,,start,\d+,end,\d+,,:/u)
  }
  for (const f of ['../000001.jpg', '../reel-000000.mjpg@1+2', 'a.jpg', 'reel-000000.mjpg@-1+2'])
    assert.equal(frameName(f), false)
  assert.equal(frameUrl(folder, 'host', '000009.jpg'), '../host/000009.jpg')
  assert.throws(() => frameStore(dir))
})
