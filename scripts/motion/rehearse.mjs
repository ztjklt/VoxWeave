import { execFileSync } from 'node:child_process'
import { writeFileSync, mkdirSync } from 'node:fs'

const segments = [
  ['开场', '那天，我有点紧张。', '那天，我有点紧张'],
  ['账单', '这张账单上，有一笔二百八十二元的交易。', '这张账单上有一笔282元的交易'],
  ['查询', '我有点纳闷，来核对一下明细。', '我有点纳闷，来核对一下明细'],
  ['第一笔', '第一笔，一百一十三元。', '第一笔113元'],
  ['第二笔', '另一笔，一百六十九元。', '另一笔169元'],
  ['惊喜', '真没想到，两笔钱都花在了印刷上。', '真没想到，两笔钱都花在了印刷上'],
  ['卡面', '我有点得意，这就是我们制作的卡片。', '我有点得意，这就是我们制作的卡片'],
  ['底色', '先铺上一层底色。', '先铺上一层底色'],
  ['线稿', '再把线稿套印上去。', '再把线稿套印上去'],
  ['翻面', '我们把卡片翻到背面。', '我们把卡片翻到背面'],
  ['正面', '再把卡片翻回正面。', '再把卡片翻回正面'],
  ['观点', '我的观点是，少即是多。', '我的观点是少即是多'],
  ['举例', '比如，给画面多留一些空白。', '比如给画面多留一些空白'],
  ['报告', '我把制作过程写成了一份设计报告。', '我把制作过程写成了一份设计报告'],
  ['查阅', '翻开这份报告，查看配色方案。', '翻开这份报告查看配色方案'],
  ['软件', '我打开了一款视频剪辑软件。', '我打开了一款视频剪辑软件'],
  ['展开', '在这个软件里，展开右侧面板。', '在这个软件里展开右侧面板'],
  ['修改', '我有点尴尬，用它修改画面的亮度。', '我有点尴尬，用它修改画面的亮度'],
  ['短片', '我把过程录成了一段短片。', '我把过程录成了一段短片'],
  ['预览', '我很兴奋，预览这段短片的开头。', '我很兴奋，预览这段短片的开头'],
  ['回访', '回到刚才的账单，我终于松了一口气。', '回到刚才的账单，我终于松了一口气'],
]
const list = [],
  chunks = []
const out = 'output/motion'
mkdirSync(out, { recursive: true })
let ms = 0
for (const [name, voice, text] of segments) {
  const file = out + '/segment.aiff'
  execFileSync('say', ['-v', 'Tingting', '-r', '190', '-o', file, voice])
  const pcm = execFileSync('ffmpeg', [
    '-v',
    'error',
    '-i',
    file,
    '-af',
    'silenceremove=start_periods=1:start_threshold=-55dB:start_silence=0.08',
    '-ac',
    '1',
    '-ar',
    '24000',
    '-f',
    's16le',
    'pipe:1',
  ])
  const duration = Math.ceil(pcm.length / 48)
  list.push([ms, duration, name, text])
  const length = duration + 1650
  chunks.push(pcm, Buffer.alloc(length * 48 - pcm.length))
  ms += length
}
execFileSync(
  'ffmpeg',
  [
    '-v',
    'error',
    '-y',
    '-f',
    's16le',
    '-ar',
    '24000',
    '-ac',
    '1',
    '-i',
    'pipe:0',
    '-b:a',
    '112k',
    'public/art/print-talk.mp3',
  ],
  { input: Buffer.concat([...chunks, Buffer.alloc(48 * 5600)]) },
)
writeFileSync('src/motion/practice.json', JSON.stringify(list, null, 2) + '\n')
