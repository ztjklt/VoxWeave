import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const fixture = process.argv.includes('--fixture')
const scenes = process.argv.includes('--scenes')
const root = scenes ? 'output/场景迭代' : 'output/原声随讲复测'
const dir = fixture ? root + '/播放器' : scenes ? 'previews/随讲场景' : 'previews/原声随讲'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const p = await browser.newPage({ viewport: { width: 1360, height: 840 } })
  p.setDefaultTimeout(6000)
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('request', (r) => {
    if (!r.url().startsWith('file:')) errors.push(r.url())
  })
  const address = pathToFileURL(resolve(dir, '从这里看.html')).href
  if (scenes && !fixture) {
    await p.goto(address)
    await p.waitForFunction(() => {
      const v = document.querySelector('video')
      return v.readyState >= 1 && v.paused && Math.abs(v.duration - 44.6) < 0.05 &&
        document.querySelector('[data-edition="listen"]').getAttribute('aria-pressed') === 'true'
    })
    await p.screenshot({ path: root + '/player-default.jpg', quality: 90 })
    assert.ok(await p.getByRole('button', { name: /连看受损到承诺/ }).isVisible())
    assert.equal(await p.locator('#bridgeDownload').getAttribute('download'), '')
    await p.locator('#traces summary').press('Space')
    assert.ok(await p.locator('#events').isVisible())
    assert.equal(await p.locator('#events tr').count(), 4)
    assert.ok(await p.locator('video').evaluate(v => v.paused))
    const fall = p.locator('#events tr').filter({ hasText: '树倒下' }).locator('td:last-child button')
    const at = Number(await fall.getAttribute('data-at'))
    assert.ok(at > 26 && at < 37)
    await p.locator('#play').click()
    await p.waitForFunction(() => !document.querySelector('video').paused)
    await fall.click()
    await p.waitForFunction(t => {
      const v = document.querySelector('video')
      return v.paused && !v.seeking && Math.abs(v.currentTime - t) < .02 &&
        document.querySelector('#events tr:last-child td:last-child [aria-current]')
    }, at)
    await p.locator('#traces summary').click()
  }
  await p.goto(address + (scenes ? '#loss' : ''))
  const v = p.locator('video')
  await p.waitForFunction((scenes) =>
    document.querySelector('video').readyState >= 1 &&
    (!scenes || Math.abs(document.querySelector('video').duration - 36.3) < 0.2), scenes)
  const duration = await v.evaluate((e) => e.duration)
  const compare = scenes && (await p.locator('#comparison').count()) > 0
  if (scenes && !fixture) assert.ok(compare, '交付播放器提供原声对比状态')
  if (scenes && !fixture) assert.ok(await p.locator('#traces').isHidden())
  assert.ok(Math.abs(duration - (scenes ? 36.3 : fixture ? 27 : 920)) < 0.3)
  await p.screenshot({ path: root + '/player.jpg', quality: 90 })
  await p.locator('#play').click()
  await p.waitForFunction(() => document.querySelector('video').currentTime > 0.15)
  await p.locator('#play').click()
  assert.ok(await v.evaluate((e) => e.paused))
  if (scenes && !fixture) {
    await p.locator('#seek').focus()
    // A second keydown without a keyup is a held key with repeat=true.
    for (const paused of [false, true]) {
      await p.keyboard.down('Space')
      await p.waitForFunction(paused => document.querySelector('video').paused === paused, paused)
      await p.keyboard.down('Space')
      await p.keyboard.up('Space')
      assert.equal(await v.evaluate(e => e.paused), paused, '按住空格只切换一次')
      if (!paused) {
        await p.waitForFunction(() => /^\d+分\d+秒$/.test(document.querySelector('#seek').getAttribute('aria-valuetext')))
      }
    }
    await p.locator('#sound').press('Space')
    assert.ok(await v.evaluate(e => e.paused), '空格在静音按钮上保留原生按键行为')
  } else {
    await p.locator('#sound').click()
  }
  assert.ok(await v.evaluate((e) => e.muted))
  await p.locator('#rate').click()
  assert.equal(await v.evaluate((e) => e.playbackRate), 1.25)
  if (scenes) {
    for (const [key, seconds, times] of [
      ['promise', 20.2, [0, 7, 15, 18]],
      ['lecture', 919.824, [374, 484, 506, 709, 728, 842]],
      ['loss', 36.3, [5, 19, 23, 25, 27.8, 32]],
    ]) {
      await p.locator('[data-film="' + key + '"]').click()
      await p.waitForFunction((s) => {
        const video = document.querySelector('video')
        return video.readyState >= 2 && Math.abs(video.duration - s) < 0.05
      }, seconds)
      assert.ok(
        await v.evaluate(
          (e) =>
            e.muted && e.playbackRate === 1.25 && e.currentSrc === document.getElementById('movieFile').href,
        ),
      )
      assert.equal(await p.locator('[data-film][aria-pressed=true]').getAttribute('data-film'), key)
      if (compare) assert.equal(await p.locator('[data-edition][aria-pressed=true]').getAttribute('data-edition'), 'sidebar')
      assert.equal(await p.locator('#notice').isVisible(), false)
      if (await v.evaluate(e => e.paused)) await p.locator('#play').click()
      for (const t of times) {
        const stamp =
          String(Math.floor(t / 60)).padStart(2, '0') + ':' + String(Math.floor(t % 60)).padStart(2, '0')
        const chapter = p.locator('#chapters button').filter({ hasText: stamp })
        await chapter.click()
        await p.waitForFunction((t) => {
          const v = document.querySelector('video')
          return !v.paused && !v.seeking && v.currentTime >= t && v.currentTime < t + 1.5
        }, t)
        await p.waitForFunction(
          (stamp) => document.querySelector('#chapters [aria-current] time')?.textContent.startsWith(stamp),
          stamp,
        )
      }
      if (key !== 'lecture') {
        await v.evaluate((e) => {
          e.pause()
          e.currentTime = e.duration - 0.16
        })
        await p.waitForFunction(() => document.getElementById('original').textContent.includes('留屏'))
      }
    }
    await v.evaluate((e) => {
      e.pause()
      e.currentTime = 31.2
    })
    await p.waitForFunction(() => !document.querySelector('video').seeking)
    assert.equal(await p.locator('#original').textContent(), compare ? '原声 06:45.20' : '原声 06:45')
    for (const [action, frame, seconds] of [
      [() => p.locator('#nextFrame').click(), 937, '31.25'],
      [() => p.keyboard.press('Comma'), 936, '31.21'],
      [() => p.locator('#previousFrame').click(), 935, '31.18'],
      [() => p.keyboard.press('Period'), 936, '31.21'],
    ]) {
      if (!fixture) await p.locator('#seek').focus()
      await action()
      await p.waitForFunction((n) => {
        const v = document.querySelector('video')
        return v.paused && !v.seeking && Math.floor(v.currentTime * 30) === n
      }, frame)
      if (!fixture) {
        await p.waitForFunction(seconds =>
          document.querySelector('#seek').getAttribute('aria-valuetext') === '0分' + seconds + '秒' &&
          document.querySelector('#time output').textContent === '00:' + seconds, seconds)
      }
    }
    if (!fixture || existsSync(resolve(dir, 'Mac·湿地受损.mp4'))) {
      const version = (name) => p.locator('[data-edition="' + name + '"], #version')
      await version('mac').click()
      await p.waitForFunction(() => {
        const video = document.querySelector('video')
        return (
          location.hash === '#macLoss' &&
          video.readyState >= 2 &&
          !video.seeking &&
          video.paused &&
          Math.abs(video.currentTime - 31.2) < 0.05
        )
      })
      await p.locator('[data-film="promise"]').click()
      await p.waitForFunction((compare) => {
        const video = document.querySelector('video')
        return (
          location.hash === '#macPromise' &&
          video.readyState >= 2 &&
          Math.abs(video.duration - 26.2) < 0.05 &&
          video.paused === compare
        )
      }, compare)
      await p.locator('#chapters button').filter({ hasText: '正式承诺' }).click()
      await p.waitForFunction((compare) => {
        const video = document.querySelector('video')
        return !video.seeking && (compare
          ? video.paused && Math.abs(video.currentTime - 24) < 0.02
          : video.currentTime >= 24.45)
      }, compare)
      await v.evaluate((e) => e.pause())
      const planAt = await v.evaluate((e) => e.currentTime)
      await version('sidebar').click()
      await p.waitForFunction(() => {
        const video = document.querySelector('video')
        return (
          location.hash === '#promise' &&
          video.readyState >= 2 &&
          video.paused &&
          video.currentTime >= 20 &&
          video.currentTime < 20.2
        )
      })
      const switchPaused = async (hash, at) => {
        await version(hash.startsWith('#listen') ? 'listen' : hash.startsWith('#mac') ? 'mac' : 'sidebar').click()
        await p.waitForFunction(
          ({ hash, at }) => {
            const video = document.querySelector('video')
            return (
              location.hash === hash &&
              video.readyState >= 2 &&
              video.paused &&
              !video.seeking &&
              Math.abs(video.currentTime - at) < 0.02
            )
          },
          { hash, at },
        )
      }
      await switchPaused('#macPromise', planAt)
      if (compare && !fixture) {
        // The Mac example has no full-length edition. Return to that example
        // even though the full recording used the sidebar edition.
        assert.match(await p.locator('[data-film="lecture"]').innerText(), /转写侧栏版/)
        await p.locator('[data-film="lecture"]').click()
        await p.waitForFunction(() => {
          const video = document.querySelector('video')
          return location.hash === '#lecture' && video.readyState >= 2 && video.paused &&
            !video.seeking && Math.abs(video.currentTime - (484 + 18.48)) < 0.02
        })
        await p.locator('[data-film="promise"]').click()
        await p.waitForFunction(t => {
          const video = document.querySelector('video')
          return location.hash === '#macPromise' && video.readyState >= 2 && video.paused &&
            !video.seeking && Math.abs(video.currentTime - t) < 0.02
        }, planAt)
      }
      await switchPaused('#promise', 20.2 - 1 / 30)
      await p.locator('#seek').press('ArrowLeft')
      await p.waitForFunction(() => Math.abs(document.querySelector('video').currentTime - 15.167) < 0.02)
      await switchPaused('#macPromise', 15.167)
      await p.locator('#seek').press('ArrowRight')
      await p.waitForFunction(() => Math.abs(document.querySelector('video').currentTime - 20.167) < 0.02)
      assert.equal(await p.locator('#notice').isVisible(), false)
      console.log('两段 macOS 双窗、片尾往返原位、正式承诺与进度条回听通过')
      if (!fixture) {
        // The reference edit is already holding a silent frame. A direct cut
        // can show the end of its spoken sentence, not the same post-roll.
        await switchPaused('#listenPromise', 18.48)
        assert.ok(await p.locator('#comparison').isVisible())
        assert.match(await p.locator('#method').textContent(), /离线识别/)
        assert.ok(Math.abs((await v.evaluate(e => e.duration)) - 25.6) < 0.05)
        const filmButton = key => p.locator('[data-film="' + key + '"]')
        const assertPausedAt = (key, at) => p.waitForFunction(({ key, at }) => {
          const video = document.querySelector('video')
          return location.hash === '#' + key && video.readyState >= 2 && video.paused && !video.seeking &&
            Math.abs(video.currentTime - at) < 0.02 && video.muted && video.playbackRate === 1.25 &&
            video.currentSrc === document.getElementById('movieFile').href
        }, { key, at })
        const chapter = label => p.locator('#chapters button').filter({ hasText: label })
        const clockOf = async button => {
          const time = await button.locator('time').textContent()
          const [, min, sec] = time.match(/(\d+):(\d+(?:\.\d+)?)/)
          return Number(min) * 60 + Number(sec)
        }
        await filmButton('loss').click()
        await assertPausedAt('listenLoss', 0)
        assert.ok(Math.abs((await v.evaluate(e => e.duration)) - 44.6) < 0.05)
        const cue = chapter('受损定稿交接')
        const offset = await clockOf(cue)
        await cue.click()
        await assertPausedAt('listenLoss', offset)
        for (const mode of ['host', 'screen', 'both']) {
          await p.locator('[data-view="' + mode + '"]').click()
          await assertPausedAt('listenLoss', offset)
        }
        // A fast writer may now hand over before the historical cut ends.
        // Exercise its shorter tail independently of that changing event.
        await v.evaluate(video => { video.currentTime = 40 })
        await assertPausedAt('listenLoss', 40)
        await switchPaused('#loss', 36.3 - 1 / 30)
        assert.match(await p.locator('#comparison').innerText(), /没有原声/)
        await switchPaused('#listenLoss', 40)
        assert.equal(await p.locator('#comparison').isVisible(), false)
        await chapter('受损定稿交接').click()
        await assertPausedAt('listenLoss', offset)
        await filmButton('lecture').click()
        await assertPausedAt('listenLecture', 374 + offset)
        assert.ok(Math.abs((await v.evaluate(e => e.duration)) - 919.824) < 0.05)
        assert.equal(await version('mac').isVisible(), false)
        await filmButton('promise').click()
        await assertPausedAt('listenPromise', 0)
        assert.ok(await p.locator('#comparison').isVisible())
        await filmButton('lecture').click()
        await assertPausedAt('listenLecture', 374 + offset)
        await filmButton('promise').click()
        const planting = chapter('计划补种')
        assert.equal(await p.locator('#events tr').count(), 3)
        const plantAt = await clockOf(planting)
        await planting.click()
        await assertPausedAt('listenPromise', plantAt)
        assert.equal(await p.locator('#comparison').isVisible(), false)
        await filmButton('lecture').click()
        await assertPausedAt('listenLecture', 484 + plantAt)
        await filmButton('promise').click()
        await assertPausedAt('listenPromise', plantAt)
        const handoff = chapter('补种定稿交接')
        const inClip = !(await handoff.locator('time').innerText()).includes('整讲')
        const handoffAt = (inClip ? 484 : 0) + await clockOf(handoff)
        await handoff.click()
        if (inClip) {
          await assertPausedAt('listenPromise', handoffAt - 484)
          await filmButton('lecture').click()
        }
        await assertPausedAt('listenLecture', handoffAt)
        await switchPaused('#lecture', handoffAt)
        await switchPaused('#listenLecture', handoffAt)
        // Choosing the wrong excerpt is reversible until the viewer plays or seeks.
        for (const [at, wrong, correct, key, local] of [
          [496.44, 'loss', 'promise', 'listenPromise', 12.44],
          [398.44, 'promise', 'loss', 'listenLoss', 24.44],
        ]) {
          const bookmark = 'listenLecture@' + at
          await p.goto(address + '#' + bookmark)
          await assertPausedAt(bookmark, at)
          await filmButton('lecture').click()
          await assertPausedAt(bookmark, at)
          await filmButton(wrong).click()
          await assertPausedAt(wrong === 'loss' ? 'listenLoss' : 'listenPromise', 0)
          await filmButton(wrong).click()
          assert.ok(await p.locator('#comparison').isVisible(), '重复点选片名保留原声位置提示')
          await filmButton(correct).click()
          await assertPausedAt(key, local)
          assert.equal(await p.locator('#comparison').isVisible(), false)
          await filmButton(correct).click()
          await assertPausedAt(key, local)
          await filmButton('lecture').click()
          await assertPausedAt('listenLecture', at)
        }
        await p.goto(address + '#listenLecture@443.74')
        await assertPausedAt('listenLecture@443.74', 443.74)
        await p.locator('[data-view="screen"]').click()
        await filmButton('bridge').click()
        await assertPausedAt('listenBridge', 443.74 - 374)
        assert.equal(await p.locator('#events tr').count(), 7)
        assert.ok(Math.abs((await v.evaluate(e => e.duration)) - 135.6) < 0.04)
        assert.ok(await v.evaluate(e => e.currentSrc === document.getElementById('bridgeDownload').href))
        assert.equal(await p.locator('#player').getAttribute('data-mode'), 'screen')
        await filmButton('bridge').click()
        await assertPausedAt('listenBridge', 443.74 - 374)
        await switchPaused('#lecture', 443.74)
        await filmButton('bridge').click()
        await assertPausedAt('listenBridge', 443.74 - 374)
        await p.goto(address + '#listenPromise@12.44')
        await assertPausedAt('listenPromise@12.44', 12.44)
        await filmButton('bridge').click()
        await assertPausedAt('listenBridge', 484 + 12.44 - 374)
        await filmButton('promise').click()
        await assertPausedAt('listenPromise', 12.44)
        await p.locator('#play').click()
        await filmButton('promise').click()
        await filmButton('bridge').click()
        await p.waitForFunction(() => {
          const v = document.querySelector('video')
          return location.hash === '#listenBridge' && !v.paused && v.readyState >= 2 &&
            v.currentTime >= 122.44 && v.currentTime < 125
        })
        await p.goto(address + '#listenPromise@12.44')
        await assertPausedAt('listenPromise@12.44', 12.44)
        assert.equal(await p.locator('#notice').isVisible(), false)
        await p.locator('#traces summary').click()
        for (const [width, height] of [[320, 650], [1360, 840]]) {
          await p.setViewportSize({ width, height })
          assert.ok(await p.locator('#traces').evaluate(n => n.scrollWidth <= n.clientWidth + 1 &&
            [...n.querySelectorAll('th,button')].every(b => b.scrollWidth <= b.clientWidth + 1)))
          await p.locator('#traces').screenshot({ path: root + '/时序对照-' + width + '.jpg', quality: 90 })
        }
        await p.locator('#traces summary').click()
        console.log('原位截取、跨段入口、逐帧取景、跨版本留屏提示及返回整讲原位通过')
      }
    }
  } else if (!fixture) {
    for (const t of [140, 506, 557, 601, 617]) {
      await p
        .getByRole('button', {
          name: new RegExp(
            Math.floor(t / 60)
              .toString()
              .padStart(2, '0') +
              ':' +
              String(t % 60).padStart(2, '0'),
          ),
        })
        .click()
      await p.waitForFunction((n) => {
        const v = document.querySelector('video')
        return !v.paused && !v.seeking && v.currentTime >= n && v.currentTime < n + 3
      }, t)
    }
    await v.evaluate((e) => {
      e.pause()
      e.currentTime = 623
    })
    await p.waitForFunction(() => !document.querySelector('video').seeking)
  }
  for (const [width, height] of [
    [1360, 840],
    [320, 650],
    [390, 740],
  ]) {
    await p.setViewportSize({ width, height })
    if (scenes) assert.ok(await p.locator('#back').isVisible())
    if (compare && width <= 390) {
      for (const id of ['previousFrame', 'nextFrame']) assert.ok(await p.locator('#' + id).isVisible())
      assert.ok(await p.locator('.tools').evaluate(bar => {
        const buttons = Array.from(bar.querySelectorAll('button'), b => b.getBoundingClientRect())
        const seek = bar.querySelector('input').getBoundingClientRect()
        return buttons.every((b, i) => b.top >= seek.bottom && b.left >= 0 && b.right <= innerWidth &&
          (i === 0 || b.left >= buttons[i - 1].right - 1))
      }), '触屏逐帧和进度条可以独立点击')
    }
    for (const mode of ['both', 'host', 'screen']) {
      await p.locator('[data-view="' + mode + '"]').click()
      assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      const box = await p.locator('#screen').boundingBox()
      const area = await v.boundingBox()
      const dx = mode === 'screen' ? area.x + (area.width * 1384) / 2824 - box.x : box.x - area.x
      assert.ok(Math.abs(dx) < 1 && Math.abs(area.height - box.height) < 1)
      if (mode === 'screen') await p.screenshot({ path: root + '/player-' + width + '.jpg', quality: 90 })
    }
  }
  if (scenes && !fixture) await p.locator('#movieFile').press('f')
  else await p.locator('#full').click()
  await p.waitForFunction(() => !!document.fullscreenElement || !!document.querySelector('.expanded'))
  if (scenes && !fixture) {
    const fullscreen = p.locator('#viewer:is(:fullscreen, .expanded)')
    assert.equal(await fullscreen.locator('#original').innerText(), '原声 08:16.44')
    await fullscreen.locator('[data-view="host"]').click()
    await fullscreen.locator('[data-edition="mac"]').click()
    await p.waitForFunction(() => {
      const v = document.querySelector('video')
      return location.hash === '#macPromise' && v.readyState >= 2 && !v.seeking && v.paused &&
        Math.abs(v.currentTime - 12.44) < 0.02
    })
    assert.equal(await fullscreen.locator('#player').getAttribute('data-mode'), 'host')
    assert.equal(await fullscreen.locator('#original').innerText(), '原声 08:16.44')
  }
  if (scenes && !fixture && await p.evaluate(() => !!document.fullscreenElement)) {
    await p.evaluate(() => document.exitFullscreen())
  } else {
    await p.locator('#full').click()
  }
  await p.waitForFunction(() => !document.fullscreenElement && !document.querySelector('.expanded'))
  if (scenes && !fixture) {
    await p.waitForFunction(() => document.activeElement.id === 'movieFile')
    // Force the CSS fallback even on a browser that supports native fullscreen.
    await p.evaluate(() => {
      Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: false })
    })
    try {
      const chapter = p.locator('#chapters button').first()
      await chapter.press('f')
      await p.waitForFunction(() => document.querySelector('#viewer.expanded') &&
        document.querySelector('#chapters').inert && document.querySelector('#traces').inert &&
        document.querySelector('footer').inert &&
        document.activeElement.id === 'full' && document.activeElement.getAttribute('aria-pressed') === 'true')
      await p.keyboard.press('Tab')
      assert.equal(await p.evaluate(() => document.activeElement.dataset.view), 'both')
      await p.keyboard.press('Shift+Tab')
      assert.equal(await p.evaluate(() => document.activeElement.id), 'full')
      await p.keyboard.press('Escape')
      await p.waitForFunction(() => !document.querySelector('#viewer.expanded') &&
        !document.querySelector('#chapters').inert && !document.querySelector('footer').inert &&
        document.querySelector('#full').getAttribute('aria-pressed') === 'false' &&
        document.activeElement === document.querySelector('#chapters button'))
      await chapter.press('f')
      await p.locator('[data-edition="sidebar"]').click()
      await p.keyboard.press('f')
      await p.waitForFunction(() => !document.querySelector('.expanded') && document.activeElement.id === 'full')
    } finally {
      await p.evaluate(() => { delete document.fullscreenEnabled })
    }
  }
  assert.deepEqual(errors, [])
  console.log(
    '本地播放、音量、倍速、全屏、画面裁切、手机与桌面通过',
    duration,
    scenes
      ? '两段与全片的 16 个定位点、留屏、原声时刻和切换时倍速保持通过'
      : fixture
        ? '试片'
        : '全部章节抽查完成',
  )
} finally {
  await browser.close()
}
