import { segmenter } from '../server/speech.js'
import test from 'node:test'
import assert from 'node:assert/strict'

// 10 ms bins. Use a synthetic changing foreground and a continuous room
// tone. No words, microphone data, provider or speech model.
function tone(volume, phase) {
  const bin = Buffer.alloc(480)
  for (let j=0;j<240;j++) bin.writeInt16LE(Math.round(volume*Math.sin(j*Math.PI/40 + phase)),j*2)
  return bin
}

function lesson({ length=290, rest=32, low=620, constant=false, interrupt=false,
  onset='speech', live=true, adaptive=true, high=14500, first=false } = {}) {
  const syllable = i => tone((constant || i%13<4 ? high : high/3), i/4)
  const input = first ? [] : [...Array.from({length:10},(_,i)=>syllable(i)), ...Array(40).fill(Buffer.alloc(480))]
  const start=input.length
  for (let i=0;i<length;i++) input.push(syllable(i))
  for (let i=0;i<rest;i++) input.push(tone(interrupt && i===15 ? high : low, i/4))
  const edge=Math.floor(input.length/10)
  for (let i=0;i<80;i++) {
    const buf=tone(low,i/3)
    if (onset==='tick' && i===0) buf.writeInt16LE(31000,226)
    if (onset==='dc') for (let k=0;k<480;k+=2) buf.writeInt16LE(8200,k)
    input.push(onset==='speech' ? syllable(i) : buf)
  }
  while(input.length%10)input.push(onset==='speech' ? syllable(0) : tone(low,0))
  const pcm=[], commits=[]
  const s=segmenter(buf=>pcm.push(buf),(from,to)=>commits.push([from,to,pcm.length]),4,125,live,adaptive)
  for(let i=0;i<input.length;i+=10)s.frame(Buffer.concat(input.slice(i,i+10)))
  s.finish()
  assert.deepEqual(Buffer.concat(pcm),Buffer.concat(input))
  for(const [from,to,n]of commits)assert.ok(from<to && to*10===n)
  return {next:commits.filter(([from])=>from>=start/100),edge}
}

test('第二句话已经说完，底噪下的完整停顿把新起音交给下一句',()=>{
  for (const n of [258,288,330]) for (let offset=0;offset<10;offset++) {
    const {next,edge}=lesson({length:n+offset})
    assert.equal(next.length,2,String(n+offset))
    assert.equal(next[0][2],edge)
    assert.equal(next[0][1],next[1][0])
  }
})

test('不改变文件、开场、无停顿语流和低可信起声，尤其不让短暂降音切开一句话',()=>{
  for(const o of [{first:true},{live:false},{adaptive:false},{rest:0},{rest:29},{interrupt:true},
    {length:160},{low:2000},{constant:true},{high:3100},{onset:'dc'},{onset:'tick'},{onset:'bed'}])
    assert.equal(lesson(o).next.length,1,JSON.stringify(o))
})
