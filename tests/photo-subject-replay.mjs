// Explicit, local-only regression diagnostic. Report aggregate counts and
// row IDs. Never invent missing translations, captions, or alternate views.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { photoTerm } from '../src/autoPhoto.js'
import { publicImageCredit } from '../src/publicMap.js'
import { identifiedAuthor } from '../src/photoFilePolicy.js'
import { choosePhoto } from '../src/photoReview.js'
import { contextRisk } from '../src/photoSubject.js'

const directory = process.argv[2]
if (!directory) throw Error('请提供本机既有实景记录目录')
const read = file => readFileSync(join(directory, file), 'utf8')
const historical = JSON.parse(read('同图不同尺寸.json')).items
const groups = Map.groupBy(historical, entry => entry.id)
let picked = 0, checks = 0
for (const group of groups.values()) {
  group.sort((a, b) => a.index - b.index)
  assert.ok(group.every(row => row.aligned))
  const choice = choosePhoto(group.map(row => row.score), group.length)
  if (!choice) continue
  assert.equal(group[choice.index].selected, true)
  picked++
  if (choice.clear) checks++
}
assert.equal(picked, historical.filter(row => row.selected).length)
console.log({ scores: historical.length, replayedPicks: picked, clear: checks })

for (const n of ['03', '04', '05', '06', '07']) {
  const rows = read('实联' + n + '记录.md').split('\n').filter(line => /^\| P\d+ /u.test(line))
  assert.equal(rows.length, 30)
  const metrics = {
    round: n, original: rows.length, terms: 0, sources: 0, credit: 0, visible: 0,
    legible: 0, beforeClear: 0, beforeLegible: 0, afterClear: 0, afterLegible: 0,
    flagged: [], lostLegible: [], remainingErrors: [], noFile: [],
  }
  for (const line of rows) {
    const [id, term, status, signal, judgement, credit] = line.split('|').slice(1, -1).map(s => s.trim())
    if (photoTerm(term) === term) metrics.terms++
    if (credit === '—') {
      metrics.noFile.push(id)
      continue
    }
    const [, author, source, license] = credit.match(/^\[(.+)\]\((\S+)\) · (.+)$/u)
    metrics.sources++
    const title = decodeURIComponent(source.split('File:')[1]).replaceAll('_', ' ')
    const allowed = identifiedAuthor(author) && publicImageCredit({
      title, author, source, license, credit: 'Wikimedia Commons · ' + author + ' · ' + license,
    })
    if (allowed) metrics.credit++
    if (status !== '讲者可见') continue
    metrics.visible++
    const legible = judgement === '主体可辨'
    if (legible) metrics.legible++
    // Only literal English terms have a known English title at this stage.
    const risk = contextRisk({ title }, /^[a-z]/iu.test(term) ? term : undefined)
    if (risk) metrics.flagged.push(id)
    if (signal !== '倾向通过') continue
    metrics.beforeClear++
    if (legible) metrics.beforeLegible++
    if (!allowed || risk) {
      if (legible) metrics.lostLegible.push(id)
      continue
    }
    metrics.afterClear++
    if (legible) metrics.afterLegible++
    else metrics.remainingErrors.push(id)
  }
  console.log(JSON.stringify(metrics))
}
