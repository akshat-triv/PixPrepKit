import { computed, shallowRef } from 'vue'
import { OVERLAY_HISTORY_LIMIT } from '../lib/overlay-geometry'

export function useOverlayHistory<T>(clone: (value: T) => T, equal: (a: T, b: T) => boolean) {
  const past = shallowRef<T[]>([])
  const future = shallowRef<T[]>([])
  const canUndo = computed(() => past.value.length > 0)
  const canRedo = computed(() => future.value.length > 0)

  function clear() {
    past.value = []
    future.value = []
  }

  function record(previous: T, next: T) {
    if (equal(previous, next)) return
    past.value = [...past.value, clone(previous)].slice(-OVERLAY_HISTORY_LIMIT)
    future.value = []
  }

  function undo(current: T) {
    const previous = past.value.at(-1)
    if (!previous) return null
    past.value = past.value.slice(0, -1)
    future.value = [...future.value, clone(current)]
    return clone(previous)
  }

  function redo(current: T) {
    const next = future.value.at(-1)
    if (!next) return null
    future.value = future.value.slice(0, -1)
    past.value = [...past.value, clone(current)].slice(-OVERLAY_HISTORY_LIMIT)
    return clone(next)
  }

  return { canUndo, canRedo, clear, record, undo, redo }
}
