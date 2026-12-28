import albumLines from './motion/albumTalk.json' with { type: 'json' }
import practice from './motion/practice.json' with { type: 'json' }
import { wetlandChapters, wetlandStory } from './wetlandStory.js'
import { lectureExamples } from './lectureExamples.js'
import { wetlandDuration, wetlandOverview, wetlandTimings } from './wetlandTiming.js'

// Local narrated rehearsal. These are ASR hypotheses and approved example
// outlines only. The normal Studio projection decides placement and motion.
const bookLines = [
  [0, 5700, '开场', '这次的书展筹备，包括场馆选择、乙馆试展和入场路线。'],
  [7500, 3500, '选址', '今年的春日书展，我们在看两个场地。'],
  [12800, 5300, '两馆对比', '对比一下，甲馆总容量 300 人，乙馆总容量 200 人。'],
  [19900, 4400, '乙馆试展', '先看乙馆。周六，我们会举办一场内部试展。'],
  [26100, 5100, '入场路线', '读者从南门入场，沿着花园小径，走到绘本区。'],
  [33000, 5300, '回到甲馆', '再说说甲馆。扣掉设备区，可用座位只有 260 个。'],
  [40100, 4000, '取消试展', '刚收到通知，乙馆周六的试展已经取消了。'],
]
export function bookFair(step) {
  const outline = [],
    sources = {}
  function branch(label, items) {
    const pointSources = items.map(([, i]) => i)
    outline.push({ label, points: items.map(([point]) => point), pointSources })
    sources[label] = [...new Set(pointSources)]
  }
  if (step) {
    branch('书展筹备', [])
    sources['书展筹备'] = [0]
  }
  if (step >= 2) {
    const venues =
      step === 2
        ? [['两个候选场馆', 1]]
        : [
            ['甲馆总容量 300 人', 2],
            ['乙馆总容量 200 人', 2],
          ]
    if (step >= 6) venues.push(['甲馆可用座位 260 个', 5])
    branch('场馆选择', venues)
  }
  if (step >= 4) branch('乙馆试展', [step >= 7 ? ['周六试展已取消', 6] : ['周六举办内部试展', 3]])
  if (step >= 5)
    branch('入场路线', [
      ['南门入场', 4],
      ['沿花园小径到绘本区', 4],
    ])
  return {
    title: '春日书展',
    subtitle: '现场试讲',
    theme: 'ink',
    speech: 'local',
    writer: 'excerpt',
    saving: false,
    showcase: true,
    voiceDemo: true,
    topicStep: step,
    overview: true,
    records: bookLines.slice(0, step).map(([, , , text]) => ({ text })),
    outline,
    sources,
  }
}

function events(lines) {
  const cues = []
  for (const [id, [start, duration, , text, offsets]] of lines.entries()) {
    const words = Array.from(text)
    for (let k = 1; k < words.length; k++) {
      if (/\d/u.test(words[k]) && /\d/u.test(words[k - 1])) continue
      const partial = words.slice(0, k).join('')
      cues.push({
        at: start + (offsets?.[k - 1] ?? Math.round(((duration - 380) * k) / words.length)),
        item: {
          id,
          replace: true,
          partial: lines === bookLines && id === 2 && k <= 9 ? partial.replace('甲馆', '甲管') : partial,
        },
      })
    }
    cues.push({ at: start + duration - (offsets ? 0 : 120), item: { id, final: text } })
    cues.push({ at: start + duration + 350, step: id + 1 })
  }
  return cues
}

const wetlandLines = wetlandChapters.map(([name, text], i) => {
  const [start, duration, offsets] = wetlandTimings[i]
  return [start, duration, name, text, offsets]
})

const book = {
  label: '书展现场试讲',
  description: '合成旁白 · 模拟转写',
  audio: '/art/book-fair.mp3',
  lines: bookLines,
  timeline: events(bookLines),
  build: bookFair,
  overview: 46600,
  duration: 49900,
}
const wetland = {
  label: '湿地的变化 · 虚构故事试讲',
  description: '合成旁白 · 模拟转写',
  audio: '/art/wetland-story.mp3',
  lines: wetlandLines,
  timeline: events(wetlandLines),
  build: wetlandStory,
  overview: wetlandOverview,
  duration: wetlandDuration,
}

// An authored narration for visitors without a microphone. Only the lines
// heard up to the current beat enter the same director as public live text.
export function printPractice(step) {
  const records = practice.slice(0, step).map(([, , , text]) => ({ text }))
  const outline = [],
    sources = {}
  for (const [i, { text }] of records.entries()) {
    // These are the rehearsal's authored chapter boundaries. The drawing
    // choice and all updates still pass through the live projection.
    const starts = ['开场', '账单', '卡面', '观点', '报告', '软件', '短片']
    const section = !i || starts.includes(practice[i][2]) ? outline.length + 1 : outline.length
    const label = '片段 ' + section
    if (!sources[label]) {
      sources[label] = []
      outline.push({ label, from: '记录', points: [], pointSources: [] })
    }
    sources[label].push(i)
    outline.at(-1).pointSources.push(i)
    outline.at(-1).points.push(text)
  }
  return {
    title: '纸上的故事',
    subtitle: '合成语音试讲',
    theme: 'ink',
    speech: 'local',
    writer: 'excerpt',
    saving: false,
    showcase: true,
    motionSession: true,
    voiceDemo: 'press',
    topicStep: step,
    overview: true,
    sceneMode: 'auto',
    autoArt: false,
    records,
    outline,
    sources,
  }
}
const [lastStart, lastDuration] = practice.at(-1)
const press = {
  label: '随声动画试讲',
  description: '合成旁白 · 模拟转写',
  audio: '/art/print-talk.mp3',
  lines: practice,
  timeline: events(practice),
  build: printPractice,
  overview: lastStart + lastDuration + 2850,
  duration: lastStart + lastDuration + 7250,
}
// Chapter names are navigation only. A new rehearsal point uses the same
// public excerpt, director, layout and artwork as an unscripted sentence.
export function albumPractice(step) {
  const records = albumLines.slice(0,step).map(([, , ,text])=>({text}))
  const outline = records.map(({text},i)=>({
    label:'片段 '+(i+1),from:'记录',points:[text],pointSources:[i],
  }))
  return {...printPractice(0),title:'春天的来信',voiceDemo:'album',topicStep:step,records,outline,
    sources:Object.fromEntries(outline.map((b,i)=>[b.label,[i]]))}
}
const [lastAt,lastSpeech] = albumLines.at(-1)
const album = {
 label:'画中有声 · 试讲',
 description:'合成旁白 · 模拟转写',
 audio:'/art/album-talk.mp3',
 lines:albumLines,
 timeline:events(albumLines),
 build:albumPractice,
 overview:lastAt+lastSpeech+4550,
 duration:lastAt+lastSpeech+8950,
}
export function voiceRehearsal(kind) {
  if(kind==='album') return album
  if (kind === 'press') return press
  return lectureExamples.get(kind) || (kind === 'wetland' ? wetland : book)
}
