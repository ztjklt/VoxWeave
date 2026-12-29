// A device preference, separate from the author's presentation. The local
// audience window follows it without adding anything to a published graph.
const key = 'zhiyu.field.economy'
const listeners = new Set()
let manual
let ephemeral = false

function read() {
  try {
    return globalThis.window?.localStorage?.getItem(key) === '1'
  } catch {
    return false
  }
}

export function automaticEconomy() {
  const device = globalThis.navigator
  return !!device?.connection?.saveData || (device?.hardwareConcurrency || 4) <= 2
}

export function economyMode() {
  manual ??= read()
  return manual || automaticEconomy()
}

function notify() {
  for (const cb of listeners) cb()
}

function storage(event) {
  if (event.key === key || event.key === null) {
    manual = read()
    notify()
  }
}

export function setEconomy(value) {
  manual = value === true
  try {
    const store = globalThis.window?.localStorage
    if (manual) store?.setItem(key, '1')
    else store?.removeItem(key)
    ephemeral = !store
  } catch {
    // Storage may be disabled. The change still works in this window.
    ephemeral = true
  }
  notify()
}

export function subscribePower(cb) {
  if (!listeners.size) {
    if (!ephemeral) manual = read()
    globalThis.addEventListener?.('storage', storage)
    globalThis.navigator?.connection?.addEventListener?.('change', notify)
  }
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
    if (!listeners.size) {
      globalThis.removeEventListener?.('storage', storage)
      globalThis.navigator?.connection?.removeEventListener?.('change', notify)
    }
  }
}
