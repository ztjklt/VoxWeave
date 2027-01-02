import assert from 'node:assert/strict'
import test from 'node:test'
import * as small from '../src/smallPrint.js'

// Synthetic, anonymous strokes with a much brighter illustration elsewhere
// on the page. No picture, recording, vocabulary or recognition engine.
function plate({right=false,degrees=0,negative=false,mark='letters',offset=0}={}) {
  const width=572,height=306
  const gray=new Uint8Array(width*height).fill(negative?22:239)
  const a=Math.PI*degrees/180,c=Math.cos(a),s=Math.sin(a)
  for(let y=0;y<height;y++){
    for(let x=0;x<width;x++){
      const i=y*width+x
      if(x>=118&&x<454&&y>42&&y<260&&((y+x)%23<5||x%41<7))
        gray[i]=negative?246:11
      const dx=x-(right?509:62),dy=y-140-offset
      const u=Math.floor(dx*c+dy*s+36),v=Math.floor(-dx*s+dy*c+7)
      if(u<0||u>=72||v<0||v>=14)continue
      const k=u%14
      const stroke=mark==='letters'
        ? k<12&&(k<2||k>=10||v<2||v>=12||(v>=6&&v<8)||(k===5&&v<10))
        : mark==='bar'?v===7:mark==='frame'?k<9:mark==='none'?false:k<4&&v>4&&v<9
      if(stroke)gray[i]=negative?132:145
    }
  }
  return [gray,width,height]
}
for(const [right,negative,degrees] of [[false,false,47],[true,false,-30],[true,true,77],[false,true,-65],[false,false,90]]){
  test('separate lettering at '+degrees+'° with '+(negative?'light':'dark')+' ink',()=>{
    const args=plate({degrees,right,negative}),snapshot=args[0].slice()
    const bands=small.detachedNotes(...args)
    assert.equal(bands.length,1)
    const [band]=bands
    assert.ok(band.span>58&&band.depth>9&&band.span>band.depth*3)
    assert.deepEqual(args[0],snapshot)
  })
}
test('no new flag for blank area, rule, solid blocks or dots',()=>{
  for (const mark of ['none','frame','dots','bar']) for(const degrees of [0,42,90])
    assert.deepEqual(small.detachedNotes(...plate({mark,degrees})),[],mark+' '+degrees)
})
test('two detached columns cannot borrow one another’s reading',()=>{
  const [left,w,h]=plate({degrees:55})
  const [right]=plate({degrees:-48,right:true,offset:54})
  for(let i=0;i<left.length;i++) left[i]=Math.min(left[i],right[i])
  assert.equal(small.detachedNotes(left,w,h).length,2)
})
test('size limits and a clipped raster fail closed to the existing path',()=>{
  assert.deepEqual(small.detachedNotes(new Uint8Array(12),12,12),[])
  assert.deepEqual(small.detachedNotes(new Uint8Array(48),0,0),[])
})
test('a single reading, disagreements, partial words and weak scores cannot certify a line',()=>{
  const a={text:'材料规格',confidence:91},b={text:'材 料规格',confidence:86}
  assert.equal(small.sameNote(a,b),true)
  assert.equal(small.sameNote(a),false)
  assert.equal(small.sameNote(a,{...b,text:'材料规程'}),false)
  assert.equal(small.sameNote(a,{...b,confidence:78}),false)
  assert.equal(small.sameNote(b,b),false)
  assert.equal(small.sameNote({...a,text:'左侧'},{...a,text:'左侧'}),false)
  assert.equal(small.sameNote({...a,text:'材\n料规格'},b),false)
})
