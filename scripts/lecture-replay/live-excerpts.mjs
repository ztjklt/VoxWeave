// Extract both passages from one uninterrupted live Mac take. Never reset
// the canvas at the start of the promise. Match every compressed video packet
// against that take, including the first and last frame of the new file.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { constants, copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { filmPackets } from './film-packets.mjs'

const source = resolve(process.argv[2], 'lecture')
const target = resolve(process.argv[3])
const withContext = process.argv.includes('--context')
const take = JSON.parse(readFileSync(join(source, 'run.json'), 'utf8'))
const movie = join(source, 'pair.mp4')
const voice = join(source, 'source.mp3')
assert.ok(take.mac && take.listen && take.kind === 'lecture' && take.from === 0)
assert.deepEqual(take.errors, [])
assert.equal(createHash('sha256').update(readFileSync(voice)).digest('hex'), take.hash)
const qc = JSON.parse(readFileSync(join(source, '音画核对.json'), 'utf8'))
assert.equal(qc.frames, Math.ceil(take.finish * 30))
assert.ok(qc.probes.length >= 5 && qc.probes.every((p) => Math.abs(p.offsetMs) < 2))
assert.ok(qc.continuity?.checkedSamples >= Math.round(take.finish * 8000) - 80)

function videoPackets(file, start, duration, standalone = false) {
  const result = execFileSync(
    'ffprobe',
    [
      '-v',
      'error',
      '-select_streams',
      'v:0',
      ...(standalone ? [] : ['-read_intervals', start + '%+' + (duration + 2)]),
      '-show_packets',
      '-show_entries',
      'packet=pts_time,dts_time,flags,data_hash',
      '-show_data_hash',
      'sha256',
      '-of',
      'json',
      file,
    ],
    { maxBuffer: 2 ** 22 },
  )
  return filmPackets(JSON.parse(result).packets, start, duration, standalone)
}

const copy = (file, path) =>
  copyFileSync(join(source, file), join(path, file), constants.COPYFILE_EXCL | constants.COPYFILE_FICLONE)
function excerpt(kind, from, finish) {
  const folder = join(target, kind)
  mkdirSync(folder)
  const duration = Math.round((finish - from) * 30) / 30
  assert.equal(+(from + duration).toFixed(4), finish)
  const file = join(folder, 'pair.mp4')
  execFileSync('ffmpeg', [
    '-nostdin',
    '-v',
    'error',
    '-xerror',
    '-ss',
    String(from),
    '-i',
    movie,
    '-i',
    voice,
    '-map',
    '0:v',
    '-map',
    '1:a',
    // Decode across the MP3 bit reservoir before the cut. A demuxer seek
    // at the cut can mute the first few source frames.
    '-af',
    'atrim=start=' + from + ':duration=' + duration + ',asetpts=PTS-STARTPTS',
    '-c:v',
    'copy',
    '-c:a',
    'aac',
    '-b:a',
    '144k',
    '-t',
    String(duration),
    '-movflags',
    '+faststart',
    file,
  ])
  const packets = videoPackets(file, 0, duration, true)
  assert.equal(packets.length, Math.round(duration * 30))
  assert.deepEqual(packets, videoPackets(movie, from, duration))
  copy('source.mp3', folder)
  copy('host.json', folder)
  copy('clock.json', folder)
  for (const side of ['host', 'screen']) {
    mkdirSync(join(folder, side))
    copy(side + '/frames.tsv', folder)
  }
  const run = {
    ...take,
    kind,
    from,
    finish,
    spokenUntil: finish,
    continuous: true,
    verifiedPackets: packets.length,
  }
  writeFileSync(join(folder, 'run.json'), JSON.stringify(run) + '\n')
  writeFileSync(join(folder, 'clip.json'), JSON.stringify({ ...run, hz: 30 }) + '\n')
  console.log(kind, from, finish, '逐帧码流与整讲一致', packets.length)
}
mkdirSync(target)
// Quiet gaps following “砍伐许可的证据” and “回到东山口这个案”.
excerpt('loss', 374, 418.6)
excerpt('promise', 484, 509.6)
// The uninterrupted bridge also contains the scene about surviving
// vegetation and the intervening policy discussion.
if (withContext) excerpt('context', 374, 509.6)
