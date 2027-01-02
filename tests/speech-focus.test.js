import test from 'node:test'
import assert from 'node:assert/strict'
import { streamProjector } from '../scripts/motion/live/projector.js'
import { layoutField } from '../src/fieldLayout.js'
import { spokenExcerpt } from '../src/spokenExcerpt.js'
import { fieldTextLimits } from '../src/outlineText.js'

const items = graph => graph.branches.flatMap(b => b.groups.flatMap(g => g.items))
const excerpt = (text, flags, limit = fieldTextLimits.point) =>
  spokenExcerpt({ text, recorded:true, speaker:'甲', ...flags }, limit)?.point

function project(final, flags = {}) {
  const stream = streamProjector('whisper-speakers')
  const first = stream.advance({ id:'a', final:'我们现在讨论展台布置。', at:0, to:2, time:2050, speaker:1 })
  const prior = new Map(items(first.graph).map(p => [p.id, p.text]))
  const { graph } = stream.advance({ id:'b', final, at:2.5, to:5.3, time:5350, speaker:1, ...flags })
  const points = items(graph).filter(p => prior.get(p.id) !== p.text)
  const world = layoutField(graph, {simpleMotion:true})
  return points.map(p => {
    const node = world.byId.get(p.id)
    assert.equal(node?.label, p.text)
    assert.ok(final.includes(p.text), final)
    assert.equal(p.detail ?? p.text, final)
    return { point:p, node }
  })
}

function visible(final, word) {
  const rows = project(final)
  assert.equal(rows.length, 1, final)
  const [{ point, node }] = rows
  assert.equal(point.role, 'claim')
  assert.ok(point.text.includes(word), final)
  assert.equal(point.performance?.word, word, final)
  assert.equal(node.performance?.owner, point.id)
  assert.equal(node.performance.word, word)
  assert.equal(node.performance.source, point.text)
  assert.equal(node.penKey, undefined)
}

function textOnly(final, flags) {
  const rows = project(final, flags)
  for (const {node} of rows) {
    assert.ok(!node.image && !node.penKey && (!node.performance || node.performance.quotation), final)
  }
  return rows
}

test('a negative state cannot win on length or on the word for negation', () => {
  visible('我没有慌，我举起了书本。', '书本')
  visible('我没有迟疑，立刻举起了麦克风。', '麦克风')
  visible('我并没有犹豫，随即拿出了相机。', '相机')
  for (const line of ['我没有坐下，我举起一本书。','我没有停顿，我掀开布帘。','我没有迟疑，我推开了木门。'])
    assert.ok(excerpt(line)?.includes(line.split('，')[1].slice(0,-1)), line)
})

test('the affirmative object can be before or after the denied one', () => {
  visible('我举起了书本，没有举起相机。', '书本')
  visible('我拿出录音笔，没有拿出硬盘。', '录音笔')
  visible('我把相机举了起来，没有把书本举起来。', '相机')
  visible('我没有举起相机，我举起了书本。', '书本')
  visible('我并没有拿出电脑，拿出的是录音笔。', '录音笔')
  visible('我拿起了书本，没有拿起盒子里的相机。', '书本')
  const contrast = '我拿起书本，而非桌上的话筒。'
  assert.equal(textOnly(contrast)[0]?.point.text, contrast.slice(0,-1))
  assert.ok(excerpt('我合上了画册，没有合上笔记本。')?.includes('我合上了画册'))
})

test('implicit ownership stays in the caption and does not grant a drawing', () => {
  const [{point}] = textOnly('我没有犹豫，举起了书本。')
  assert.equal(point.text, '我没有犹豫，举起了书本')
  for (const [line, action] of [
    ['我没有犹豫，举起相机的是我。', '举起相机的是我'],
    ['我没有犹豫，我把相机举了起来。','我把相机举了起来'],
    ['拿起相机的是我，并没有拿起电脑。','拿起相机的是我'],
  ]) assert.ok(excerpt(line)?.includes(action), line)
})

test('a report, a quoted stop and an example retain their speakers and framing', () => {
  for (const [line,role] of [
    ['同学说我举起了书本，没有举起相机。','reported'],
    ['他复述道：“我举起了相机，没有举起书本。”','reported'],
    ['她说我没有犹豫，拿起了相机。','reported'],
    ['举个例子，我举起了书本，没有举起相机。','example'],
  ]) {
    const [{point}] = textOnly(line)
    assert.equal(point.text, line.replace(/。$/u,''), line)
    assert.equal(point.role, role)
  }
})

test('questions, corrections, disputed or hidden originals never authorize a positive fragment', () => {
  for (const line of [
    '我没说过，我把相机举了起来。','我不知道，我拿起了相机。',
    '我把相机举了起来，不是事实。','我把相机举了起来，不是，我其实没举。',
    '我把相机举了起来，这件事不成立。','我把相机举了起来，不是我举的。',
    '我拿起相机，没有拿起桌上的照相机。','我没有举起书本，举起的是图书。',
    '我不确认，我拿出的是相机。','我举起了书本，不是，我其实没举起来。',
    '我举起了书本，没有举起书籍。','我没说过，我举起了书本。',
    '我没有犹豫，就举起书本吗？','我没有笑，我也没有举起书本。',
    '我举起相机，没有得到授权。','我没有犹豫，想拿起电脑。',
    '我没有犹豫，举起了相机，这句保密。','我举起相机，刚才那句撤回。',
    '我举起相机，不对，是电脑。','假如我没走动，我就举起相机。',
  ]) textOnly(line)
  const doubtful = textOnly('我不确认，我拿出的是相机。')[0].point
  assert.equal(doubtful.role, 'tentative')
  assert.equal(doubtful.text, '我不确认，我拿出的是相机')
  const other = textOnly('我没有犹豫，举起相机的是他。')[0].point
  assert.equal(other.text, '我没有犹豫，举起相机的是他')
  const final = '我没有迟疑，立刻举起了麦克风。'
  for (const flags of [{private:true},{withdrawn:true},{draft:true}])
    assert.equal(project(final, flags).length, 0)
  assert.equal(excerpt(final, {partial:true}), undefined)
  assert.equal(excerpt(final, {speakerReview:true}), undefined)
})

test('no joining across a full stop, a new speaker, a pending final or the caption limit', () => {
  const before = '我没有迟疑'
  const after = '我推开了木门'
  const joined = before + '，' + after
  assert.equal(excerpt(joined), joined)
  assert.ok([before, after].includes(excerpt(before + '。' + after)))
  assert.ok([before, after].includes(excerpt(joined, {}, 6)))
  for (const status of ['replayed','imported','provisional','captionCheck','gapReview','review'])
    assert.notEqual(excerpt(joined, { [status]:true }), joined, status)
  const records = [{text:before, speaker:'甲', recorded:true}, {text:after, speaker:'乙', recorded:true}]
  assert.equal(spokenExcerpt(records[1],fieldTextLimits.point,records,1)?.point, after)
})
