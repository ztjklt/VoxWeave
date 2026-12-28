// Launch *only* an already signed, independent trial build. No microphone,
// saved presentations or personal profile. Only --listen-check uses local
// speech models, fed by a file-backed audio stream in place of the mic.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { setTimeout as delay } from 'node:timers/promises'
import { join, resolve } from 'node:path'
import { homedir, tmpdir } from 'node:os'
import { _electron as electron } from 'playwright-core'
import { desktopEdition } from '../desktop/edition.js'
import { runningPid, verifyApp } from './mac-app.mjs'

const bundle = realpathSync(process.argv[2])
const out = resolve(process.argv[3] || 'output/场景迭代/桌面真机')
const seekCheck = process.argv.slice(4).includes('--seek-check')
const listenFull = process.argv.slice(4).includes('--listen-full')
const listenShore = process.argv.slice(4).includes('--listen-shore')
const listenOpening = process.argv.slice(4).includes('--listen-opening')
const listenDistrict = process.argv.slice(4).includes('--listen-district')
const blind = process.argv[4] === '--listen-blind'
const compareDeep = blind && process.argv.includes('--deepseek-blind')
const listen = blind || listenFull || listenShore || listenOpening || listenDistrict || process.argv.slice(4).includes('--listen-check')
assert.ok(!listenFull || process.env.ZHIYU_FILM_LISTEN === '1', '--listen-full 需要 ZHIYU_FILM_LISTEN=1')
const original = listen || seekCheck || process.argv.slice(4).includes('--original')
assert.ok(!listen || (!seekCheck && !process.argv.includes('--record')))
const product = desktopEdition(true)
const executablePath = join(bundle, 'Contents/MacOS/Zhiyu')
const installed = join(homedir(), 'Applications/织语.app')
const prior = runningPid(installed)
verifyApp(bundle, true)
assert.equal(JSON.parse(readFileSync(join(bundle, 'Contents/Resources/app/package.json'))).zhiyuTrial, true)
assert.ok(!runningPid(bundle), 'Trial already running, no interaction attempted')
mkdirSync(out, { recursive: true })
const home = mkdtempSync(join(realpathSync(tmpdir()), 'zhiyu-smoke-'))
const env = { HOME: home, CFFIXED_USER_HOME: home, TMPDIR: home, PATH: '/usr/bin:/bin', LANG: 'zh_CN.UTF-8' }
const args = ['--mute-audio', '--disable-backgrounding-occluded-windows']
// Optional recording-only diagnostic. Keep the app's production defaults
// for the ordinary smoke, chapter and live transcription checks.
if (listen && process.env.ZHIYU_CAST_SOFTWARE === '1') args.push('--disable-gpu')
const errors = []
const url = 'http://127.0.0.1:' + product.port + '/'
const titleList = (instance) =>
  instance.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map((w) => w.getTitle()))
const savedVersion = '河岸骑行复测稿'
const savedPoint = '从老车站沿绿道骑到白塔'

async function openProjection(instance, click) {
  await click('演示选项')
  const [projection] = await Promise.all([
    instance.waitForEvent('window', { timeout: 9000 }),
    click('打开独立投影窗口'),
  ])
  return projection
}

async function saveExample(page, click) {
  await click('示例画布')
  await click(/河岸的周末/)
  await page.locator('.viewport').getByText(savedPoint, { exact: true }).waitFor()
  await click('存档当前画布')
  const dialog = page.getByRole('dialog', { name: '存档当前画布' })
  await dialog.getByLabel('存档名称').fill(savedVersion)
  await dialog.getByRole('button', { name: '保存版本', exact: true }).click()
  await dialog.waitFor({ state: 'hidden' })
  await click('返回首页')
  console.log('✓ 通过试用版界面保存河岸示例的命名存档')
}

async function restoreExample(instance, page, click) {
  await click('画布库')
  const library = page.getByRole('dialog', { name: '画布库' })
  await library.getByRole('button', { name: '河岸的周末的存档历史', exact: true }).click()
  const version = library
    .locator('.ca-version')
    .filter({ has: page.getByText(savedVersion, { exact: true }) })
  await version.getByRole('button', { name: '恢复为副本' }).click()
  await library.getByRole('button', { name: '创建并打开副本' }).click()
  await library.waitFor({ state: 'hidden' })
  await page.locator('.viewport').getByText(savedPoint, { exact: true }).waitFor()
  const projection = await openProjection(instance, click)
  await projection.locator('.viewport').getByText(savedPoint, { exact: true }).waitFor()
  await Promise.all([projection.waitForEvent('close'), click('返回首页')])
  console.log(
    '✓ 重启后从画布库的存档历史恢复「' + savedVersion + '」，讲者和新投影均显示「' + savedPoint + '」',
  )
}

// Sample the rendered SVG, including in-flight CSS transitions. The audience
// has no media clock. Pair its sample with the presenter's audio.currentTime.
function originalFrame(checkSeek) {
  const scene = document.querySelector('.story-scene[data-subject="wetland"]')
  const activeCue = checkSeek && document.querySelector('.field-camera-window > .story-cue')
  const arriving = checkSeek && document.querySelector('.field-camera-window > .story-scene[data-handoff]')
  const readable = (el) => !!el && Number(getComputedStyle(el).opacity) > .02
  const notice = checkSeek && document.querySelector('.toast')
  const popup = readable(notice) && notice.getBoundingClientRect()
  const overlapsNotice = (node) => {
    if (!readable(node)) return false
    const box = node.getBoundingClientRect()
    return box.top < popup.bottom && box.bottom > popup.top && box.left < popup.right && box.right > popup.left
  }
  const plate = scene?.querySelector('.wet-plate')
  const style = (selector) => {
    const node = plate?.querySelector(selector)
    return node && getComputedStyle(node)
  }
  const crown = style('[data-cut=yes] .wet-crown')
  const flagGroup = [...(plate?.querySelectorAll('.wet-plan-mark') || [])].find(
    (el) => Number(getComputedStyle(el).opacity) > 0.12,
  )
  const flag = flagGroup?.querySelector('.wet-flag')
  // During the crossfade the first SVG in the DOM is still the outgoing
  // preview. Check the incoming illustration as soon as it contributes ink.
  const landing = checkSeek && activeCue?.hasAttribute('data-complete') &&
    activeCue.querySelector('.wet-plate[data-plan=plant]') &&
    document.querySelector('.field-camera-window > .story-scene[data-node]')
  let flagHandoff
  if (landing && Number(getComputedStyle(landing).opacity) > .1) {
    const flags = [...landing.querySelectorAll('.wet-plate[data-plan=plant] .wet-flag')]
    flagHandoff = flags.length
      ? Math.min(...flags.map((node) => new DOMMatrix(getComputedStyle(node).transform).d))
      : 0
  }
  const media = [...document.querySelectorAll('audio,video')]
  const voice = document.querySelector('.voice-demo audio')
  const published =
    scene?.dataset.node &&
    document.querySelector('.field-node[data-id="' + CSS.escape(scene.dataset.node) + '"]')
  // The permanent scene may already be mounted behind a live card. Do
  // not count its off-screen copy of the same note a second time.
  const card = scene?.closest('.story-cue') || document
  const voiceCaption = checkSeek && document.querySelector('.voice-caption')
  const layer = checkSeek && document.querySelector('.field-camera-window .field-layer')
  const transform = layer?.style?.transform && new DOMMatrix(layer.style.transform)
  const camera = transform ? [
    +transform.e.toFixed(2), +transform.f.toFixed(2), +transform.a.toFixed(5),
    activeCue ? 'listening' : layer.dataset.lens || '',
  ] : undefined
  let captionConflict
  if (voiceCaption && readable(voiceCaption) && voiceCaption.checkVisibility({ visibilityProperty: true })) {
    const rect = voiceCaption.querySelector('.voice-phrase')?.getBoundingClientRect()
    const view = voiceCaption.closest('.field-root')?.querySelector('.field-camera-window')
    if (rect?.width && rect.height) {
      if (rect.x < -1 || rect.y < -1 || rect.right > innerWidth + 1 || rect.bottom > innerHeight + 1) {
        captionConflict = 'window'
      } else {
        // A docked caption is outside the clipped map. Only check the
        // map contents when they actually share the same viewport.
        const panels = '.transcript-window,.map-join,.stage-controls,.stage-flyout'
        const selectors = view && view.getBoundingClientRect().bottom <= rect.top + 1 ? panels
          : panels + ',.field-node,.field-wires [data-caption],.field-guide,.story-scene,.story-paper,.story-preview,.story-cue'
        const hit = [...document.querySelectorAll(selectors)].find((n) => {
          if (!n.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false
          const b = n.getBoundingClientRect()
          return b.width && b.height && rect.left + 1 < b.right && rect.right - 1 > b.left &&
            rect.top + 1 < b.bottom && rect.bottom - 1 > b.top
        })
        if (hit) captionConflict = hit.getAttribute('class') || hit.tagName
      }
    }
  }
  const items = [...card.querySelectorAll('.story-preview li')].map((li) => [
    li.dataset.action,
    li.textContent,
  ])
  return {
    ...(checkSeek && {
      camera,
      captionConflict,
      ending: !!document.querySelector('.field-map-window[data-ending]'),
      staking: !!flagGroup && parseFloat(getComputedStyle(flagGroup.querySelector('.wet-survey')).strokeDashoffset) < .9,
      captionPhase: !voiceCaption ? 'absent' : !readable(voiceCaption) ? 'transparent'
        : voiceCaption.hasAttribute('data-fading') ? 'fading' : 'visible',
      canopy: !!scene?.dataset.canopy && [...(plate?.querySelectorAll('.wet-canopy-line') || [])].some(
        (node) => readable(node) && parseFloat(getComputedStyle(node).strokeDashoffset) < .82),
      ...(scene?.dataset.node && !activeCue && {
        publishedLines: [...document.querySelectorAll('.field-node[data-pair=scene-line]')]
          .filter((node) => readable(node) && getComputedStyle(node).visibility === 'visible')
          .map((node) => node.querySelector('.field-words strong')?.textContent.trim() || ''),
      }),
      keptWater: plate?.dataset.plan === 'keep' && Number(style('.wet-glint')?.opacity) > 0.12,
      keptTrees: plate?.dataset.plan === 'keep' && Number(style('.wet-tree-kept')?.opacity) > 0.12,
      flagHandoff,
      sidebar: !!document.querySelector('.live-text'),
      draft: document.querySelector('.live-text .live-draft p')?.textContent || '',
      draftState: document.querySelector('.live-text .live-draft > div')?.textContent || '',
      ...(popup && {
        noticeVisible: true,
        noticeOverlap: [...document.querySelectorAll('.voice-phrase, .iv-bar button, .iv-bar span')]
          .some(overlapsNotice),
      }),
      captionWithCarry: document.querySelector('.voice-caption')?.textContent || '',
      planNode: !!document.querySelector('.field-node .field-piece[aria-label*="补种700亩红树"]'),
      cueKind: activeCue?.dataset.cue,
      entering: arriving?.dataset.subject,
      overlappingLegends: !!(activeCue && arriving && readable(activeCue.querySelector('figcaption')) &&
        readable(arriving.querySelector('figcaption')) && readable(activeCue) && readable(arriving)),
    }),
    scene: scene && { ...scene.dataset },
    legend: scene?.querySelector('.story-legend, .story-live-legend')?.textContent,
    cue: scene?.closest('.story-cue')?.dataset.cue,
    point: published?.querySelector('.field-piece')?.getAttribute('aria-label'),
    plate: plate && { ...plate.dataset },
    caption: [...document.querySelectorAll('.voice-caption .voice-line')].map((n) => n.textContent).join(''),
    items,
    grade: Number(style('.wet-brown')?.opacity) > 0.12,
    trace: Number(style('.wet-side-trace')?.opacity) > 0.12,
    silt: parseFloat(style('.wet-channel')?.strokeDashoffset) < 1,
    tilt: !!crown && Math.abs(new DOMMatrix(crown.transform).b) > 0.04 && Number(crown.opacity) > 0.12,
    felled:
      !!crown && Number(crown.opacity) < 0.06 && Number(style('[data-cut=yes] .wet-stump')?.opacity) > 0.12,
    flag: !!flag && new DOMMatrix(getComputedStyle(flag).transform).d > 0.12,
    sapling: [...(plate?.querySelectorAll('.wet-sapling') || [])].some(
      (n) => Number(getComputedStyle(n).opacity) > 0,
    ),
    sources: media.filter((m) => m.currentSrc || m.src || m.srcObject).length,
    sameSource: voice?.currentSrc ? media.filter((m) => m.currentSrc === voice.currentSrc).length : 0,
    otherPlaying: media.some((m) => m !== voice && !m.paused && !m.ended),
    sampledWallMs: checkSeek ? performance.timeOrigin + performance.now() : undefined,
    voice: voice && {
      time: voice.currentTime,
      duration: voice.duration,
      rate: voice.playbackRate,
      ready: voice.readyState,
      playing: !voice.paused && !voice.ended,
      ended: voice.ended,
    },
  }
}

async function checkOriginal(kind, pages, snapshot) {
  const loss = kind === 'loss'
  const duration = loss ? 36.3 : 20.2
  const label = loss ? '湿地受损' : '保留与补种'
  const item = (frame, key, words) =>
    frame.items.some(([action, text]) => action === key && text && (!words || words.test(text)))
  // Anchor the comparisons to the recording, allowing for caption delivery
  // and the easing from a scene action to its first visible brush stroke.
  const checks = loss
    ? [
        [
          '推平',
          21.8,
          (f) => item(f, 'grade-site') && f.grade && f.plate.water === 'intact' && f.plate.trees === 'intact',
        ],
        ['描河', 24.5, (f) => item(f, 'trace-water') && f.trace && f.grade && !f.silt],
        [
          '填埋',
          26.2,
          (f) => item(f, 'fill-water') && f.silt && f.plate.water === 'damaged' && f.plate.trees === 'intact',
        ],
        ['开始倾倒', 28.4, (f) => item(f, 'cut-trees') && f.tilt && f.silt],
        [
          '倒伏',
          29.6,
          (f) => f.felled && ['site', 'water', 'trees'].every((key) => f.plate[key] === 'damaged'),
        ],
      ]
    : [
        ['保留水道', 8.2, (f) => item(f, 'keep-water', /保留/) && f.plate.plan === 'keep'],
        ['保留林木', 11.4, (f) => item(f, 'keep-trees', /保留/) && f.plate.plan === 'keep'],
        [
          '补种计划旗',
          18.5,
          (f) =>
            item(f, 'plant-trees', /补种.*红树/) &&
            f.plate.plan === 'plant' &&
            f.flag &&
            f.plate.trees === 'damaged',
        ],
      ]
  const [presenter, audience] = pages
  const demo = presenter.locator('.voice-demo[data-voice-story="' + kind + '"]')
  assert.equal(await demo.locator('audio').count(), 1)
  assert.equal(await audience.locator('.voice-demo audio').count(), 0)
  const player = demo.locator('audio')
  assert.equal(await player.evaluate((a) => a.currentTime), 0)
  assert.equal(await player.evaluate((a) => new URL(a.src).pathname), '/art/local-' + kind + '.mp3')
  const samples = [],
    milestones = [],
    shots = []
  const reached = [0, 0]
  const published = [false, false]
  let photographed = 0,
    played = false,
    endedAt
  await demo.locator('.voice-run').click()
  const deadline = Date.now() + (duration + 15) * 1000
  try {
    for (;;) {
      assert.ok(Date.now() < deadline, label + ' 播放未到片尾')
      const frames = await Promise.all(pages.map((page) => page.evaluate(originalFrame)))
      const voice = frames[0].voice
      assert.ok(voice, '讲者旁白元素消失')
      const time = voice.time
      if (voice.ended) endedAt ??= performance.now()
      const afterEnd = endedAt === undefined ? 0 : (performance.now() - endedAt) / 1000
      samples.push({ time, afterEnd, presenter: frames[0], audience: frames[1] })
      assert.ok(afterEnd < 6, '片尾等待超时，正式补种计划未出现在两端')
      assert.equal(voice.rate, 1)
      assert.ok(!frames[0].otherPlaying && !frames[1].otherPlaying, '出现第二路播放')
      assert.equal(frames[1].sources, 0, '投影端出现媒体源')
      if (voice.playing && time > 0) {
        assert.equal(frames[0].sameSource, 1, '讲者端原声源重复或缺失')
        if (voice.ready >= 2) played = true
      }
      for (const [i, frame] of frames.entries()) {
        if (!loss)
          assert.ok(
            !frame.sapling && frame.plate?.trees !== 'repairing' && frame.plate?.trees !== 'restored',
            label + ' 提前画出新苗，音频秒数 ' + time,
          )
        if (
          !loss &&
          frame.scene?.signal === 'plan' &&
          /补种700亩红树/.test(frame.point || '') &&
          !published[i]
        ) {
          assert.ok(time + afterEnd >= 24.0, '正式补种要点早于 24.261 秒的图谱更新')
          milestones.push({
            name: '正式补种计划',
            side: ['讲者', '投影'][i],
            time,
            afterEnd,
            point: frame.point,
          })
          published[i] = true
        }
        const checkpoint = checks[reached[i]]
        if (!checkpoint) continue
        const [name, at, matches] = checkpoint
        assert.ok(time <= at + 1.5, label + ' ' + ['讲者', '投影'][i] + ' 错过「' + name + '」')
        if (frame.plate && matches(frame)) {
          assert.ok(time >= at - 1, name + ' 早于原声')
          milestones.push({
            name,
            side: ['讲者', '投影'][i],
            time,
            caption: frame.caption,
            items: frame.items,
          })
          reached[i]++
        }
      }
      if (photographed < Math.min(...reached)) {
        const name = checks[photographed++][0]
        // Keep sampling even while Chromium encodes the two screenshots.
        shots.push(
          snapshot(label + '·' + name).then(
            () => null,
            (error) => error,
          ),
        )
      }
      if (voice.ended && (loss || (afterEnd >= 4.5 && published.every(Boolean)))) {
        assert.ok(
          played && Math.abs(time - duration) < 0.4 && Math.abs(voice.duration - duration) < 0.4,
          label + ' 原声时长不符',
        )
        if (!loss) {
          for (const frame of frames) {
            assert.equal(frame.scene?.signal, 'plan', '片尾后缺少正式承诺状态')
            assert.equal(frame.legend, '补种计划')
            assert.match(frame.point || '', /补种700亩红树/, '当前正式节点缺少承诺要点')
            assert.equal(frame.plate?.trees, 'damaged')
            assert.equal(frame.plate.plan, 'plant')
          }
          await snapshot(label + '·正式补种计划')
        }
        break
      }
      await delay(65)
    }
    assert.deepEqual(reached, [checks.length, checks.length])
    assert.ok(
      await player.evaluate(
        (a) => a.played.length === 1 && a.played.start(0) < 0.2 && a.played.end(0) >= a.duration - 0.2,
      ),
      label + ' 未连续播放完整原声',
    )
    for (const side of ['presenter', 'audience']) {
      const captions = samples.map((s) => s[side].caption)
      for (const word of loss ? ['推平', '填', '砍'] : ['保留', '补种'])
        assert.ok(
          captions.some((line) => line.includes(word)),
          side + ' 字幕缺少「' + word + '」',
        )
    }
  } finally {
    writeFileSync(join(out, label + '·原声时序.json'), JSON.stringify({ milestones, samples }))
    const failed = (await Promise.all(shots)).find(Boolean)
    if (failed) throw failed
  }
  console.log('✓ 原声', label, '1× 播放至片尾，双窗动作、字幕、预览条目与播放源通过')
}

async function checkSeek(kind, pages) {
  const [page] = pages
  const demo = page.locator('.voice-demo[data-voice-story="' + kind + '"]')
  const button = (name) => demo.getByRole('button', { name, exact: true })
  const read = async () => {
    const frames = await Promise.all(pages.map((tab) => tab.evaluate(originalFrame, true)))
    assert.ok(frames[0].sidebar, '讲者实时转写面板未打开')
    assert.equal(frames[1].sources, 0, '投影端出现第二路音源')
    return frames
  }
  async function until(label, test, timeout = 6500) {
    const start = performance.now()
    let frames, previous
    const trace = []
    do {
      frames = await read()
      const signature = JSON.stringify(
        frames.map((f) => [f.scene?.node, f.plate?.plan, f.items.map(([a]) => a), !!f.caption, !!f.draft]),
      )
      if (signature !== previous) trace.push([frames[0].voice.time, JSON.parse(signature)])
      previous = signature
      if (test(frames, performance.now() - start)) return frames
      await delay(40)
    } while (performance.now() - start < timeout)
    writeFileSync(join(out, kind + '-seek.json'), JSON.stringify({ label, trace, frames }))
    assert.fail(label + '超时 ' + JSON.stringify(frames))
  }
  await page.getByRole('button', { name: '实时转写', exact: true }).click()
  await page.getByLabel('实时转写面板', { exact: true }).waitFor()
  if (kind === 'promise') {
    // This resumes the same quick chapter click made as the example opened.
    await button('继续回放').click()
    const prePlant = await until(
      '15秒保留计划与实时听写',
      ([host, screen]) =>
        host.voice.playing &&
        host.voice.time >= 15 &&
        host.voice.time < 17.5 &&
        !!host.draft &&
        [host, screen].every(
          (f) =>
            f.plate?.plan === 'keep' &&
            ['keep-water', 'keep-trees'].every((key) => f.items.some(([action]) => action === key)),
        ),
    )
    assert.ok(!prePlant.some((f) => f.planNode))
    await button('暂停').click()
    const stopped = await until('暂停', ([f]) => !f.voice.playing)
    const stoppedAt = stopped[0].voice.time
    // Cross the normal 4.2s caption timeout. The text and plan remain
    // readable until the speaker resumes this recorded excerpt.
    await until('暂停期间的双窗状态', (frames, elapsed) => {
      const [host] = frames
      assert.ok(!host.voice.playing && Math.abs(host.voice.time - stoppedAt) < 0.05)
      assert.equal(host.draft, stopped[0].draft, '暂停后侧栏继续听写')
      if (elapsed > 250) assert.match(host.draftState, /已暂停/)
      for (const [i, f] of frames.entries()) {
        assert.ok(!f.flag && !f.planNode && f.plate?.plan !== 'plant' && !f.sapling)
        assert.ok(f.caption && f.plate?.plan === 'keep', '暂停期间字幕或计划消失')
        assert.ok(
          f.items.every(([key]) => stopped[i].items.some(([prior]) => prior === key)),
          '暂停后出现新动作',
        )
        assert.ok(!f.items.some(([key]) => key === 'plant-trees') && !f.caption.includes('补种'))
      }
      return elapsed >= 5000
    })
    await button('继续回放').click()
    await until(
      '继续后补种预览',
      ([host, screen]) =>
        host.voice.playing &&
        host.voice.time > stoppedAt &&
        /补种/.test(host.draft) &&
        [host, screen].every(
          (f) =>
            f.plate?.plan === 'plant' &&
            !f.sapling &&
            !f.planNode &&
            f.items.some(([key]) => key === 'plant-trees') &&
            f.items.some(([key]) => key.startsWith('keep-')),
        ),
    )
    await until('承诺自然结束', (frames) => {
      assert.ok(
        frames.every((f) => !f.planNode && !f.sapling),
        '音频未结束已发布正式补种要点或新苗',
      )
      return frames[0].voice.ended
    })
    await until(
      '片尾正式承诺',
      (frames, elapsed) => {
        assert.ok(frames.every((f) => !f.sapling))
        if (frames.some((f) => f.planNode)) assert.ok(elapsed >= 3600, '正式补种要点早于片尾延迟')
        return frames.every(
          (f) =>
            f.planNode &&
            f.scene?.signal === 'plan' &&
            f.legend === '补种计划' &&
            /补种700亩红树/.test(f.point) &&
            f.plate?.trees === 'damaged',
        )
      },
      5700,
    )
    await button('全图').click()
    await demo.locator('[aria-current="step"]').filter({ hasText: '全图' }).waitFor()
    await until('全图中的正式卡', (frames, elapsed) => {
      assert.ok(
        frames.every((f) => f.planNode && !f.sapling),
        '全图丢失正式补种要点或出现新苗',
      )
      return elapsed >= 900
    })
    await button('重新回放').click()
    await until(
      '重播回到开头',
      (frames) =>
        frames[0].voice.playing &&
        frames[0].voice.time < 0.77 &&
        frames.every(
          (f) => f.plate && !f.planNode && !f.plate.plan && !f.items.length && !f.captionWithCarry.trim(),
        ) &&
        !/保留|补种|重建/.test(frames[0].draft),
      1500,
    )
    await until(
      '开头的新字幕',
      (frames) => {
        assert.ok(frames.every((f) => !f.planNode && !/补种|保留/.test(f.captionWithCarry)))
        return frames.every((f) => f.caption.includes('之后')) && frames[0].draft.includes('之后')
      },
      3200,
    )
    console.log('✓ 补种跳章、暂停与续播、延迟正式卡、全图和重播清理均通过')
    // A modal can straddle the last public revision of this excerpt.
    // It must not race a chapter change, nor discard the final card.
    await button('补种').click()
    await until('第二遍自然结束', ([host]) => host.voice.ended && !host.planNode, 7500)
    await page.getByRole('button', { name: '模型设置', exact: true }).click()
    const modal = page.getByRole('group', { name: '模型设置分类' })
    await modal.waitFor()
    await delay(4380)
    assert.ok(
      (await read()).every((f) => !f.planNode && !f.sapling),
      '弹窗期间更新了要点',
    )
    await page.keyboard.press('Escape')
    await modal.waitFor({ state: 'hidden' })
    await until('关闭弹窗后补上正式卡', (frames) =>
      frames.every(
        (f) => f.planNode && f.scene?.signal === 'plan' && f.plate?.trees === 'damaged' && !f.sapling,
      ),
    )
    console.log('✓ 原声结束后打开弹窗，关闭时两端补回正式承诺')
    return
  }

  await button('填河').click()
  await until('跳砍树前两窗已填河', (frames) => frames.every((f) => f.plate?.water === 'damaged'))
  // Keep a frame-level observation on each window while Playwright clicks.
  // Checking just the final frame would miss a single flash of the intact map.
  const [host, screen] = await Promise.all([
    ...pages.map((tab) =>
      tab.evaluate(
        () =>
          new Promise((resolve) => {
            const start = performance.now()
            const water = new Set()
            function sample() {
              const plate = document.querySelector('.story-scene .wet-plate')
              if (plate) water.add(plate.dataset.water)
              if (performance.now() - start < 1900) requestAnimationFrame(sample)
              else resolve([...water])
            }
            sample()
          }),
      ),
    ),
    button('砍树')
      .click()
      .then(async () => {
        const at = await demo.locator('audio').evaluate((audio) => audio.currentTime)
        assert.ok(at >= 27.75 && at < 28.6, '点击砍树后没有直接跳到 27.8 秒，当前为 ' + at)
      }),
    until(
      '27.8秒切到砍树',
      (frames) =>
        frames[0].voice.playing &&
        frames[0].voice.time >= 27.8 &&
        frames[0].voice.time < 29.3 &&
        frames.every((f) => f.items.some(([key]) => key === 'cut-trees')),
    ),
  ])
  assert.deepEqual(host, ['damaged'], '讲者跳砍树时闪回原貌')
  assert.deepEqual(screen, ['damaged'], '投影跳砍树时闪回原貌')
  await until(
    '砍树完成并显示最后一条未定稿',
    (frames) => frames.every((f) => f.felled) && !frames[0].voice.ended && frames[0].draft.includes('问题'),
    8000,
  )
  await until(
    '受损片尾清稿',
    (frames) =>
      frames[0].voice.ended && frames[0].draft === '' && frames.every((f) => f.plate?.trees === 'damaged'),
    10000,
  )
  await button('原貌').click()
  await until(
    '原貌开头清理',
    (frames) =>
      frames[0].voice.playing &&
      frames[0].voice.time < 1.6 &&
      frames.every(
        (f) =>
          f.plate?.water === 'intact' &&
          f.plate?.trees === 'intact' &&
          !f.items.length &&
          !/填埋|砍|法规|问题/.test(f.captionWithCarry),
      ) &&
      !/砍|法规|问题/.test(frames[0].draft),
    1800,
  )
  console.log('✓ 两端跳砍树未闪回原貌，片尾侧栏清稿，回到开头状态正确')
}

async function launch(kind) {
  const instance = await electron.launch({ executablePath, env, args, timeout: 18000 })
  try {
    const context = instance.context()
    context.setDefaultTimeout(9000)
    context.on('weberror', (error) => errors.push(error.error().name))
    context.on('request', (request) => {
      if (!/^(blob:|data:)/u.test(request.url()) && !request.url().startsWith(url))
        errors.push('external request')
    })
    const p = await instance.firstWindow({ timeout: 14000 })
    const click = (name) => p.getByRole('button', { name, exact: typeof name === 'string' }).click()
    await p.getByRole('button', { name: '示例画布', exact: true }).waitFor()
    const profile = await instance.evaluate(({ app }) => ({
      name: app.name,
      packaged: app.isPackaged,
      user: app.getPath('userData'),
      session: app.getPath('sessionData'),
      single: app.hasSingleInstanceLock(),
    }))
    assert.equal(profile.name, product.name)
    assert.equal(profile.packaged, true)
    assert.equal(profile.single, true)
    assert.equal(profile.user, profile.session)
    // macOS can shorten /private/var to /var when resolving appData.
    const userRoot = realpathSync(profile.user).normalize('NFC')
    assert.ok(userRoot.startsWith(realpathSync(home).normalize('NFC') + '/'), 'Not a disposable profile')
    assert.ok(userRoot.endsWith('/' + product.name), 'Wrong disposable profile name')
    assert.equal(new URL(p.url()).origin, new URL(url).origin)
    assert.equal(await p.evaluate(() => window.zhiyu?.desktop), true)
    assert.ok((await titleList(instance))[0].includes(product.name))
    if (blind) {
      const { recordBlind } = await import('./lecture-replay/listen-blind.mjs')
      if (compareDeep) {
        const { setupFlash } = await import('./lecture-replay/flash-trial.mjs')
        await setupFlash(instance, p, url)
      }
      try {
        return await recordBlind({
          trace: process.argv.includes('--trace-blind'),
          closing: process.argv.includes('--stop-blind'),
          adaptive: readFileSync(join(bundle, 'Contents/Resources/app/server/speech.js'), 'utf8')
            .includes('adaptive = false'),
          writer: compareDeep ? 'deepseek' : 'excerpt',
          page: p, click, out, file: realpathSync(process.argv[5]), open: () => openProjection(instance, click),
        })
      } finally {
        if (compareDeep) {
          const { saveFlashMeter } = await import('./lecture-replay/flash-trial.mjs')
          await saveFlashMeter(instance, out, profile.user)
        }
      }
    }
    if (listen) {
      const { checkLiveSpeech } = await import('./lecture-replay/listen-mac.mjs')
      await instance.evaluate(() => {
        const timing = process.getBuiltinModule?.('node:diagnostics_channel')?.channel('zhiyu.speech.decode')
        if (!timing) return
        const times = []
        const log = (job) => { if (times.length < 12000) times.push(job) }
        timing.subscribe(log)
        globalThis.stopTiming = () => {
          timing.unsubscribe(log)
          delete globalThis.stopTiming
          return times
        }
      })
      try {
        return await checkLiveSpeech({
          page: p,
          click,
          kind,
          out,
          originalFrame,
          open: () => openProjection(instance, click),
        })
      } finally {
        const stats = await instance.evaluate(() => globalThis.stopTiming?.())
        if (stats?.length) writeFileSync(join(out, kind + '-decode.json'), JSON.stringify(stats))
      }
    }
    if (kind === 'wetland') {
      const duplicate = await promisify(execFile)(executablePath, args, { env, timeout: 12000 }).then(
        () => true,
        () => false,
      )
      assert.ok(duplicate, 'second trial instance should return normally')
      assert.equal((await titleList(instance)).length, 1)
      assert.equal(await instance.evaluate(({ app }) => app.hasSingleInstanceLock()), true)
      console.log('✓ 试用版使用临时独立目录、独立端口和单实例锁，重复启动没有新开窗口')
      await saveExample(p, click)
    } else if (kind === 'book') await restoreExample(instance, p, click)
    await click('示例画布')
    const examples = {
      wetland: /湿地的变化/,
      book: /春日书展/,
      loss: /原声 · 湿地受损/,
      promise: /原声 · 保留与补种/,
    }
    await click(examples[kind])
    await p.locator('.voice-run').waitFor()
    if (seekCheck && kind === 'promise') {
      const demo = p.locator('.voice-demo[data-voice-story="promise"]')
      await demo.getByRole('button', { name: '补种', exact: true }).click()
      await p.waitForFunction(
        () => {
          const a = document.querySelector('.voice-demo audio')
          return a && !a.paused && a.currentTime > 15.015 && a.currentTime < 16
        },
        null,
        { timeout: 1800 },
      )
      await demo.getByRole('button', { name: '暂停', exact: true }).click()
    }
    const screen = await openProjection(instance, click)
    await screen.locator('.field-root').waitFor()
    const pages = [p, screen]
    const titles = await titleList(instance)
    assert.equal(titles.length, 2)
    assert.ok(titles.includes(product.name + ' · 投影'))
    assert.ok(titles.every((s) => s.includes(product.name)))
    assert.equal(await screen.evaluate(() => window.zhiyu?.desktop), undefined)
    const snapshot = (name) =>
      Promise.all(
        pages.map((tab, i) =>
          tab.screenshot({
            path: join(out, name + (i ? '·大屏' : '·讲者') + '.jpg'),
            quality: 90,
          }),
        ),
      )
    if (seekCheck) {
      await checkSeek(kind, pages)
      return
    }
    if (original) {
      const recording = process.argv.includes('--record')
        ? await (await import('./lecture-replay/cast-mac.mjs')).castMac(bundle, out, kind, pages)
        : null
      await checkOriginal(kind, pages, recording?.snapshot || snapshot)
      await recording?.stop()
      return
    }
    if (kind === 'book') {
      await click('两馆对比')
      for (const tab of pages)
        await tab.locator('.field-node [data-motif="hall"] .field-contour').first().waitFor()
      await snapshot('书展')
      await click('暂停')
      console.log('✓ 春日书展两馆对比，双窗口均可见场馆')
      return
    }
    await click('播放试讲')
    await p.waitForFunction(() => document.querySelector('.voice-demo audio')?.currentTime > 0.3)
    assert.equal(await screen.locator('.voice-demo audio').count(), 0)
    await screen.locator('.voice-caption .voice-line').first().waitFor()
    const chapters = [
      ['填河', 'intact', 'intact'],
      ['砍树', 'damaged', 'intact'],
      ['幸存', 'damaged', 'damaged'],
      ['承诺', 'damaged', 'damaged', 'survivor'],
      ['栽苗', 'damaged', 'damaged', 'plan'],
      ['数年后', 'damaged', 'repairing'],
      ['回访', 'restored', 'restored'],
      ['砍树', 'damaged', 'intact'],
    ]
    for (const [chapter, water, trees, signal] of chapters) {
      await p.locator('.voice-demo').getByRole('button', { name: chapter, exact: true }).click()
      await Promise.all(
        pages.map(async (tab) => {
          const selector =
            '.wet-plate[data-water="' +
            water +
            '"][data-trees="' +
            trees +
            '"]' +
            (signal ? '[data-signal="' + signal + '"]' : '')
          await tab.locator(selector).waitFor()
          if (signal === 'plan') {
            await tab.waitForFunction(() => {
              const opacity = (s) => Number(getComputedStyle(document.querySelector(s)).opacity)
              return opacity('.wet-plan-mark') > 0.8 && opacity('.wet-sapling') === 0
            })
          }
        }),
      )
      if (['栽苗', '数年后', '回访'].includes(chapter)) {
        await p.waitForTimeout(1350)
        await snapshot({ 栽苗: '补种承诺', 数年后: '实际栽苗', 回访: '恢复后' }[chapter])
      }
      console.log('✓ 两窗同态', chapter, water, trees, signal || '')
    }
    await p.locator('.voice-demo').getByRole('button', { name: '全图', exact: true }).click()
    await p.getByRole('button', { name: '重新试讲', exact: true }).waitFor()
    await click('重新试讲')
    await p.waitForFunction(() => {
      const a = document.querySelector('.voice-demo audio')
      return a.currentTime > 0 && a.currentTime < 2 && !a.paused
    })
    await click('暂停')
    console.log('✓ 主窗口单路播放，独立投影字幕、全图、回跳、重播正常')
  } finally {
    // Only these injected-audio trials intentionally leave a synthetic
    // unsaved document. A normal quit opens the Mac's blocking save sheet.
    if (listen)
      await instance.evaluate(
        ({ app, BrowserWindow }, { name, home }) => {
          if (
            app.name !== name ||
            !app
              .getPath('userData')
              .replace(/^\/private/, '')
              .startsWith(home + '/')
          )
            throw new Error('不是本次创建的测试实例')
          for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.destroy()
        },
        { name: product.name, home: home.replace(/^\/private/, '') },
      )
    await instance.close()
  }
}
try {
  if (listen) {
    const { localSpeech } = await import('./lecture-replay/listen-mac.mjs')
    localSpeech(home, env)
  }
  const cases = blind ? ['blind'] : listenFull ? ['lecture'] : listenShore ? ['shore'] : listenOpening ? ['opening'] : listenDistrict ? ['district'] :
    original ? ['loss', 'promise'] : ['wetland', 'book']
  for (const kind of cases) await launch(kind)
  assert.deepEqual(errors, [])
  assert.equal(runningPid(installed), prior)
  console.log('✓ macOS 真机验收完成，正式版启动前后进程状态一致，原先运行', !!prior)
} finally {
  rmSync(home, { recursive: true, force: true })
}
