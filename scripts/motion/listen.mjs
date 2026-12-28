// Deliberately exercise the same local speech worker that handles the live mic.
// The worker receives no file path, transcript, title, hint, or future packet.
import { EventEmitter } from 'node:events'
import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { connectSpeech } from '../../server/speech.js'
import { localSupport } from '../../server/local.js'

const [file, seconds, destination, stream] = process.argv.slice(2)
if (!localSupport().whisper || !file || !destination) throw Error('本机听写环境、输入、秒数和输出文件必需')
const audio = execFileSync(
  'ffmpeg',
  ['-v', 'error', '-i', file, '-vn', '-t', seconds, '-ar', '24000', '-ac', '1', '-f', 's16le', 'pipe:1'],
  { maxBuffer: 80 * 1024 * 1024 },
)
const emit = stream === '--events' ? (packet) => process.stdout.write(JSON.stringify(packet) + '\n') : null
const packets = Math.ceil(audio.length / 4800) + 18
const client = new EventEmitter()
const events = []
const provider = localSupport().speakers ? 'whisper-speakers' : 'whisper'
let start,
  sent = 0,
  timer
client.readyState = 1
client.close = () => {
  if (client.readyState === 3) return
  clearTimeout(timer)
  client.readyState = 3
  client.emit('close')
}
function feed() {
  if (client.readyState !== 1) return
  if (sent === packets) return client.emit('message', 'stop', false)
  const b = Buffer.alloc(4800)
  if (sent * 4800 < audio.length) audio.copy(b, 0, sent * 4800, (sent + 1) * 4800)
  if (emit) {
    let energy = 0
    for (let i = 0; i < b.length; i += 2) energy += b.readInt16LE(i) ** 2
    emit({
      time: Math.round(performance.now() - start),
      level: Math.min(1, Math.sqrt(Math.sqrt(energy / 2400) / 6800)),
    })
  }
  client.emit('message', b, true)
  timer = setTimeout(feed, Math.max(0, start + 100 * ++sent - performance.now()))
}
client.send = (raw) => {
  const msg = JSON.parse(raw)
  if (msg.ready) {
    start = performance.now()
    emit?.({ ready: true })
    return feed()
  }
  const time = Math.round(performance.now() - start)
  if (msg.error) {
    client.close()
    throw Error(msg.error)
  }
  if (msg.partial || msg.final || msg.warning || msg.end) events.push({ time, ...msg })
  if (msg.partial || msg.final || msg.end) emit?.({ time, ...msg })
  if (msg.final || msg.end) {
    if (!emit) console.log(time, msg.final?.length || 'end', sent)
    writeFileSync(destination, JSON.stringify({ provider, received: sent, hints: '', events }), {
      mode: 0o600,
    })
  }
  if (msg.end) client.close()
}
connectSpeech(client, {}, provider, '', undefined, { preview: true })
