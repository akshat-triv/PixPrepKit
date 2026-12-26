import { HISTORY_LIMIT, rectsEqual, type CropRect, type CropRotation, type RatioPreset } from '~/lib/crop-geometry'

export interface CropSnapshot {
  rect: CropRect
  rotation: CropRotation
  flipH: boolean
  flipV: boolean
  ratio: RatioPreset
  customWidth: number
  customHeight: number
}

function cloneSnapshot(snapshot: CropSnapshot): CropSnapshot {
  return {
    rect: { ...snapshot.rect },
    rotation: snapshot.rotation,
    flipH: snapshot.flipH,
    flipV: snapshot.flipV,
    ratio: snapshot.ratio,
    customWidth: snapshot.customWidth,
    customHeight: snapshot.customHeight,
  }
}

function sameSnapshot(a: CropSnapshot, b: CropSnapshot) {
  return (
    rectsEqual(a.rect, b.rect) &&
    a.rotation === b.rotation &&
    a.flipH === b.flipH &&
    a.flipV === b.flipV &&
    a.ratio === b.ratio &&
    a.customWidth === b.customWidth &&
    a.customHeight === b.customHeight
  )
}

export function useCropHistory() {
  const past = ref<CropSnapshot[]>([])
  const future = ref<CropSnapshot[]>([])
  const canUndo = computed(() => past.value.length > 0)
  const canRedo = computed(() => future.value.length > 0)

  function clear() {
    past.value = []
    future.value = []
  }

  function record(previous: CropSnapshot, next: CropSnapshot) {
    if (sameSnapshot(previous, next)) return
    past.value = [...past.value, cloneSnapshot(previous)].slice(-HISTORY_LIMIT)
    future.value = []
  }

  function undo(current: CropSnapshot) {
    const previous = past.value.at(-1)
    if (!previous) return null
    past.value = past.value.slice(0, -1)
    future.value = [...future.value, cloneSnapshot(current)]
    return cloneSnapshot(previous)
  }

  function redo(current: CropSnapshot) {
    const next = future.value.at(-1)
    if (!next) return null
    future.value = future.value.slice(0, -1)
    past.value = [...past.value, cloneSnapshot(current)].slice(-HISTORY_LIMIT)
    return cloneSnapshot(next)
  }

  return { canUndo, canRedo, clear, record, undo, redo }
}
