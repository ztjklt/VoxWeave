// A small, synthetic rehearsal. The chapter list contains no scene types,
// layout data, manual cues or artwork ids. It uses the live picture selector.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
const lines = [
  ['起笔', '我想把春天，寄给一个很久不见的朋友。'],
  ['渡口', '远山还没醒，小船已经划开了清晨的湖面。'],
  ['心跳', '说实话，我当时有点紧张。'],
  ['信纸', '我把这幅山水画，套色印在了信纸上。'],
  ['帮手', '我找了一个小助手，它是我自己做的智能体。'],
  ['星光', '它把散落在各个地方的数据，连成一片星空。'],
  ['放映', '最后，这封信变成了一场只有两个人的电影。'],
  ['回信', '没想到，他当天就回了信。'],
  ['花开', '他说，窗前那朵山茶花，也开了。'],
]
const dir = 'output/album'
mkdirSync(dir, { recursive: true })
let at = 0
const timeline = [],
  audio = []
for (const [name, text] of lines) {
  execFileSync('say', ['-v', 'Tingting', '-r', '184', '-o', dir + '/take.aiff', text])
  const pcm = execFileSync('ffmpeg', [
    '-v',
    'error',
    '-i',
    dir + '/take.aiff',
    '-af',
    'silenceremove=start_periods=1:start_threshold=-50dB:start_silence=0.06',
    '-ar',
    '24000',
    '-ac',
    '1',
    '-f',
    's16le',
    'pipe:1',
  ])
  const duration = Math.ceil(pcm.length / 48)
  const gap = 1250
  timeline.push([at, duration, name, text.slice(0, -1)])
  audio.push(pcm, Buffer.alloc(48 * (duration + gap) - pcm.length))
  at += duration + gap
}
execFileSync(
  'ffmpeg',
  [
    '-y',
    '-v',
    'error',
    '-f',
    's16le',
    '-ar',
    '24000',
    '-ac',
    '1',
    '-i',
    'pipe:0',
    '-b:a',
    '128k',
    'public/art/album-talk.mp3',
  ],
  { input: Buffer.concat([...audio, Buffer.alloc(48 * 7700)]) },
)
writeFileSync('src/motion/albumTalk.json', JSON.stringify(timeline, null, 2) + '\n')
console.log(at + 7700)
