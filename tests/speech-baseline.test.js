import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import test from 'node:test'
import { baseline, readAudio, readReference, recognition } from '../scripts/speech-baseline.mjs'
import { soundtrack } from '../src/model.js'

test('合成访谈和产品示例指向同一音频，整段参考稿的分母与错字口径保持一致', () => {
  assert.equal('public' + soundtrack, baseline.audio.path)
  assert.ok(readAudio().length > 0)
  const ref = readReference()
  const words = ref.transcript.map((row) => row.text).join('')
  assert.equal(recognition(ref, words + '。 \n').errors, 0)
  assert.equal(recognition(ref, words.replace('小舟', '小粥')).errors, 1)
  assert.equal(recognition(ref, words).chars, baseline.reference.characters)
  assert.equal(recognition(ref, '').CER, 1)
  assert.ok(recognition(ref, words.replace('三十', '30')).errors > 0)
})

test('只换音频或只换逐字稿时均拒绝沿用基准编号', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'voxweave-pair-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const script = 'scripts/speech-baseline.mjs'
  for (const file of [
    script,
    'tests/fixtures/speech/interview-v1.json',
    baseline.audio.path,
    baseline.reference.path,
  ]) {
    mkdirSync(join(dir, file, '..'), { recursive: true })
    copyFileSync(new URL('../' + file, import.meta.url), join(dir, file))
  }
  const run = () => spawnSync(process.execPath, [script], { cwd: dir, encoding: 'utf8' })
  assert.equal(run().status, 0)
  for (const { path } of [baseline.audio, baseline.reference]) {
    writeFileSync(join(dir, path), 'wrong bytes')
    const result = run()
    assert.notEqual(result.status, 0)
    assert.ok(result.stderr.includes('校验失败') && result.stderr.includes(path))
    copyFileSync(new URL('../' + path, import.meta.url), join(dir, path))
  }
})
