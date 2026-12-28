// Keep an offline player self-contained. Only numeric observations from
// the continuous Mac run may be embedded. No transcript or source ids.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const [run, player = 'previews/随讲场景/从这里看.html', option] = process.argv.slice(2)
assert.ok(run && (!option || option === '--check'))
const read = name => JSON.parse(readFileSync(join(run, name), 'utf8'))
const audit = read('lecture-audit.json')
const take = read('lecture/run.json')
assert.ok(take.mac && take.listen && take.from === 0 && take.finish > 919)
assert.deepEqual(take.errors, [])
assert.equal(audit.kind, 'lecture')
assert.equal(audit.sourceHash, take.hash)
assert.equal(read('lecture/音画核对.json').frames, 27595)
const labels = [
  ['推平', '推平', '推平'],
  ['描河', '描河', '填'],
  ['填埋', '填埋', '填埋'],
  ['开始倾倒', '树倒下', '砍'],
  ['保留水道', '留河', '保留'],
  ['保留林木', '留树', '保留'],
  ['补种计划旗', '补种旗', '补种'],
]
const data = labels.map(([key, label, word]) => {
  const host = audit.presenter.actions.find(a => a.keyword === key)
  const screen = audit.audience.actions.find(a => a.keyword === key)
  assert.equal(host.wordEndMs, screen.wordEndMs)
  const times = [screen.wordEndMs, host.captionMs, screen.captionMs, screen.visibleMs]
  assert.ok(Number.isInteger(times[0]))
  assert.ok(times.every(ms => ms === null || (Number.isInteger(ms) && ms >= 374000 && ms < 509600)))
  return [label, word, ...times]
})
const source = readFileSync(player, 'utf8')
const handoffs = [audit.audience.finalLossMs, audit.audience.finalPlanMs]
assert.ok(handoffs.every((ms, i) => Number.isInteger(ms) &&
  ms >= (i ? 500870 : 401540) && ms < (i ? 538000 : 418600)))
let page = source
for (const [id, value] of [['event-data', data], ['handoff-data', handoffs]]) {
  const token = new RegExp('(<script type="application/json" id="' + id + '">)([^<]*)(</script>)', 'g')
  const matches = [...source.matchAll(token)]
  assert.equal(matches.length, 1)
  if (option) assert.deepEqual(JSON.parse(matches[0][2]), value)
  else page = page.replace(token, (_, open, old, close) => open + JSON.stringify(value) + close)
}
if (!option) writeFileSync(player, page)
console.log(data.length, '个原声词尾，讲者字幕、大屏字幕与大屏动作均来自同一场采样')
