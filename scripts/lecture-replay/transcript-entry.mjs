import assert from 'node:assert/strict'

// Measure the actual first layout. Clicking an already active dock would
// change the viewport before recording and turn an entry test into a toggle.
export async function transcriptEntry(page) {
  const layout = await page.evaluate(() => {
    const dock = document.querySelector('.transcript-dock')
    const pane = document.querySelector('.transcript-window').getBoundingClientRect()
    const stage = document.querySelector('.infinite-space').getBoundingClientRect()
    return {
      viewport: [innerWidth, innerHeight],
      supported: matchMedia('(min-width: 960px) and (min-height: 540px)').matches,
      control: !!dock?.getClientRects().length,
      mode: dock?.getAttribute('aria-pressed'),
      width: stage.width, right: stage.right, left: pane.left, panel: pane.width,
      panelHeight: pane.height, panelRight: pane.right, panelBottom: pane.bottom,
    }
  })
  const evidence = 'unexpected first layout ' + JSON.stringify(layout)
  assert.ok(layout.width > 0 && layout.panel > 0 && layout.panelHeight > 0, evidence)
  if (layout.supported) {
    assert.ok(layout.control && layout.mode === 'true' && layout.width > 500 &&
      layout.panel >= 300 && layout.right <= layout.left + 1, evidence)
    console.log('beside on entry', JSON.stringify(layout))
    return { ...layout, kind: 'beside' }
  }
  // The compact sheet can retain a pressed preference even while CSS hides
  // the dock. Record it explicitly without counting it as a beside result.
  assert.ok(!layout.control && layout.left >= -1 && layout.panelRight <= layout.viewport[0] + 1 &&
    layout.panelBottom <= layout.viewport[1] + 1, evidence)
  console.log('compact on entry', JSON.stringify(layout))
  return { ...layout, kind: 'compact' }
}
