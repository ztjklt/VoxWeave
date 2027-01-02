import test from 'node:test'
import assert from 'node:assert/strict'
import { frameDelivery } from '../src/pen/penDelivery.js'
import { mapContour, mapContourMillis } from '../src/pen/mapContour.js'
import { flattenPath } from '../src/pen/nib.js'

test('思维导图大节点沿入线接住笔尖，绕行两笔后在同一点收笔', () => {
  for (const [w,h] of [[320,138],[568,230],[632,280],[460,194],[720,510],[1000,460]]) {
    for (const kind of ['art','idea']) for (const id of ['a','x-01','长句','fzz','bss','22']) {
      for (const entry of ['left','right','top','bottom']) {
        const spec = { w,h,kind,id,entry }
        const contour = mapContour(spec)
        const strokes = frameDelivery({ ...spec,contour })
        const ink = contour.map(p => flattenPath(p.d,4)[0])
        const port = entry === 'top' ? [w/2,9] : entry === 'bottom' ? [w/2,h-10] : [8,h/2]
        assert.equal(strokes.length, 2)
        for (const [i,row] of ink.entries()) {
          const last = ink[1-i].at(-1)
          assert.deepEqual([row[0].x,row[0].y], [last.x,last.y])
          if (!i) assert.deepEqual([row[0].x,row[0].y], port)
          for (const {d} of strokes[i].lines) {
            const rail = [...d.matchAll(/[ML]([-\d.]+) ([-\d.]+)/gu)]
            assert.ok(rail.length > 20)
            for (const [,x,y] of rail) {
              const gap = Math.min(+x,w-x,+y,h-y)
              assert.ok(gap > 0 && gap < 30, JSON.stringify({ spec,x,y }))
            }
          }
        }
        const [first, second] = strokes.map(run=>run.style)
        assert.equal(first['--ink-at'],'0ms')
        assert.ok(parseFloat(second['--ink-at']) > parseFloat(first['--ink-span']))
        assert.ok(parseFloat(second['--ink-at'])+parseFloat(second['--ink-span']) < mapContourMillis)
        assert.ok(strokes.reduce((n,line)=>n+line.length,0) > 1.5*(w+h))
      }
    }
  }
})

test('窄框、同权对照、转折与问题保留原来的独立手势', () => {
  const spec = { w:604,h:230,kind:'idea',id:'same',entry:'bottom' }
  for (const patch of [{w:221},{h:98},{w:Infinity},{h:NaN},{kind:'pair'},{kind:'turn'},{kind:'question'}])
    assert.equal(mapContour({ ...spec,...patch }),undefined)
  assert.deepEqual(mapContour(spec),mapContour({...spec}))
  assert.notDeepEqual(mapContour(spec),mapContour({...spec,id:'next'}))
})
