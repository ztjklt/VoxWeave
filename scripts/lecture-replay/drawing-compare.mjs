// Two actual projector captures on the source MP3's clock. No redrawn
// overlays on either canvas. The bar outside the frame names the versions.
import { chromium } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

const output = 'previews/落笔成画'
const scratch = resolve('output/落笔验证/对照')
const dir = resolve('output/原声随讲复测/笔绘终版')
mkdirSync(scratch, { recursive: true })
mkdirSync(output, { recursive: true })
const cuts = [
  [437, 456, '01', '湿地考察', '一幅画怎样落到句子旁'],
  [831.5, 865.4, '02', '演讲收尾', '最后停在哪一个观点'],
]
const ffmpeg = (...args) =>
  execFileSync('ffmpeg', ['-nostdin', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' })
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const p = await browser.newPage({ viewport: { width: 2884, height: 80 } })
  for (const [start, end, id, title, question] of cuts) {
    if (process.argv[2] && id !== process.argv[2]) continue
    const header = join(scratch, id + '.png')
    await p.setContent(`<!doctype html><meta charset="utf-8"><style>
 body{margin:0;display:flex;font:600 31px/1 "PingFang SC",sans-serif;color:#fffcf1;background:#1b3b32}
 div{box-sizing:border-box;display:flex;align-items:center;gap:25px;width:1440px;padding:0 36px;height:80px;background:#524c40}
 div+div{margin-left:4px;background:#14483b}
 span,b,small{font-weight:500;font-size:24px}span{color:#eec894}b{color:#efebdc;margin-left:auto}small{color:#c1e5d5;margin-left:auto}
 </style><div>上次实录<span>大屏</span><b>${id}　${title}</b></div><div>笔绘试用版<span>大屏</span><small>${question}</small></div>`)
    await p.screenshot({ path: header })
    const base = Math.floor(start / 30) * 30
    const list = join(scratch, id + '.txt')
    writeFileSync(
      list,
      Array.from(
        { length: Math.ceil((end - base) / 30) },
        (_, n) => "file '" + join(dir, 'films', 'span-' + (base + 30 * n) * 1000 + ".mp4'"),
      ).join('\n') + '\n',
    )
    ffmpeg(
      '-ss',
      String(start),
      '-i',
      'previews/原声随讲/城市规划·讲者与大屏.mp4',
      '-ss',
      String(start - base),
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      list,
      '-i',
      header,
      '-ss',
      String(start),
      '-i',
      join(dir, 'source.mp3'),
      '-filter_complex',
      '[0:v]crop=1440:900:1384:76,pad=1444:900:0:0:color=0x18362b[l];[1:v]crop=1440:900:1384:76[r];[l][r]hstack[s];[s]pad=2884:980:0:80[p];[p][2:v]overlay=0:0,format=yuv420p[v]',
      '-map',
      '[v]',
      '-map',
      '3:a',
      '-threads',
      '4',
      '-c:v',
      'libx264',
      '-crf',
      '16',
      '-preset',
      'veryfast',
      '-c:a',
      'aac',
      '-b:a',
      '144k',
      '-t',
      String(end - start),
      '-movflags',
      '+faststart',
      join(scratch, id + '.mp4'),
    )
  }
} finally {
  await browser.close()
}
if (!process.argv[2] || process.argv[2] === '02') {
  const list = join(scratch, 'list.txt')
  writeFileSync(list, "file '01.mp4'\nfile '02.mp4'\n")
  ffmpeg(
    '-f',
    'concat',
    '-safe',
    '0',
    '-i',
    list,
    '-c',
    'copy',
    '-movflags',
    '+faststart',
    join(output, '原声·两版对照.mp4'),
  )
}
