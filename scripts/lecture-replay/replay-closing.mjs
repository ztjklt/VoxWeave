// Run from project root. Work on disposable copies because the existing
// --offline runner also writes its reconstructed timeline into its cwd.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const revisit = process.argv.includes('--revisit')
const output = revisit ? 'output/场景迭代/复算' : 'output/落笔验证/收尾'
fs.mkdirSync(output, { recursive: true })
const source = 'output/观众探索验证/证据与多核心原声/原声'
const cache = 'output/观众探索验证/混合模型试跑/sol'
const scratch = fs.mkdtempDisposableSync(join(tmpdir(), 'zhiyu-outro-'))
try {
  const copy = (dir, name) => {
    const file = join(dir, name)
    fs.mkdirSync(join(scratch.path, dir), { recursive: true })
    fs.copyFileSync(file, join(scratch.path, file))
  }
  for (const name of ['input.json', 'events.ndjson', 'decisions.ndjson']) copy(source, name)
  for (const name of fs.readdirSync(cache)) {
    if (/^(?:draft|group|relations|arbitrate|repair)-\d+\.json$/u.test(name)) copy(cache, name)
  }
  execFileSync(process.execPath, [resolve('scripts/model-trial/stream.mjs'), '--offline', 'sol'], {
    cwd: scratch.path,
  })
  const sourceFile = join(scratch.path, cache, 'timeline.json')
  const frames = JSON.parse(fs.readFileSync(sourceFile))
  const old = JSON.parse(fs.readFileSync(join(cache, 'timeline.json')))
  assert.ok(frames.every((f, i) => !i || frames[i - 1].at <= f.at))
  // A fixed projection can now differ before closing. Locate the first
  // changed closing revision within the concluding answer itself.
  const first = frames.findIndex(
    (f, i) => f.at >= 849000 && old.findLast((o) => o.at <= f.at)?.graph.activeId !== f.graph.activeId,
  )
  assert.ok(first >= 0)
  assert.equal(frames[first].at, 855372)
  const focus = frames[first].graph.activeId
  assert.ok(frames.slice(first).every((f) => f.graph.activeId === focus))
  const final = frames.at(-1).graph.branches.flatMap((b) => b.groups.flatMap((g) => g.items))
  const answer = final.find((p) => p.id === focus)
  assert.match(answer.text, /通过公众参与.*最好答案/u)
  if (revisit) {
    const at = (time) => frames.findLast((f) => f.at <= time).graph
    const block = at(510276).branches.find((b) => b.label.includes('东山口')).id
    for (const time of [510276, 540307, 546519, 567105]) assert.equal(at(time).activeId, block)
    assert.notEqual(at(546520).activeId, block)
    const changes = frames
      .filter((f) => f.at >= 510276 && f.at <= 590000)
      .map(({ at, graph }) => [at, graph.activeId])
    console.log('回访与新要点', changes)
  }
  for (const name of ['input.json', 'timeline.json'])
    fs.copyFileSync(join(scratch.path, cache, name), join(output, name))
  console.log({ frames: frames.length, first, at: frames[first].at, focus, text: answer.text })
} finally {
  scratch.remove()
}
