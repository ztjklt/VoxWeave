import { segmenter } from '../server/speech.js'
import assert from 'node:assert/strict'
import test from 'node:test'

// Make a syllabic foreground, without text, speech recognition or a clip.
function foreground(level, phase) {
  const bin = Buffer.alloc(480)
  for (let i=0; i<240; i++) bin.writeInt16LE(Math.round(level*Math.sin(i*Math.PI/60+phase)), 2*i)
  return bin
}

function example({ n=285, pause=28, stable=false, burst=false, dip=65, intro=false, stop=false }) {
  const bin = i => foreground(stable ? 7000 : i%13 < 3 ? 10500 : 3600, i/3)
  const low = Buffer.alloc(480)
  for (let i=0; i<240; i++) low.writeInt16LE(dip, i*2)
  const silence=Array.from({length:pause},()=>Buffer.from(low))
  if(burst) silence.at(-11).writeInt16LE(30000,244)
  const bins=[...Array.from({length:n},(_,i)=>bin(i)),...silence]
  if(!stop)bins.push(...Array.from({length:70},(_,i)=>bin(i+3)))
  if(intro)bins.unshift(...Array.from({length:12},(_,i)=>bin(i)),...Array(40).fill(Buffer.alloc(480)))
  while(bins.length%10) bins.push(stop ? low : bin(3))
  return Array.from({length:bins.length/10},(_,i)=>Buffer.concat(bins.slice(10*i,10*i+10)))
}

function collect(input, live=true, adaptive=true) {
  const pcm=[], turns=[]
  const s=segmenter(buf=>pcm.push(buf), (from,to)=>turns.push([from,to,pcm.length]),4,125,live,adaptive)
  for(const buf of input)s.frame(buf)
  s.finish()
  assert.deepEqual(Buffer.concat(pcm), Buffer.concat(input))
  for(const [from,to,packets] of turns)assert(to>from && to*10===packets)
  return turns
}

test('本机首个完整停顿不必等满旧历史，起音包完整交给新段且原声逐字节守恒',()=>{
  for(const n of [261,279,283,341])for(let offset=0;offset<10;offset++){
    const first=n+offset
    const rows=collect(example({n:first}))
    assert.equal(rows.length,2,String(first))
    assert.equal(rows[0][2],Math.floor((first+28)/10))
    assert.equal(rows[0][1],rows[1][0])
  }
})

test('短间隔、受干扰的低谷、无起音与文件仍按旧边界，第一段之后不借用较短停顿',()=>{
  for(const opts of [{pause:20},{pause:24},{pause:0},{burst:true},{stable:true},{n:170},{dip:380},{stop:true}])
    assert.equal(collect(example(opts)).length,1,JSON.stringify(opts))
  assert.equal(collect(example({}),false).length,1)
  assert.equal(collect(example({}),true,false).length,1)
  assert.equal(collect(example({intro:true})).length,2)
})
test('最后一格的孤立点击或直流台阶不会抢发首段，真正的下个语音包能够判定',()=>{
  for(const constant of [false,true]){
    const input=example({n:281,pause:28})
    const frame=input[30]
    for(let i=4320;i<4800;i+=2)frame.writeInt16LE(constant?2800:0,i)
    if (!constant)frame.writeInt16LE(32000,4778)
    assert.equal(collect(input).length,1)
  }
})

test('起音恰好落在包尾，整包能量低也能保住停顿前后的边界',()=>{
  // Sweep packet alignment. The first weak cycle is followed by
  // sustained voice. It must never be copied to both neighbours.
  for (const amplitude of [610,820,1010]) for (let k=0;k<10;k++) {
    const input=example({n:272+k,pause:28})
    foreground(amplitude,.8).copy(input[30],k*480)
    const turns=collect(input)
    assert.deepEqual(turns.map(t=>t[2]),[30,input.length],String([amplitude,k]))
    assert.equal(turns[0][1],turns[1][0])
  }
})

test('明显低于人声的包尾和稳态噪声不把一个词交给新段',()=>{
  for (const amplitude of [75,150,250,370]) {
    const input=example({n:281,pause:28,stop:true})
    foreground(amplitude,.25).copy(input[30],4320)
    assert.equal(collect(input).length,1)
  }
})
