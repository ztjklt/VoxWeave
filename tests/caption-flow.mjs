// Synthetic public packets only. No server, timers, UI or device.
import assert from 'node:assert/strict'
import { voiceLines, voiceMotionChange, voiceBeats, projectedMeasure, previousLine } from '../src/fieldVoice.js'
import { roomForCaptionArt } from '../src/captionFlow.js'

const measure=projectedMeasure(c=>/[mwMW]/.test(c)?1.06:.63)
const batch=[
[10,'天色已经转晴。河面上浮起一层白雾。'],
[10,'先整理行李。接下来我们去办理托运。'],
[10,'沿着石阶向下，水声越来越清楚。'],
[12,'请带好雨具。小路尽头是试验田。'],
[10,'先放大图纸，再核对每一处标记。'],
[9,'海面平静了。我们继续向港口出发。'],
[8,'灯塔点亮。船只驶过海湾。'],
[8,'起点是「旧码头」，终点是北岸。'],
[7,'一开始，家里的花都开了。'],
[10,'原来是浓雾。船队并没有取消。'],
[9,'铺上薄纸，再写下自己的名字。'],
[9,'拾取温度，约 26 摄氏度。'],
[10,'路程不是 13.5 公里。'],
[10,'课堂结束，先交还 USB 设备。'],
[9,'还要移动 3.5 km 才到。'],
[8,'标牌上写着 Blue Sky。'],
[6,'阅读页面不是哪一句。'],
[6,'这次我们没有取消。'],
[6,'一条小路，两盏灯。'],
[6,'纸飞机已经飞走了。'],
[6,'看清楚（文字）。'],
[7,'再听一次，回复收到。'],
[8,'台阶除冰以后，可以走了。'],
[7,'港口还没开放，继续等待。'],
[10,'前面的人都带着背包。后面的人也到了。'],
[10,'我们走进大厅。把雨伞放在门口。'],
]
const wrap=(text,c)=>voiceLines(text,c,2,undefined,measure).visible.map(line=>line.map(p=>p.word).join(''))

const extra=[[6,'灯光配合强度变化，原来是按比例增加的。'],[9,'叠放的三张纸，标出了不同的海拔高度。'],[8,'先调节输入，再记录声音。亮灯后停下。'],[10,'一个人写出说明书。两个人一起复核数字。'],[6,'请看 👨‍👩‍👧‍👧 e\u0301 和 13.5 km。'],[12,'语速放慢，听众更容易记住前面三个步骤。']]

for (const [columns, text] of batch) {
  const rows = wrap(text, columns)
  assert.equal(rows.join(''), text)
  assert.ok(rows.length <= 2)
  assert.ok(rows.every(s => measure(s) <= columns + 1e-6))
  assert.deepEqual(wrap(text, columns), rows)
}
assert.deepEqual(wrap('请带好雨具。小路尽头是试验田。', 12), ['请带好雨具。','小路尽头是试验田。'])
assert.deepEqual(wrap('铺上薄纸，再写下自己的名字。', 9), ['铺上薄纸，','再写下自己的名字。'])
assert.deepEqual(wrap('看清楚（文字）。', 6), ['看清楚','（文字）。'])
assert.deepEqual(wrap('纸飞机已经飞走了。', 6), ['纸飞机已经','飞走了。'])
assert.ok(wrap('还要移动 3.5 km 才到。', 9).some(r => r.includes('3.5 km')))
assert.ok(wrap('这次我们没有取消。', 6).some(r => r.includes('没有取消')))
assert.ok(wrap('路程不是 13.5 公里。', 10).some(r => r.includes('不是 13.5 公里')))
assert.equal(previousLine('旅程延长了 100 公里。', 6, measure), '')
assert.equal(previousLine('海面稳定了，货轮没有取消。', 9, measure), '货轮没有取消。')

// Whole-word packing at eight columns can leave a leading comma after a
// closing quote. Record this limit separately. Do not delete either mark.
const hanging = batch.filter(([c,t]) => wrap(t,c).some(row =>
  /^[，、。！？；：）】」》]/u.test(row) || /[（【「《]$/u.test(row))).length

let packets = 0, saturated = 0
for (const [columns, text] of [...batch, ...extra]) {
  let prior
  const chars = Array.from(text)
  for(let i = 1; i <= chars.length; i++) {
    const part = chars.slice(0,i).join('')
    const next = {serial: 1, text: part}
    const change = voiceMotionChange(prior, next)
    const shape = voiceLines(part, columns, 2, change, measure)
    const lines = voiceBeats(shape, change, false)
    const shown = lines.flat().map(g => g.glyph).join('')
    assert.ok(part.endsWith(shown))
    assert.equal(Object.hasOwn(shape,'accent'), true)
    if (shape.accent) assert.ok(shape.visible.flat().includes(shape.accent))
    assert.ok(lines.length >= 1 && lines.length <= 2)
    for (const line of lines) {
      const row = line.map(g => g.glyph).join('')
      assert.ok(row.trim() && measure(row) <= columns + 1e-6)
      for (const {glyph,offset,motion} of line) {
        assert.equal(chars.slice(offset,offset+Array.from(glyph).length).join(''),glyph)
        if (motion) assert.ok(offset >= change.from && offset < change.until)
      }
    }
    if (shown !== part) saturated++
    packets++
    prior = next
  }
}
const change = voiceMotionChange({serial:4, text:'已向南行驶'}, {serial:4, text:'已向北行驶', final:true})
const moved = voiceBeats(voiceLines('已向北行驶',8), change, true).flat()
assert.equal(moved.filter(g => g.motion).map(g => g.glyph).join(''), '北')
assert.ok(moved.every(g => !g.delay && !g.recent))
const family = '👨‍👩‍👧‍👧'
const joined = voiceBeats(voiceLines('前排'+family+'一起鼓掌', 6, 2, undefined, measure), {from:0,until:20,append:true},false).flat()
assert.ok(joined.some(g => g.glyph === family))
assert.equal(joined.find(g => g.glyph === family)?.offset, 2)
assert.equal(measure('e\u0301'), measure('e'))

const box = {columns: 14, lines: 2}
const short = voiceLines('枝叶慢慢展开',14,2,undefined,measure).visible
const full = voiceLines('枝叶慢慢展开，花瓣随风飘落',14,2,undefined,measure).visible
assert.equal(roomForCaptionArt(short,box,5,0,measure),true)
assert.equal(roomForCaptionArt(full,box,5,0,measure),false)
assert.equal(roomForCaptionArt(short,{...box,lines:1},3,0,measure),false)
assert.equal(roomForCaptionArt(short,box,3,-1,measure),false)
for(const [c,t] of batch) {
  const single = voiceLines(t,c,1,undefined,measure).visible
  assert.equal(single.length,1)
  assert.ok(t.endsWith(single[0].map(p=>p.word).join('')))
}
console.log({full:batch.length, packets, saturated, hanging})
