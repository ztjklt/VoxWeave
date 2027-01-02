import { editingText } from './fieldCamera.js'

// Called by the presenter after overlays, the transcript and the atlas have
// had first refusal. A back step is never a request to resume live tracking.
export function backInField(event, camera, { hint, leaveStage = false } = {}) {
  if (!camera || event.key !== 'Escape') return false
  const before = camera.current
  const section = before?.world?.engineVersion === 2 && before.world.sessionSection != null
  // Leave the native key alone, but do not fall through to the stage command.
  if (section && (event.defaultPrevented || event.repeat || event.isComposing || event.keyCode === 229 ||
      event.shiftKey || event.altKey || event.metaKey || event.ctrlKey || editingText(event))) return true

  const used = camera.back()
  if (!section || !hint || !before.mode?.fit || before.selecting || (!used && leaveStage)) return used
  const after = camera.current
  // The controller can replace a withdrawn history entry with a safe fit.
  // A fresh controller can instead have an empty history. Neither proves
  // that the old point is public, or that the user wants the latest section.
  if (after?.world === before.world && after.mode?.fit && !after.selecting &&
      after.mode.overview === before.mode.overview) {
    hint(after.canBack ? '仍在本段全图。按 Esc 再退一层，按 G 跟随现场。' : '仍在本段全图。按 G 跟随现场。')
  }
  return used
}
