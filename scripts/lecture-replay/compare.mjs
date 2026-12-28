// Same section of the two 1× recordings. Only the audience viewport is cropped.
import { chromium } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
const root = 'output/原声随讲复测'
const camera = process.argv.includes('--camera')
const cover = join(root, camera ? 'camera.png' : 'compare.png')
const clip = 'previews/原声随讲/' + (camera ? '镜头回访' : '字幕交接') + '·修正前后.mp4'
const media = camera
  ? ['旧镜头', '新镜头'].flatMap((dir) => ['-i', join(root, dir, 'pair.mp4')])
  : ['全场', '复录'].flatMap((dir) => ['-ss', '18', '-i', join(root, dir, 'films/span-120000.mp4')])
const crop = camera ? '1440:900:1384:76' : '1152:688:1528:288'
const width = camera ? 1440 : 1152
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const tab = await browser.newPage({ viewport: { width: 2 * width + 4, height: 86 } })
  await tab.setContent(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>
    body{display:flex;margin:0;color:#fffdf0;background:#102f2a;font:600 32px/1 "PingFang SC",sans-serif}
    div{flex:1;height:86px;display:flex;align-items:center;padding:0 38px;gap:22px;background:#504438}
    div+div{margin-left:4px;background:#164838}span{font-size:24px;color:#fcdfb4;font-weight:400}
    small{margin-left:auto;font-size:23px;color:#f8f0dd;font-weight:400}
    </style>${
      camera
        ? '<div>原镜头<span>比较与回访</span><small>09:14 — 09:35</small></div><div>新镜头<span>同一张图，近看当前分支</span><small>独立大屏　原速 1×</small></div>'
        : '<div>修正前<span>下一句挤掉更正</span><small>02:18 — 02:30</small></div><div>修正后<span>更正留在上行，新话照常出现</span><small>大屏局部　原速 1×</small></div>'
    }`)
  await tab.screenshot({ path: cover })
} finally {
  await browser.close()
}
execFileSync(
  'ffmpeg',
  [
    '-hide_banner',
    '-v',
    'error',
    '-y',
    ...media,
    '-i',
    cover,
    '-ss',
    camera ? '554' : '138',
    '-i',
    join(root, '复录/source.mp3'),
    '-filter_complex',
    `[0:v]crop=${crop}[a];[1:v]crop=${crop}[b];[a]pad=iw+4:ih:0:0:color=0x102f2a[p];[p][b]hstack[pair];[2:v][pair]vstack,format=yuv420p[out]`,
    '-map',
    '[out]',
    '-map',
    '3:a',
    '-r',
    '30',
    '-c:v',
    'libx264',
    '-threads',
    '3',
    '-crf',
    '17',
    '-preset',
    'veryfast',
    '-c:a',
    'aac',
    '-b:a',
    '144k',
    '-t',
    camera ? '21' : '12',
    '-movflags',
    '+faststart',
    clip,
  ],
  { stdio: 'inherit' },
)
