// Keep earlier local recordings intact when producing a new desktop edition.
import { join } from 'node:path'
export function deliveryDir(fallback = '随讲成画·复测') {
  const edition = process.env.ZHIYU_BUILD_EDITION
  if (edition && !/^[\p{Script=Han}a-zA-Z0-9_-]{1,32}$/u.test(edition)) throw Error('无效版本目录')
  return join('release', edition || fallback)
}
