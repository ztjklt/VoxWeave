import React, { useSyncExternalStore } from 'react'
import { Captions, CaptionsOff } from 'lucide-react'

// Keeping the subscription in this button lets the rest of the map stand
// still when multiple hypotheses of one utterance are withheld.
export function PresenterCaptionSwitch({ notice, enabled, suspended, previewOnly, onClick }) {
  const hidden = useSyncExternalStore(notice.subscribe, notice.getSnapshot, () => false)
  const covered = hidden && enabled && !suspended
  const Icon = covered ? CaptionsOff : Captions
  const name = previewOnly ? '讲者字幕' : '字幕上屏'
  const hint = covered
    ? '本句字幕已隐藏。下一句会重新检查，点击可关闭字幕。'
    : previewOnly
      ? '仅在讲者画布显示临时原话'
      : '本场向在场观众展示实时原话，包含可能改动的临时识别。请先征得同意。'
  return (
    <button
      type="button"
      aria-pressed={enabled}
      className="voice-switch"
      data-covered={covered || undefined}
      aria-label={name}
      aria-description={covered ? hint : undefined}
      title={hint}
      onClick={onClick}
    >
      <Icon size={17} aria-hidden="true" />
      <span>{covered ? '本句已隐藏' : name + (enabled ? (suspended ? ' · 暂停' : ' · 开') : ' · 关')}</span>
    </button>
  )
}
