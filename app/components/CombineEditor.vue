<script setup lang="ts">
import { formatByteSize } from '~/lib/byte-format'
import {
  COMBINE_DEFAULTS,
  DEFAULT_ADJUST,
  alignmentVisible,
  combineAdjust,
  combineCapacityMessage,
  defaultAutofit,
  moveDividerWeights,
  nextRotation,
  outputUsesAlpha,
  parseColumns,
  parseCornerRadius,
  parseOptionalPixels,
  parseRatioPart,
  parseSpacing,
  placeImage,
  suggestedColumns,
  type CombineAdjust,
  type CombineAlign,
  type CombineAspect,
  type CombineCellRatio,
  type CombineFit,
  type CombineIncompleteRow,
  type CombineInteractionMode,
  type CombineLayoutInput,
  type CombineLayoutMode,
  type CombineSizing,
  type CombineSource,
} from '~/lib/combineGeometry'
import {
  canvas2d,
  decodeImage,
  detectEncoderSupport,
  downloadBlob,
  encodeRaster,
  formatBytes,
  publicMessage,
  safeDownloadName,
  type StillFormat,
} from '~/lib/image-io'
import { mixedBatchMessage } from '~/lib/image-copy'
import { queueItemToListItem } from '~/lib/image-list'
import type { QueueItem } from '~/lib/queue'

interface CombineSnapshot {
  layout: CombineLayoutMode
  sizing: CombineSizing
  gapText: string
  paddingText: string
  align: CombineAlign
  format: StillFormat
  quality: number
  background: string
  transparent: boolean
  transparentPref: boolean
  autofitText: string
  columnsText: string
  cellRatio: CombineCellRatio
  customRatioW: string
  customRatioH: string
  incompleteRow: CombineIncompleteRow
  aspect: CombineAspect
  customCanvasW: string
  customCanvasH: string
  cornerRadiusText: string
  defaultFit: CombineFit
  suggestionId: string
  order: string[]
  adjusts: Record<string, CombineAdjust>
  selectedId: string
  colWeights: number[]
  rowWeights: number[]
  collageWeights: Record<string, number[]>
  interaction: CombineInteractionMode
}

const props = defineProps<{ incoming: File[] }>()
const emit = defineEmits<{ consumed: [] }>()
const warn = inject<(message: string) => void>('toolWarn', () => {})
const { job, state, message, clear, selected, run, stillCurrent } = useJob()
const chrome = ref<{ focusPicker: () => Promise<void> }>()
const { items, replace, add, remove, clear: clearQueue } = useImageQueue(20)
const history = useCombineHistory<CombineSnapshot>(cloneSnapshot, sameSnapshot)
const workspace = ref<{ canvas?: HTMLCanvasElement; measure: () => void }>()
const layout = ref<CombineLayoutMode>(COMBINE_DEFAULTS.layout)
const sizing = ref<CombineSizing>(COMBINE_DEFAULTS.sizing)
const gapText = ref(COMBINE_DEFAULTS.gapText)
const paddingText = ref(COMBINE_DEFAULTS.paddingText)
const align = ref<CombineAlign>(COMBINE_DEFAULTS.align)
const format = ref<StillFormat>(COMBINE_DEFAULTS.format)
const quality = ref(COMBINE_DEFAULTS.quality)
const background = ref(COMBINE_DEFAULTS.background)
const transparent = ref(COMBINE_DEFAULTS.transparent)
const transparentPref = ref(COMBINE_DEFAULTS.transparent)
const autofitText = ref(COMBINE_DEFAULTS.autofitText)
const columnsText = ref(COMBINE_DEFAULTS.columnsText)
const cellRatio = ref<CombineCellRatio>(COMBINE_DEFAULTS.cellRatio)
const customRatioW = ref(COMBINE_DEFAULTS.customRatioW)
const customRatioH = ref(COMBINE_DEFAULTS.customRatioH)
const incompleteRow = ref<CombineIncompleteRow>(COMBINE_DEFAULTS.incompleteRow)
const aspect = ref<CombineAspect>(COMBINE_DEFAULTS.aspect)
const customCanvasW = ref(COMBINE_DEFAULTS.customCanvasW)
const customCanvasH = ref(COMBINE_DEFAULTS.customCanvasH)
const cornerRadiusText = ref(COMBINE_DEFAULTS.cornerRadiusText)
const defaultFit = ref<CombineFit>(COMBINE_DEFAULTS.defaultFit)
const suggestionId = ref('justified')
const selectedId = ref('')
const interaction = ref<CombineInteractionMode>(COMBINE_DEFAULTS.interaction)
const adjusts = ref<Record<string, CombineAdjust>>({})
const colWeights = ref<number[]>([])
const rowWeights = ref<number[]>([])
const collageWeights = ref<Record<string, number[]>>({})
const support = ref({ jpeg: true, png: true, webp: true })
const resetting = ref(false)
const interacting = ref(false)
const dragStart = ref<CombineSnapshot>()
let committed: CombineSnapshot | undefined
const bitmaps = new Map<string, ImageBitmap>()
let previewToken = 0
let drawFrame = 0

const loaded = computed(() => items.value.length > 0 && state.value !== 'idle')
const valid = computed(() => items.value.filter((item) => !item.error && item.width && item.height))
const atMax = computed(() => items.value.length >= 20)
const sources = computed<CombineSource[]>(() =>
  valid.value.map((item) => ({ id: item.id, width: item.width!, height: item.height! })),
)
const sourceMap = computed(() => {
  const map: Record<string, { width: number; height: number }> = {}
  for (const item of valid.value) map[item.id] = { width: item.width!, height: item.height! }
  return map
})
const parsedGap = computed(() => parseSpacing(gapText.value))
const parsedPadding = computed(() => parseSpacing(paddingText.value))
const parsedAutofit = computed(() => parseOptionalPixels(autofitText.value, layout.value === 'vertical' ? 'a width' : 'a height'))
const parsedColumns = computed(() => parseColumns(columnsText.value, Math.max(1, valid.value.length)))
const parsedRatioW = computed(() => parseRatioPart(customRatioW.value, 'ratio width'))
const parsedRatioH = computed(() => parseRatioPart(customRatioH.value, 'ratio height'))
const parsedCanvasW = computed(() => parseOptionalPixels(customCanvasW.value, 'a canvas width'))
const parsedCanvasH = computed(() => parseOptionalPixels(customCanvasH.value, 'a canvas height'))
const parsedRadius = computed(() => parseCornerRadius(cornerRadiusText.value))
const gapError = computed(() => (parsedGap.value.ok ? '' : parsedGap.value.message))
const paddingError = computed(() => (parsedPadding.value.ok ? '' : parsedPadding.value.message))
const autofitError = computed(() => {
  if (layout.value !== 'horizontal' && layout.value !== 'vertical') return ''
  if (sizing.value !== 'autofit') return ''
  return parsedAutofit.value.ok ? '' : parsedAutofit.value.message
})
const columnsError = computed(() => (layout.value === 'grid' && !parsedColumns.value.ok ? parsedColumns.value.message : ''))
const ratioError = computed(() => {
  if (layout.value !== 'grid' || cellRatio.value !== 'custom') return ''
  if (!parsedRatioW.value.ok) return parsedRatioW.value.message
  if (!parsedRatioH.value.ok) return parsedRatioH.value.message
  return ''
})
const canvasError = computed(() => {
  if (layout.value !== 'grid' && layout.value !== 'collage') return ''
  if (aspect.value !== 'custom') return ''
  if (!parsedCanvasW.value.ok) return parsedCanvasW.value.message
  if (!parsedCanvasH.value.ok) return parsedCanvasH.value.message
  if (parsedCanvasW.value.value == null || parsedCanvasH.value.value == null) return 'Enter canvas width and height.'
  return ''
})
const radiusError = computed(() => (parsedRadius.value.ok ? '' : parsedRadius.value.message))
const settingsValid = computed(
  () =>
    parsedGap.value.ok &&
    parsedPadding.value.ok &&
    !autofitError.value &&
    !columnsError.value &&
    !ratioError.value &&
    !canvasError.value &&
    parsedRadius.value.ok,
)
const layoutInput = computed<CombineLayoutInput | undefined>(() => {
  if (!settingsValid.value || sources.value.length < 2) return undefined
  return {
    images: sources.value,
    layout: layout.value,
    sizing: sizing.value,
    gap: parsedGap.value.ok ? parsedGap.value.value : 0,
    padding: parsedPadding.value.ok ? parsedPadding.value.value : 0,
    align: align.value,
    autofit: parsedAutofit.value.ok ? parsedAutofit.value.value : null,
    columns: parsedColumns.value.ok ? parsedColumns.value.value : null,
    cellRatio: cellRatio.value,
    customRatioW: parsedRatioW.value.ok ? parsedRatioW.value.value : 1,
    customRatioH: parsedRatioH.value.ok ? parsedRatioH.value.value : 1,
    incompleteRow: incompleteRow.value,
    aspect: aspect.value,
    customCanvasW: parsedCanvasW.value.ok ? parsedCanvasW.value.value : null,
    customCanvasH: parsedCanvasH.value.ok ? parsedCanvasH.value.value : null,
    defaultFit: defaultFit.value,
    adjusts: adjusts.value,
    suggestionId: suggestionId.value,
    colWeights: colWeights.value,
    rowWeights: rowWeights.value,
    collageWeights: collageWeights.value,
  }
})
const { composition, error: layoutError, suggestions } = useCombineLayout(() => layoutInput.value)
const alpha = computed(() => outputUsesAlpha(format.value, format.value === 'jpeg' ? false : transparent.value))
const showAlign = computed(() => alignmentVisible(sources.value, layout.value, sizing.value))
const showCanvas = computed(() => layout.value === 'grid' || layout.value === 'collage')
const selectedItem = computed(() => items.value.find((item) => item.id === selectedId.value) || valid.value[0])
const selectedAdjust = computed(() =>
  selectedItem.value ? combineAdjust(adjusts.value, selectedItem.value.id, defaultFit.value) : { ...DEFAULT_ADJUST },
)
const summary = computed(() => {
  if (composition.value) return composition.value.w + ' × ' + composition.value.h + ' px'
  if (layoutError.value) return layoutError.value
  return items.value.length + (items.value.length === 1 ? ' image' : ' images')
})
const downloadDisabled = computed(
  () =>
    valid.value.length < 2 ||
    items.value.some((item) => item.error) ||
    !settingsValid.value ||
    !composition.value ||
    state.value === 'processing',
)
const listItems = computed(() =>
  items.value.map((item) =>
    queueItemToListItem(item, {
      sizeLabel: formatByteSize(item.file.size),
    }),
  ),
)
const interactionApi = useCombineInteraction({
  composition: () => composition.value,
  mode: () => interaction.value,
  canvas: () => workspace.value?.canvas,
})

function cloneAdjusts(value: Record<string, CombineAdjust>) {
  const next: Record<string, CombineAdjust> = {}
  for (const [id, adjust] of Object.entries(value)) next[id] = { ...adjust }
  return next
}

function cloneSnapshot(snapshot: CombineSnapshot): CombineSnapshot {
  return {
    ...snapshot,
    order: snapshot.order.slice(),
    adjusts: cloneAdjusts(snapshot.adjusts),
    colWeights: snapshot.colWeights.slice(),
    rowWeights: snapshot.rowWeights.slice(),
    collageWeights: Object.fromEntries(Object.entries(snapshot.collageWeights).map(([key, value]) => [key, value.slice()])),
  }
}

function sameSnapshot(a: CombineSnapshot, b: CombineSnapshot) {
  return JSON.stringify(a) === JSON.stringify(b)
}

function snapshot(): CombineSnapshot {
  return {
    layout: layout.value,
    sizing: sizing.value,
    gapText: gapText.value,
    paddingText: paddingText.value,
    align: align.value,
    format: format.value,
    quality: quality.value,
    background: background.value,
    transparent: transparent.value,
    transparentPref: transparentPref.value,
    autofitText: autofitText.value,
    columnsText: columnsText.value,
    cellRatio: cellRatio.value,
    customRatioW: customRatioW.value,
    customRatioH: customRatioH.value,
    incompleteRow: incompleteRow.value,
    aspect: aspect.value,
    customCanvasW: customCanvasW.value,
    customCanvasH: customCanvasH.value,
    cornerRadiusText: cornerRadiusText.value,
    defaultFit: defaultFit.value,
    suggestionId: suggestionId.value,
    order: items.value.map((item) => item.id),
    adjusts: cloneAdjusts(adjusts.value),
    selectedId: selectedId.value,
    colWeights: colWeights.value.slice(),
    rowWeights: rowWeights.value.slice(),
    collageWeights: Object.fromEntries(Object.entries(collageWeights.value).map(([key, value]) => [key, value.slice()])),
    interaction: interaction.value,
  }
}

function applySnapshot(next: CombineSnapshot) {
  resetting.value = true
  layout.value = next.layout
  sizing.value = next.sizing
  gapText.value = next.gapText
  paddingText.value = next.paddingText
  align.value = next.align
  format.value = next.format
  quality.value = next.quality
  background.value = next.background
  transparent.value = next.transparent
  transparentPref.value = next.transparentPref
  autofitText.value = next.autofitText
  columnsText.value = next.columnsText
  cellRatio.value = next.cellRatio
  customRatioW.value = next.customRatioW
  customRatioH.value = next.customRatioH
  incompleteRow.value = next.incompleteRow
  aspect.value = next.aspect
  customCanvasW.value = next.customCanvasW
  customCanvasH.value = next.customCanvasH
  cornerRadiusText.value = next.cornerRadiusText
  defaultFit.value = next.defaultFit
  suggestionId.value = next.suggestionId
  adjusts.value = cloneAdjusts(next.adjusts)
  selectedId.value = next.selectedId
  colWeights.value = next.colWeights.slice()
  rowWeights.value = next.rowWeights.slice()
  collageWeights.value = Object.fromEntries(Object.entries(next.collageWeights).map(([key, value]) => [key, value.slice()]))
  interaction.value = next.interaction
  const byId = new Map(items.value.map((item) => [item.id, item]))
  const ordered = next.order.map((id) => byId.get(id)).filter((item): item is QueueItem => Boolean(item))
  const extras = items.value.filter((item) => !next.order.includes(item.id))
  items.value = [...ordered, ...extras]
  void nextTick(() => {
    resetting.value = false
    schedulePreview()
  })
}

function recordFrom(previous: CombineSnapshot) {
  if (resetting.value) return
  history.record(previous, snapshot())
  committed = snapshot()
}

function rememberCommitted() {
  committed = snapshot()
}

function invalidateResult() {
  if (state.value === 'processing') job.cancel()
  if (state.value === 'results' || message.value) {
    selected()
  } else if (state.value !== 'idle') selected()
}

function restoreDefaults() {
  layout.value = COMBINE_DEFAULTS.layout
  sizing.value = COMBINE_DEFAULTS.sizing
  gapText.value = COMBINE_DEFAULTS.gapText
  paddingText.value = COMBINE_DEFAULTS.paddingText
  align.value = COMBINE_DEFAULTS.align
  format.value = support.value[COMBINE_DEFAULTS.format] ? COMBINE_DEFAULTS.format : support.value.jpeg ? 'jpeg' : 'webp'
  quality.value = COMBINE_DEFAULTS.quality
  background.value = COMBINE_DEFAULTS.background
  transparent.value = COMBINE_DEFAULTS.transparent
  transparentPref.value = COMBINE_DEFAULTS.transparent
  autofitText.value = COMBINE_DEFAULTS.autofitText
  columnsText.value = COMBINE_DEFAULTS.columnsText
  cellRatio.value = COMBINE_DEFAULTS.cellRatio
  customRatioW.value = COMBINE_DEFAULTS.customRatioW
  customRatioH.value = COMBINE_DEFAULTS.customRatioH
  incompleteRow.value = COMBINE_DEFAULTS.incompleteRow
  aspect.value = COMBINE_DEFAULTS.aspect
  customCanvasW.value = COMBINE_DEFAULTS.customCanvasW
  customCanvasH.value = COMBINE_DEFAULTS.customCanvasH
  cornerRadiusText.value = COMBINE_DEFAULTS.cornerRadiusText
  defaultFit.value = COMBINE_DEFAULTS.defaultFit
  suggestionId.value = 'justified'
  selectedId.value = ''
  interaction.value = COMBINE_DEFAULTS.interaction
  adjusts.value = {}
  colWeights.value = []
  rowWeights.value = []
  collageWeights.value = {}
}

function releaseBitmaps(ids?: string[]) {
  const keys = ids || [...bitmaps.keys()]
  for (const id of keys) {
    bitmaps.get(id)?.close()
    bitmaps.delete(id)
  }
}

function resetWorkspace(restore: boolean) {
  resetting.value = true
  previewToken += 1
  job.cancel()
  interactionApi.cancel()
  releaseBitmaps()
  history.clear()
  committed = undefined
  clearQueue()
  if (restore) restoreDefaults()
  clear()
  void nextTick(() => {
    resetting.value = false
  })
}

function reset() {
  resetWorkspace(true)
  void chrome.value?.focusPicker()
}

function ensureAdjust(id: string) {
  if (!adjusts.value[id]) adjusts.value = { ...adjusts.value, [id]: { ...DEFAULT_ADJUST, fit: defaultFit.value } }
}

function setAdjust(id: string, patch: Partial<CombineAdjust>) {
  const current = combineAdjust(adjusts.value, id, defaultFit.value)
  adjusts.value = { ...adjusts.value, [id]: { ...current, ...patch } }
}

async function bitmapFor(item: QueueItem, signal?: AbortSignal) {
  const cached = bitmaps.get(item.id)
  if (cached) return cached
  const decoded = await decodeImage(item.file, signal)
  bitmaps.set(item.id, decoded.bitmap)
  return decoded.bitmap
}

function drawComposition(
  canvas: HTMLCanvasElement,
  sourcesBitmaps: Map<string, ImageBitmap>,
  scale: number,
  includeAlpha: boolean,
) {
  const current = composition.value
  if (!current) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  canvas.width = Math.max(1, Math.round(current.w * scale))
  canvas.height = Math.max(1, Math.round(current.h * scale))
  if (includeAlpha) ctx.clearRect(0, 0, canvas.width, canvas.height)
  else {
    ctx.fillStyle = background.value
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  }
  const radius = parsedRadius.value.ok ? parsedRadius.value.value * scale : 0
  const clipCells = layout.value === 'grid' || layout.value === 'collage'
  for (const region of current.regions) {
    const item = valid.value.find((entry) => entry.id === region.imageId)
    const bitmap = sourcesBitmaps.get(region.imageId)
    if (!item || !bitmap || !item.width || !item.height) continue
    const placed = placeImage(region, item.width, item.height)
    ctx.save()
    ctx.beginPath()
    const x = region.x * scale
    const y = region.y * scale
    const w = region.width * scale
    const h = region.height * scale
    if (clipCells && radius > 0 && typeof ctx.roundRect === 'function') ctx.roundRect(x, y, w, h, radius)
    else ctx.rect(x, y, w, h)
    ctx.clip()
    const cx = (placed.x + placed.width / 2) * scale
    const cy = (placed.y + placed.height / 2) * scale
    const rotated = region.rotation === 90 || region.rotation === 270
    const drawW = (rotated ? placed.height : placed.width) * scale
    const drawH = (rotated ? placed.width : placed.height) * scale
    ctx.translate(cx, cy)
    ctx.rotate((region.rotation * Math.PI) / 180)
    ctx.drawImage(bitmap, -drawW / 2, -drawH / 2, drawW, drawH)
    ctx.restore()
  }
}

async function drawPreview() {
  const token = ++previewToken
  const canvas = workspace.value?.canvas
  if (!canvas) return
  if (!composition.value) {
    canvas.width = 1
    canvas.height = 1
    return
  }
  const scale = Math.min(1, 1400 / Math.max(composition.value.w, composition.value.h))
  const loadedBitmaps = new Map<string, ImageBitmap>()
  try {
    for (const item of valid.value) {
      if (token !== previewToken) return
      loadedBitmaps.set(item.id, await bitmapFor(item, job.signal))
    }
    if (token !== previewToken) return
    drawComposition(canvas, loadedBitmaps, scale, alpha.value)
    workspace.value?.measure()
  } catch (error) {
    if (token !== previewToken) return
    if (error instanceof DOMException && error.name === 'AbortError') return
    warn(publicMessage(error))
  }
}

function schedulePreview() {
  if (drawFrame) cancelAnimationFrame(drawFrame)
  drawFrame = requestAnimationFrame(() => {
    drawFrame = 0
    void drawPreview()
  })
}

async function load(files: File[], append = false) {
  if (!files.length) return
  if (append) {
    const capacity = combineCapacityMessage(items.value.length, files.length)
    if (capacity) {
      warn(capacity)
      return
    }
  }
  const previous = snapshot()
  const keepId = selectedId.value
  const id = job.start()
  if (state.value === 'processing') selected()
  try {
    const added = append ? await add(files, job.signal) : await replace(files, job.signal, true)
    if (!stillCurrent(id)) return
    invalidateResult()
    if (!append) {
      resetting.value = true
      restoreDefaults()
      history.clear()
      resetting.value = false
    }
    const first = items.value.find((item) => item.id === keepId) || items.value.find((item) => !item.error) || items.value[0]
    selectedId.value = first?.id || ''
    for (const item of items.value) ensureAdjust(item.id)
    if (!columnsText.value && layout.value === 'grid') columnsText.value = String(suggestedColumns(valid.value.length))
    await nextTick()
    if (append) recordFrom(previous)
    else rememberCommitted()
    schedulePreview()
    selected()
    const notice = mixedBatchMessage(added, true)
    if (notice) warn(notice)
  } catch (error) {
    if (!stillCurrent(id)) return
    warn(publicMessage(error))
  }
}

async function sample() {
  try {
    const files = await Promise.all(
      [0, 1].map(async (i) => {
        const response = await fetch('/assets/print-' + i + '.webp')
        if (!response.ok) throw new Error('sample')
        const photo = await response.blob()
        return new File([photo], i ? 'Poppies.webp' : 'Alps.webp', { type: photo.type || 'image/webp' })
      }),
    )
    await load(files)
  } catch {
    warn('Could not load the sample. Choose a file from your device.')
  }
}

function applyOrder(from: number, to: number, swap: boolean) {
  if (from === to || from < 0 || to < 0 || from >= items.value.length || to >= items.value.length) return
  const previous = snapshot()
  const next = [...items.value]
  if (swap) {
    ;[next[from], next[to]] = [next[to]!, next[from]!]
  } else {
    const [moved] = next.splice(from, 1)
    if (!moved) return
    next.splice(to, 0, moved)
  }
  items.value = next
  invalidateResult()
  recordFrom(previous)
  schedulePreview()
}

function moveItem(payload: { fromIndex: number; toIndex: number }) {
  applyOrder(payload.fromIndex, payload.toIndex, true)
}

function reorderItems(payload: { fromIndex: number; toIndex: number }) {
  applyOrder(payload.fromIndex, payload.toIndex, false)
}

function selectItem(id: string) {
  selectedId.value = id
}

function removeItem(id: string) {
  const previous = snapshot()
  releaseBitmaps([id])
  remove(id)
  const nextAdjusts = { ...adjusts.value }
  adjusts.value = Object.fromEntries(Object.entries(nextAdjusts).filter(([key]) => key !== id))
  if (!items.value.length) {
    reset()
    return
  }
  if (selectedId.value === id) selectedId.value = items.value.find((item) => !item.error)?.id || items.value[0]!.id
  invalidateResult()
  recordFrom(previous)
  schedulePreview()
}

function commitSetting() {
  if (resetting.value) return
  invalidateResult()
  if (committed) recordFrom(committed)
  else rememberCommitted()
  schedulePreview()
}

function onLayoutChange() {
  colWeights.value = []
  rowWeights.value = []
  collageWeights.value = {}
  if (layout.value === 'grid' && !columnsText.value) columnsText.value = String(suggestedColumns(Math.max(valid.value.length, 2)))
  if (layout.value === 'collage') suggestionId.value = suggestionId.value || 'justified'
}

function resetLayout() {
  const previous = snapshot()
  colWeights.value = []
  rowWeights.value = []
  collageWeights.value = {}
  if (layout.value === 'collage') suggestionId.value = suggestions.value[0]?.id || 'justified'
  invalidateResult()
  recordFrom(previous)
  schedulePreview()
}

function resetImage() {
  if (!selectedItem.value) return
  const previous = snapshot()
  setAdjust(selectedItem.value.id, { ...DEFAULT_ADJUST, fit: defaultFit.value })
  invalidateResult()
  recordFrom(previous)
  schedulePreview()
}

function applyFitAll() {
  const previous = snapshot()
  defaultFit.value = selectedAdjust.value.fit
  const next = { ...adjusts.value }
  for (const item of valid.value) {
    next[item.id] = { ...combineAdjust(next, item.id, defaultFit.value), fit: selectedAdjust.value.fit }
  }
  adjusts.value = next
  invalidateResult()
  recordFrom(previous)
  schedulePreview()
}

function undo() {
  const previous = history.undo(snapshot())
  if (previous) applySnapshot(previous)
}

function redo() {
  const next = history.redo(snapshot())
  if (next) applySnapshot(next)
}

function onWindowKey(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null
  if (target?.closest('input, textarea, select, [contenteditable]')) return
  const key = event.key.toLowerCase()
  if ((event.metaKey || event.ctrlKey) && key === 'z') {
    event.preventDefault()
    if (event.shiftKey) redo()
    else undo()
  } else if (event.ctrlKey && key === 'y') {
    event.preventDefault()
    redo()
  }
}

function onPointerDown(event: PointerEvent) {
  if (event.button !== 0 && event.pointerType === 'mouse') return
  const canvas = workspace.value?.canvas
  if (!canvas) return
  const region = composition.value?.regions.find((entry) => entry.imageId === selectedId.value)
  const started = interactionApi.start(event, region)
  if (!started) return
  event.preventDefault()
  canvas.setPointerCapture(event.pointerId)
  interacting.value = true
  dragStart.value = snapshot()
  if (started.imageId) selectedId.value = started.imageId
}

function onPointerMove(event: PointerEvent) {
  const moved = interactionApi.move(event)
  if (!moved) return
  event.preventDefault()
  const current = moved.session
  if (!current.moved) return
  if (current.kind === 'pan') {
    setAdjust(current.imageId, {
      offsetX: current.originOffsetX + (moved.point.x - current.startX),
      offsetY: current.originOffsetY + (moved.point.y - current.startY),
    })
    schedulePreview()
  } else if (current.kind === 'divider' && current.divider && composition.value) {
    const delta = current.divider.axis === 'x' ? moved.point.x - current.startX : moved.point.y - current.startY
    const total = current.divider.axis === 'x' ? composition.value.w : composition.value.h
    if (layout.value === 'grid') {
      if (current.divider.axis === 'x') colWeights.value = moveDividerWeights(colWeights.value.length ? colWeights.value : Array.from({ length: (parsedColumns.value.ok ? parsedColumns.value.value : 2) }, () => 1), current.divider.index, delta, total)
      else rowWeights.value = moveDividerWeights(rowWeights.value.length ? rowWeights.value : Array.from({ length: Math.ceil(valid.value.length / Math.max(1, parsedColumns.value.ok ? parsedColumns.value.value : 1)) }, () => 1), current.divider.index, delta, total)
      } else if (layout.value === 'collage') {
      if (current.divider.axis === 'y') {
        const count = Math.max(2, composition.value.regions.length)
        rowWeights.value = moveDividerWeights(
          rowWeights.value.length ? rowWeights.value : Array.from({ length: count }, () => 1),
          Math.min(current.divider.index, (rowWeights.value.length || count) - 2),
          delta,
          total,
        )
      } else {
        colWeights.value = moveDividerWeights(
          colWeights.value.length ? colWeights.value : [1, 1],
          0,
          delta,
          total,
        )
      }
    }
    current.startX = moved.point.x
    current.startY = moved.point.y
    schedulePreview()
  }
}

function finishPointer(event: PointerEvent, commit: boolean) {
  const canvas = workspace.value?.canvas
  if (canvas?.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId)
  const ended = interactionApi.end(event)
  interacting.value = false
  if (!ended || !commit) {
    if (dragStart.value) applySnapshot(dragStart.value)
    dragStart.value = undefined
    return
  }
  if (ended.session.kind === 'swap' && ended.session.moved && ended.targetId && ended.targetId !== ended.session.imageId) {
    const from = items.value.findIndex((item) => item.id === ended.session.imageId)
    const to = items.value.findIndex((item) => item.id === ended.targetId)
    applyOrder(from, to, true)
  } else if (ended.session.moved && dragStart.value) {
    invalidateResult()
    recordFrom(dragStart.value)
    schedulePreview()
  }
  dragStart.value = undefined
}

function onCanvasKey(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    interactionApi.cancel()
    if (dragStart.value) applySnapshot(dragStart.value)
    dragStart.value = undefined
    interacting.value = false
    return
  }
  if (!selectedItem.value) return
  const step = event.shiftKey ? 10 : 1
  if (event.key === 'ArrowLeft') setAdjust(selectedItem.value.id, { offsetX: selectedAdjust.value.offsetX - step })
  else if (event.key === 'ArrowRight') setAdjust(selectedItem.value.id, { offsetX: selectedAdjust.value.offsetX + step })
  else if (event.key === 'ArrowUp') setAdjust(selectedItem.value.id, { offsetY: selectedAdjust.value.offsetY - step })
  else if (event.key === 'ArrowDown') setAdjust(selectedItem.value.id, { offsetY: selectedAdjust.value.offsetY + step })
  else return
  event.preventDefault()
  interaction.value = 'adjust'
  invalidateResult()
  schedulePreview()
}

async function download() {
  if (downloadDisabled.value || !composition.value) {
    message.value = items.value.some((item) => item.error)
      ? 'Remove invalid images before downloading. Invalid files are not skipped.'
      : 'Add at least two valid images. Invalid files are not skipped.'
    return
  }
  const current = composition.value
  await run(async ({ signal }) => {
    const canvas = canvas2d(current.w, current.h)
    const exportBitmaps = new Map<string, ImageBitmap>()
    try {
      for (const item of valid.value) {
        const decoded = await decodeImage(item.file, signal)
        exportBitmaps.set(item.id, decoded.bitmap)
      }
      drawComposition(canvas, exportBitmaps, 1, alpha.value)
      const blob = await encodeRaster(canvas, format.value, format.value === 'png' ? 1 : quality.value / 100)
      downloadBlob(blob, safeDownloadName('combined', '-pixprep', format.value))
      message.value = current.w + ' × ' + current.h + ' px · ' + formatBytes(blob.size)
    } finally {
      for (const bitmap of exportBitmaps.values()) bitmap.close()
      canvas.width = 0
    }
  })
}

watch(
  () => props.incoming,
  (files) => {
    if (files.length) {
      void load(files, items.value.length > 0)
      emit('consumed')
    }
  },
  { immediate: true },
)

watch(format, (next, prev) => {
  if (resetting.value) return
  if (next === 'jpeg') {
    if (prev !== 'jpeg') transparentPref.value = transparent.value
    transparent.value = false
  } else if (prev === 'jpeg') {
    transparent.value = transparentPref.value
  }
})

watch(transparent, (value) => {
  if (format.value !== 'jpeg') transparentPref.value = value
})

watch(
  [
    layout,
    sizing,
    gapText,
    paddingText,
    align,
    format,
    quality,
    background,
    transparent,
    autofitText,
    columnsText,
    cellRatio,
    customRatioW,
    customRatioH,
    incompleteRow,
    aspect,
    customCanvasW,
    customCanvasH,
    cornerRadiusText,
    defaultFit,
    suggestionId,
    adjusts,
  ],
  () => {
    if (resetting.value || interacting.value) return
    commitSetting()
  },
)

watch(layout, (next, prev) => {
  if (resetting.value || next === prev) return
  onLayoutChange()
})

watch(
  () => composition.value,
  () => {
    if (loaded.value) schedulePreview()
  },
)

onMounted(async () => {
  support.value = await detectEncoderSupport()
  if (!support.value[format.value]) format.value = support.value.png ? 'png' : 'jpeg'
  window.addEventListener('keydown', onWindowKey)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onWindowKey)
  if (drawFrame) cancelAnimationFrame(drawFrame)
  reset()
})
</script>
<template>
  <EditorChrome
    ref="chrome"
    multiple
    :loaded="loaded"
    :summary="summary"
    :status="message"
    :status-error="state === 'error'"
    :busy="state === 'processing'"
    :download-disabled="downloadDisabled"
    @sample="sample"
    @reset="reset"
    @submit="download"
  >
    <template #preview>
      <div class="crop-preview combine-preview">
        <div class="crop-toolbar" role="toolbar" aria-label="Combine history">
          <button type="button" class="crop-tool" aria-label="Undo" title="Undo" :disabled="!history.canUndo.value" @click="undo">
            <SiteIcon name="undo" />
          </button>
          <button type="button" class="crop-tool" aria-label="Redo" title="Redo" :disabled="!history.canRedo.value" @click="redo">
            <SiteIcon name="redo" />
          </button>
          <button
            v-if="layout === 'grid' || layout === 'collage'"
            type="button"
            class="crop-tool"
            aria-label="Reset layout"
            title="Reset layout"
            @click="resetLayout"
          >
            <SiteIcon name="refresh" />
          </button>
        </div>
        <CombineWorkspace
          ref="workspace"
          :composition="composition"
          :selected-id="selectedId"
          :drop-id="interactionApi.dropId.value"
          :hover-id="interactionApi.hoverId.value"
          :hover-divider="interactionApi.hoverDivider.value"
          :mode="interaction"
          :alpha="alpha"
          :sources="sourceMap"
          @pointerdown="onPointerDown"
          @pointermove="onPointerMove"
          @pointerup="finishPointer($event, true)"
          @pointercancel="finishPointer($event, false)"
          @keydown="onCanvasKey"
        />
        <p class="soft crop-help">{{ interaction === 'arrange' ? 'Select a photo, or drag one photo onto another to swap them.' : 'Drag a selected photo to reposition it.' }}</p>
      </div>
    </template>
    <template #queue-actions>
      <button
        v-if="!atMax"
        class="image-list-add"
        type="button"
        data-pick="tool"
      >
        <SiteIcon name="plus" />
        Add images
      </button>
      <span v-else class="soft">You can combine up to 20 images.</span>
    </template>
    <template #queue>
      <ImageList
        :items="listItems"
        :active-id="selectedId"
        numbered
        reorderable
        removable
        @select="selectItem"
        @move="moveItem"
        @reorder="reorderItems"
        @remove="removeItem"
      />
    </template>
    <CombineLayoutSelector v-model="layout" />
    <template v-if="layout === 'horizontal' || layout === 'vertical'">
      <RadioInput v-model="sizing" name="sizing" value="autofit">Auto-fit</RadioInput>
      <RadioInput v-model="sizing" name="sizing" value="original">Original size</RadioInput>
      <label v-if="sizing === 'autofit'">
        {{ layout === 'vertical' ? 'Common width (px)' : 'Common height (px)' }}
        <input
          v-model="autofitText"
          type="text"
          inputmode="numeric"
          name="autofit"
          autocomplete="off"
          :placeholder="String(defaultAutofit(sources, layout === 'vertical'))"
          :aria-invalid="Boolean(autofitError)"
          :aria-describedby="autofitError ? 'autofit-error' : undefined"
        >
      </label>
      <p v-if="autofitError" id="autofit-error" class="error" role="alert">{{ autofitError }}</p>
      <label v-if="showAlign">
        Alignment
        <select v-model="align" name="align">
          <option :value="0">{{ layout === 'vertical' ? 'Left' : 'Top' }}</option>
          <option :value="0.5">Centre</option>
          <option :value="1">{{ layout === 'vertical' ? 'Right' : 'Bottom' }}</option>
        </select>
      </label>
    </template>
    <template v-if="layout === 'grid'">
      <label>
        Columns
        <input
          v-model="columnsText"
          type="text"
          inputmode="numeric"
          name="columns"
          autocomplete="off"
          :placeholder="String(suggestedColumns(valid.length))"
          :aria-invalid="Boolean(columnsError)"
          :aria-describedby="columnsError ? 'combine-columns-error' : undefined"
        >
      </label>
      <p v-if="columnsError" id="combine-columns-error" class="error" role="alert">{{ columnsError }}</p>
      <label>
        Cell ratio
        <select v-model="cellRatio" name="cell-ratio">
          <option value="square">Square</option>
          <option value="portrait">Portrait 3:4</option>
          <option value="landscape">Landscape 4:3</option>
          <option value="custom">Custom</option>
        </select>
      </label>
      <div v-if="cellRatio === 'custom'" class="field-row">
        <label>Ratio width<input v-model="customRatioW" type="text" name="ratio-width" inputmode="decimal" :aria-invalid="Boolean(ratioError)" :aria-describedby="ratioError ? 'combine-ratio-error' : undefined"></label>
        <label>Ratio height<input v-model="customRatioH" type="text" name="ratio-height" inputmode="decimal" :aria-invalid="Boolean(ratioError)" :aria-describedby="ratioError ? 'combine-ratio-error' : undefined"></label>
      </div>
      <p v-if="ratioError" id="combine-ratio-error" class="error" role="alert">{{ ratioError }}</p>
      <label>
        Last row
        <select v-model="incompleteRow" name="incomplete-row">
          <option value="center">Centre incomplete row</option>
          <option value="expand">Expand incomplete row</option>
        </select>
      </label>
    </template>
    <CombineLayoutSuggestions
      v-if="layout === 'collage'"
      :suggestions="suggestions"
      :selected-id="suggestionId"
      @select="suggestionId = $event"
    />
    <template v-if="showCanvas">
      <label>
        Canvas
        <select v-model="aspect" name="aspect">
          <option value="auto">Auto</option>
          <option value="1:1">1:1</option>
          <option value="4:5">4:5</option>
          <option value="3:4">3:4</option>
          <option value="16:9">16:9</option>
          <option value="9:16">9:16</option>
          <option value="custom">Custom</option>
        </select>
      </label>
      <div v-if="aspect === 'custom'" class="field-row">
        <label>Width (px)<input v-model="customCanvasW" type="text" name="canvas-width" inputmode="numeric" :aria-invalid="Boolean(canvasError)" :aria-describedby="canvasError ? 'combine-canvas-error' : undefined"></label>
        <label>Height (px)<input v-model="customCanvasH" type="text" name="canvas-height" inputmode="numeric" :aria-invalid="Boolean(canvasError)" :aria-describedby="canvasError ? 'combine-canvas-error' : undefined"></label>
      </div>
      <p v-if="canvasError" id="combine-canvas-error" class="error" role="alert">{{ canvasError }}</p>
    </template>
    <label>
      Gap (px)
      <input
        v-model="gapText"
        type="text"
        inputmode="numeric"
        name="gap"
        autocomplete="off"
        :aria-invalid="Boolean(gapError)"
        :aria-describedby="gapError ? 'gap-error' : undefined"
      >
    </label>
    <p v-if="gapError" id="gap-error" class="error" role="alert">{{ gapError }}</p>
    <label>
      Padding (px)
      <input
        v-model="paddingText"
        type="text"
        inputmode="numeric"
        name="padding"
        autocomplete="off"
        :aria-invalid="Boolean(paddingError)"
        :aria-describedby="paddingError ? 'padding-error' : undefined"
      >
    </label>
    <p v-if="paddingError" id="padding-error" class="error" role="alert">{{ paddingError }}</p>
    <CheckInput v-model="transparent" name="transparent" :disabled="format === 'jpeg'">Transparent background</CheckInput>
    <label>
      Background
      <input v-model="background" type="color" name="background" :disabled="alpha">
    </label>
    <details v-if="showCanvas" class="crop-advanced">
      <summary>Advanced appearance</summary>
      <label>
        Corner radius (px)
        <input v-model="cornerRadiusText" type="text" name="radius" inputmode="numeric" :aria-invalid="Boolean(radiusError)" :aria-describedby="radiusError ? 'combine-radius-error' : undefined">
      </label>
      <p v-if="radiusError" id="combine-radius-error" class="error" role="alert">{{ radiusError }}</p>
    </details>
    <CombineImageControls
      v-if="selectedItem && composition"
      :selected-name="selectedItem.file.name"
      :fit="selectedAdjust.fit"
      :zoom="selectedAdjust.zoom"
      :mode="interaction"
      :can-reset="selectedAdjust.zoom !== 1 || selectedAdjust.offsetX !== 0 || selectedAdjust.offsetY !== 0 || selectedAdjust.rotation !== 0 || selectedAdjust.fit !== defaultFit"
      @fit="setAdjust(selectedItem.id, { fit: $event }); defaultFit = layout === 'grid' || layout === 'collage' ? $event : defaultFit"
      @zoom="setAdjust(selectedItem.id, { zoom: $event })"
      @mode="interaction = $event"
      @rotate="setAdjust(selectedItem.id, { rotation: nextRotation(selectedAdjust.rotation, $event), offsetX: 0, offsetY: 0 })"
      @reset="resetImage"
      @apply-fit="applyFitAll"
    />
    <label>
      Save as
      <select v-model="format" name="fmt">
        <option v-if="support.png" value="png">PNG</option>
        <option v-if="support.jpeg" value="jpeg">JPG</option>
        <option v-if="support.webp" value="webp">WebP</option>
      </select>
    </label>
    <label v-if="format !== 'png'">
      Quality
      <output>{{ quality }}%</output>
      <input v-model.number="quality" type="range" name="quality" min="10" max="100" aria-label="Quality">
    </label>
    <p v-else class="soft">PNG is lossless. Quality does not apply.</p>
    <p v-if="layoutError" class="error" role="alert">{{ layoutError }}</p>
  </EditorChrome>
</template>
