// Retain the original JPEG bytes and timestamps. Group writes into small
// append-only files so a 15-minute recording does not create and remove
// tens of thousands of files while the recognizer is running.
import { closeSync, openSync, readFileSync, readSync, writeSync } from 'node:fs'
import assert from 'node:assert/strict'
import { join, resolve } from 'node:path'

const single = /^\d+\.jpg$/u
const packet = /^(reel-\d{6}\.mjpg)@(\d+)\+(\d+)$/u
export const frameName = (name) => single.test(name) || packet.test(name)
export function frameFile(name) {
  assert.ok(frameName(name))
  return name.split('@')[0]
}
function write(fd, bytes) {
  let at = 0
  while (at < bytes.length) {
    const wrote = writeSync(fd, bytes, at, bytes.length - at)
    assert.ok(wrote)
    at += wrote
  }
}
export function frameStore(dir, size = 96) {
  const log = openSync(join(dir, 'frames.tsv'), 'wx')
  let handle,
    file,
    count = 0,
    offset = 0
  return {
    push(now, bytes) {
      if (count % size === 0) {
        if (handle != null) closeSync(handle)
        file = 'reel-' + String(count / size).padStart(6, '0') + '.mjpg'
        handle = openSync(join(dir, file), 'wx')
        offset = 0
      }
      const ref = file + '@' + offset + '+' + bytes.length
      write(handle, bytes)
      write(log, Buffer.from(now + '\t' + ref + '\n'))
      offset += bytes.length
      count++
      return file
    },
    close() {
      if (handle != null) closeSync(handle)
      closeSync(log)
    },
  }
}

export function frameBytes(dir, name) {
  if (single.test(name)) return readFileSync(join(dir, name))
  const [, file, start, length] = packet.exec(name)
  assert.ok(+length > 0 && +length <= 16 * 1024 * 1024)
  const fd = openSync(join(dir, file), 'r')
  try {
    const bytes = Buffer.alloc(+length)
    assert.equal(readSync(fd, bytes, 0, bytes.length, +start), bytes.length)
    return bytes
  } finally {
    closeSync(fd)
  }
}

export function frameUrl(folder, side, name) {
  assert.ok(side === 'host' || side === 'screen')
  if (single.test(name)) return '../' + side + '/' + name
  const [, file, start, length] = packet.exec(name)
  const path = resolve(folder, side, file)
  assert.ok(!/[\n\r]/u.test(path))
  return 'subfile,,start,' + start + ',end,' + (+start + +length) + ',,:' + path.replaceAll("'", "'\\''")
}
