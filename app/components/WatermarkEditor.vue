<script setup lang="ts">
import { ARCHIVE_NAMES, resolveDownloadNames } from '~/lib/batch-download'
import { formatByteSize } from '~/lib/byte-format'
import { limits } from '~/lib/image-math'
import {
  canvas2d,
  decodeImage,
  detectEncoderSupport,
  encodeRaster,
  ImageError,
  publicMessage,
  type StillFormat,
} from '~/lib/image-io'
import { IMAGE_COPY, mixedBatchMessage } from '~/lib/image-copy'
import { duplicateNameInfo, queueItemToListItem } from '~/lib/image-list'
import { withDecoded } from '~/lib/queue'
import {
  anchorFromBox,
  moveOverlay,
  scaleFromDrawWidth,
  type OverlayBox,
  type OverlayHandle,
} from '~/lib/overlay-geometry'
import {
  cleanupPaper,
  decodeOverlayFile,
  ensureOverlayFonts,
  layoutOverlay,
  paintPreparedOverlay,
  prepareRasterOverlay,
  prepareTextOverlay,
  releaseCanvas,
  renderSignatureStrokes,
  type OverlayStyle,
  type PreparedOverlay,
  type StrokePoint,
} from '~/lib/overlay-render'
import {
  POSITION_PRESETS,
  WATERMARK_COPY,
  WATERMARK_DEFAULTS,
  overlayActionLabel,
  overlayDownloadName,
  overlayIssue,
  watermarkCapacityMessage,
  type EditScope,
  type MarkMode,
  type OverlayTab,
  type PatternMode,
  type PositionPreset,
  type SignMode,
  type SignatureFontId,
  type TextAlign,
  type WatermarkFontId,
} from '~/lib/watermark'

interface Placement {
  anchorX: number
  anchorY: number
  scale: number
  rotation: number
  preset: PositionPreset
}

interface Snapshot {
  tab: OverlayTab
  markMode: MarkMode
  signMode: SignMode
  caption: string
  typed: string
  ink: string
  signInk: string
  opacity: number
  signOpacity: number
  margin: number
  thickness: number
  pattern: PatternMode
  patternRotation: number
  patternOpacity: number
  gapX: number
  gapY: number
  stagger: boolean
  format: StillFormat
  quality: number
  background: string
  cleanup: boolean
  paperTol: number
  bold: boolean
  italic: boolean
  align: TextAlign
  font: WatermarkFontId
  signFont: SignatureFontId
  outline: boolean
  outlineColor: string
  outlineWidth: number
  shadow: boolean
  shadowColor: string
  shadowBlur: number
  shadowOffset: number
  scope: EditScope
  shared: Placement
  overrides: Record<string, Placement>
}

const props = defineProps<{ incoming: File[] }>()
const emit = defineEmits<{ consumed: [] }>()
const warn = inject<(message: string) => void>('toolWarn', () => {})
const { job, state, message, clear, selected, run, stillCurrent } = useJob()
const chrome = ref<{ focusPicker: () => Promise<void> }>()
const { items, add, replace, remove, clear: clearQueue } = useImageQueue(20)
const { downloadBusy, downloadError, cancelArchive, downloadOutputs } = useBatchDownload()
const history = useOverlayHistory<Snapshot>(cloneSnapshot, sameSnapshot)
const workspace = ref<{ canvas?: HTMLCanvasElement; measure: () => void }>()
const tab = ref<OverlayTab>(WATERMARK_DEFAULTS.tab)
const markMode = ref<MarkMode>(WATERMARK_DEFAULTS.markMode)
const signMode = ref<SignMode>(WATERMARK_DEFAULTS.signMode)
const caption = ref(WATERMARK_DEFAULTS.caption)
const typed = ref(WATERMARK_DEFAULTS.typed)
const ink = ref(WATERMARK_DEFAULTS.ink)
const signInk = ref(WATERMARK_DEFAULTS.signInk)
const opacity = ref(WATERMARK_DEFAULTS.opacity)
const signOpacity = ref(WATERMARK_DEFAULTS.signOpacity)
const margin = ref(WATERMARK_DEFAULTS.margin)
const thickness = ref(WATERMARK_DEFAULTS.thickness)
const pattern = ref<PatternMode>(WATERMARK_DEFAULTS.pattern)
const patternRotation = ref(WATERMARK_DEFAULTS.patternRotation)
const patternOpacity = ref(WATERMARK_DEFAULTS.patternOpacity)
const gapX = ref(WATERMARK_DEFAULTS.gapX)
const gapY = ref(WATERMARK_DEFAULTS.gapY)
const stagger = ref(WATERMARK_DEFAULTS.stagger)
const format = ref<StillFormat>(WATERMARK_DEFAULTS.format)
const quality = ref(WATERMARK_DEFAULTS.quality)
const background = ref(WATERMARK_DEFAULTS.background)
const cleanup = ref(WATERMARK_DEFAULTS.cleanup)
const paperTol = ref(WATERMARK_DEFAULTS.paperTol)
const bold = ref(WATERMARK_DEFAULTS.bold)
const italic = ref(WATERMARK_DEFAULTS.italic)
const align = ref<TextAlign>(WATERMARK_DEFAULTS.align)
const font = ref<WatermarkFontId>(WATERMARK_DEFAULTS.font)
const signFont = ref<SignatureFontId>(WATERMARK_DEFAULTS.signFont)
const outline = ref(WATERMARK_DEFAULTS.outline)
const outlineColor = ref(WATERMARK_DEFAULTS.outlineColor)
const outlineWidth = ref(WATERMARK_DEFAULTS.outlineWidth)
const shadow = ref(WATERMARK_DEFAULTS.shadow)
const shadowColor = ref(WATERMARK_DEFAULTS.shadowColor)
const shadowBlur = ref(WATERMARK_DEFAULTS.shadowBlur)
const shadowOffset = ref(WATERMARK_DEFAULTS.shadowOffset)
const scope = ref<EditScope>(WATERMARK_DEFAULTS.scope)
const shared = reactive<Placement>({
  anchorX: WATERMARK_DEFAULTS.anchorX,
  anchorY: WATERMARK_DEFAULTS.anchorY,
  scale: WATERMARK_DEFAULTS.scale,
  rotation: WATERMARK_DEFAULTS.rotation,
  preset: WATERMARK_DEFAULTS.preset,
})
const overrides = ref<Record<string, Placement>>({})
const logoFile = shallowRef<File>()
const signatureFile = shallowRef<File>()
const logoCanvas = shallowRef<HTMLCanvasElement>()
const signatureCanvas = shallowRef<HTMLCanvasElement>()
const cleanedCanvas = shallowRef<HTMLCanvasElement>()
const logoUrl = ref('')
const signatureUrl = ref('')
const strokes = ref<StrokePoint[][]>([])
const overlayLoading = ref(false)
const overlayError = ref('')
const selectedId = ref('')
const overlaySelected = ref(true)
const results = ref<{ id: string; name: string; blob: Blob; format: StillFormat }[]>([])
const processingId = ref('')
const stale = ref(false)
const resetting = ref(false)
const support = ref({ jpeg: true, png: true, webp: true })
const previewBox = ref<OverlayBox | null>(null)
const previewPadding = ref(0)
const cleanupPreview = ref<HTMLCanvasElement>()
const loadingSources = ref(false)
let previewSource: { id: string; canvas: HTMLCanvasElement } | undefined
let previewDecode: AbortController | undefined
let overlayDecode: AbortController | undefined
let sampleFetch: AbortController | undefined
let previewFrame = 0
let sliderSnapshot: Snapshot | undefined
let interactionSnapshot: Snapshot | undefined
let paintToken = 0

const loaded = computed(() => items.value.length > 0 && state.value !== 'idle')
const current = computed(() => items.value.find((item) => item.id === selectedId.value) || items.value[0])
const validItems = computed(() => items.value.filter((item) => !item.error))
const currentPlacement = computed(() => placementFor(selectedId.value))
const repeated = computed(() => tab.value === 'watermark' && pattern.value === 'repeated')
const activeInk = computed(() => (tab.value === 'sign' ? signInk.value : ink.value))
const activeOpacity = computed(() => (tab.value === 'sign' ? signOpacity.value : repeated.value ? patternOpacity.value : opacity.value))
const issue = computed(() => {
  if (!repeated.value && validItems.value.some(({ id }) => {
    const { rotation } = placementFor(id)
    return !Number.isFinite(rotation) || Math.abs(rotation) > 180
  })) return WATERMARK_COPY.invalidSettings
  return overlayIssue({
    tab: tab.value,
    markMode: markMode.value,
    signMode: signMode.value,
    caption: caption.value,
    typed: typed.value,
    hasLogo: Boolean(logoFile.value && logoCanvas.value),
    hasSignatureImage: Boolean(signatureFile.value && signatureCanvas.value && (!cleanup.value || cleanedCanvas.value)),
    hasStrokes: strokes.value.length > 0,
    validImages: validItems.value.length,
    overlayLoading: overlayLoading.value,
    overlayError: overlayError.value,
    scale: currentPlacement.value.scale,
    margin: margin.value,
    rotation: repeated.value ? patternRotation.value : currentPlacement.value.rotation,
    opacity: activeOpacity.value,
  })
})
const downloadDisabled = computed(
  () => Boolean(issue.value) || loadingSources.value || state.value === 'processing' || downloadBusy.value,
)
const primaryLabel = computed(() => {
  if (downloadBusy.value) return 'Preparing download…'
  if (results.value.length > 1) return 'Download all (' + results.value.length + ')'
  return 'Download'
})
const summary = computed(() => {
  const item = current.value
  if (!item) return ''
  return (items.value.length > 1 ? items.value.length + ' images' : '') + (item.width ? (items.value.length > 1 ? ' · ' : '') + item.width + ' × ' + item.height + ' px' : '')
})
const downloadNames = computed(() => {
  const names = resolveDownloadNames(validItems.value.map((item) => overlayDownloadName(item.file.name, tab.value, format.value)))
  const map: Record<string, string> = {}
  validItems.value.forEach((item, index) => {
    map[item.id] = names[index]!
  })
  return map
})
const listItems = computed(() =>
  items.value.map((item) => {
    const row = results.value.find((result) => result.id === item.id)
    const details = row ? `${item.width} × ${item.height} px · ${row.format.toUpperCase()} · ${formatByteSize(row.blob.size)}` : ''
    return queueItemToListItem(item, {
      status: processingId.value === item.id ? 'processing' : row ? 'success' : undefined,
      meta: [details, overrides.value[item.id] && 'Custom placement'].filter(Boolean).join(' · '),
      error: item.error,
    })
  }),
)
function downloadLabel(id: string) {
  const info = duplicateNameInfo(items.value.map((item) => item.file.name), items.value.findIndex((item) => item.id === id))
  return overlayActionLabel('Download', downloadNames.value[id] || '', info.occurrence, info.duplicate)
}
const imageSize = computed(() => ({ w: current.value?.width || 1, h: current.value?.height || 1 }))

function clonePlacement(value: Placement): Placement {
  return { ...value }
}
function cloneSnapshot(value: Snapshot): Snapshot {
  return {
    ...value,
    shared: clonePlacement(value.shared),
    overrides: Object.fromEntries(Object.entries(value.overrides).map(([id, placement]) => [id, clonePlacement(placement)])),
  }
}
function sameSnapshot(a: Snapshot, b: Snapshot) {
  return JSON.stringify(a) === JSON.stringify(b)
}
function snapshot(): Snapshot {
  return {
    tab: tab.value,
    markMode: markMode.value,
    signMode: signMode.value,
    caption: caption.value,
    typed: typed.value,
    ink: ink.value,
    signInk: signInk.value,
    opacity: opacity.value,
    signOpacity: signOpacity.value,
    margin: margin.value,
    thickness: thickness.value,
    pattern: pattern.value,
    patternRotation: patternRotation.value,
    patternOpacity: patternOpacity.value,
    gapX: gapX.value,
    gapY: gapY.value,
    stagger: stagger.value,
    format: format.value,
    quality: quality.value,
    background: background.value,
    cleanup: cleanup.value,
    paperTol: paperTol.value,
    bold: bold.value,
    italic: italic.value,
    align: align.value,
    font: font.value,
    signFont: signFont.value,
    outline: outline.value,
    outlineColor: outlineColor.value,
    outlineWidth: outlineWidth.value,
    shadow: shadow.value,
    shadowColor: shadowColor.value,
    shadowBlur: shadowBlur.value,
    shadowOffset: shadowOffset.value,
    scope: scope.value,
    shared: clonePlacement(shared),
    overrides: Object.fromEntries(Object.entries(overrides.value).map(([id, placement]) => [id, clonePlacement(placement)])),
  }
}
function applySnapshot(value: Snapshot) {
  resetting.value = true
  tab.value = value.tab
  markMode.value = value.markMode
  signMode.value = value.signMode
  caption.value = value.caption
  typed.value = value.typed
  ink.value = value.ink
  signInk.value = value.signInk
  opacity.value = value.opacity
  signOpacity.value = value.signOpacity
  margin.value = value.margin
  thickness.value = value.thickness
  pattern.value = value.pattern
  patternRotation.value = value.patternRotation
  patternOpacity.value = value.patternOpacity
  gapX.value = value.gapX
  gapY.value = value.gapY
  stagger.value = value.stagger
  format.value = value.format
  quality.value = value.quality
  background.value = value.background
  cleanup.value = value.cleanup
  paperTol.value = value.paperTol
  bold.value = value.bold
  italic.value = value.italic
  align.value = value.align
  font.value = value.font
  signFont.value = value.signFont
  outline.value = value.outline
  outlineColor.value = value.outlineColor
  outlineWidth.value = value.outlineWidth
  shadow.value = value.shadow
  shadowColor.value = value.shadowColor
  shadowBlur.value = value.shadowBlur
  shadowOffset.value = value.shadowOffset
  scope.value = value.scope
  Object.assign(shared, value.shared)
  overrides.value = Object.fromEntries(Object.entries(value.overrides)
    .filter(([id]) => items.value.some((item) => item.id === id))
    .map(([id, placement]) => [id, clonePlacement(placement)]))
  nextTick(() => {
    resetting.value = false
  })
}
function placementFor(id: string): Placement {
  return overrides.value[id] || shared
}
function writePlacement(next: Placement) {
  if (scope.value === 'current' && selectedId.value && items.value.length > 1) {
    overrides.value = { ...overrides.value, [selectedId.value]: clonePlacement(next) }
    return
  }
  Object.assign(shared, next)
  if (Object.keys(overrides.value).length) overrides.value = {}
}
function beginSlider(event: PointerEvent) {
  if (event.target instanceof HTMLInputElement && event.target.type === 'range') sliderSnapshot = snapshot()
}
function endSlider() {
  if (!sliderSnapshot) return
  history.record(sliderSnapshot, snapshot())
  sliderSnapshot = undefined
}

function styleFor(id: string): OverlayStyle {
  const placement = placementFor(id)
  return {
    tab: tab.value,
    markMode: markMode.value,
    signMode: signMode.value,
    pattern: tab.value === 'watermark' ? pattern.value : 'single',
    caption: caption.value,
    typed: typed.value,
    ink: activeInk.value,
    opacity: activeOpacity.value,
    scale: placement.scale,
    margin: margin.value,
    rotation: placement.rotation,
    anchorX: placement.anchorX,
    anchorY: placement.anchorY,
    bold: bold.value,
    italic: italic.value,
    align: align.value,
    font: font.value,
    signFont: signFont.value,
    outline: outline.value,
    outlineColor: outlineColor.value,
    outlineWidth: outlineWidth.value,
    shadow: shadow.value,
    shadowColor: shadowColor.value,
    shadowBlur: shadowBlur.value,
    shadowOffset: shadowOffset.value,
    gapX: gapX.value,
    gapY: gapY.value,
    stagger: stagger.value,
    patternRotation: patternRotation.value,
    patternOpacity: patternOpacity.value,
  }
}

function revokeUrl(url: string) {
  if (url) URL.revokeObjectURL(url)
}
function clearLogo() {
  releaseCanvas(logoCanvas.value)
  logoCanvas.value = undefined
  logoFile.value = undefined
  revokeUrl(logoUrl.value)
  logoUrl.value = ''
}
function clearSignatureImage() {
  releaseCanvas(cleanupPreview.value)
  releaseCanvas(signatureCanvas.value)
  releaseCanvas(cleanedCanvas.value)
  signatureCanvas.value = undefined
  cleanedCanvas.value = undefined
  signatureFile.value = undefined
  revokeUrl(signatureUrl.value)
  signatureUrl.value = ''
}
function clearSources() {
  paintToken++
  cancelAnimationFrame(previewFrame)
  previewDecode?.abort()
  releaseCanvas(previewSource?.canvas)
  previewSource = undefined
  previewBox.value = null
}

function prepareOverlay(style: OverlayStyle): PreparedOverlay {
  if (style.tab === 'watermark' ? style.markMode === 'text' : style.signMode === 'type') return prepareTextOverlay(style)
  if (style.tab === 'sign' && style.signMode === 'draw') {
    return prepareRasterOverlay(renderSignatureStrokes(strokes.value, style.ink, thickness.value))
  }
  const source = style.tab === 'watermark' ? logoCanvas.value : cleanup.value ? cleanedCanvas.value : signatureCanvas.value
  if (!source) throw new ImageError(WATERMARK_COPY.overlayInvalid)
  return prepareRasterOverlay(source)
}

function paint(target: HTMLCanvasElement, source: CanvasImageSource, style: OverlayStyle, preview: boolean) {
  // Layout and pointer interaction always use original image pixels.
  const size = preview ? imageSize.value : { w: target.width, h: target.height }
  const ctx = target.getContext('2d')
  if (!ctx) throw new ImageError('Could not draw the image.')
  ctx.setTransform(target.width / size.w, 0, 0, target.height / size.h, 0, 0)
  if (format.value === 'jpeg') {
    ctx.fillStyle = background.value
    ctx.fillRect(0, 0, size.w, size.h)
  } else {
    ctx.clearRect(0, 0, size.w, size.h)
  }
  ctx.drawImage(source, 0, 0, size.w, size.h)
  if (issue.value) {
    if (!preview) throw new ImageError(issue.value)
    previewBox.value = null
    return
  }
  const prepared = prepareOverlay(style)
  try {
    paintPreparedOverlay(ctx, size, prepared, style)
    if (preview) {
      const box = layoutOverlay(size, prepared, style)
      previewBox.value = repeated.value ? null : box
      previewPadding.value = prepared.padding * box.drawW / prepared.content.w
    }
  } finally {
    if (style.tab === 'sign' && style.signMode === 'draw' && prepared.raster instanceof HTMLCanvasElement) {
      releaseCanvas(prepared.raster)
    }
  }
}

function refresh() {
  cancelAnimationFrame(previewFrame)
  const token = ++paintToken
  if (loaded.value) previewFrame = requestAnimationFrame(() => void drawPreview(token))
}

async function drawPreview(token: number) {
  const canvas = workspace.value?.canvas
  const item = current.value
  if (!canvas || !item || item.error || token !== paintToken) return
  const style = styleFor(item.id)
  try {
    if (previewSource?.id !== item.id) {
      previewDecode?.abort()
      previewDecode = new AbortController()
      const { bitmap, width, height } = await decodeImage(item.file, previewDecode.signal)
      try {
        if (token !== paintToken) return
        const ratio = Math.min(1, 1400 / Math.max(width, height))
        const scaled = canvas2d(Math.max(1, Math.round(width * ratio)), Math.max(1, Math.round(height * ratio)))
        scaled.getContext('2d')!.drawImage(bitmap, 0, 0, scaled.width, scaled.height)
        previewSource = { id: item.id, canvas: scaled }
      } finally {
        bitmap.close()
      }
    }
    if (!issue.value) await ensureOverlayFonts(style)
    if (token !== paintToken) return
    const source = previewSource.canvas
    if (canvas.width !== source.width) canvas.width = source.width
    if (canvas.height !== source.height) canvas.height = source.height
    paint(canvas, source, style, true)
    workspace.value?.measure()
  } catch (error) {
    if (token !== paintToken) return
    overlayError.value = publicMessage(error)
  }
}

function invalidateResults() {
  const hadResult = results.value.length > 0
  results.value = []
  stale.value = true
  downloadError.value = ''
  cancelArchive()
  if (state.value === 'processing') job.cancel()
  if (loaded.value) {
    selected()
    processingId.value = ''
  }
  if (hadResult && !issue.value) message.value = WATERMARK_COPY.settingsChanged
}

async function load(files: File[], append = false) {
  if (!files.length || loadingSources.value) return
  sampleFetch?.abort()
  if (append) {
    const capacity = watermarkCapacityMessage(items.value.length, files.length)
    if (capacity) {
      warn(capacity)
      return
    }
  }
  const totalBytes = [...validItems.value.map(item => item.file), ...files]
    .reduce((total, file) => total + (file.size <= limits.bytes ? file.size : 0), 0)
  if (totalBytes > limits.batchBytes) {
    warn(IMAGE_COPY.batchSize)
    return
  }
  const keepId = selectedId.value
  loadingSources.value = true
  const id = job.start()
  if (state.value === 'processing') selected()
  try {
    const added = append ? await add(files, job.signal) : await replace(files, job.signal, true)
    if (!stillCurrent(id)) {
      for (const item of added) remove(item.id)
      return
    }
    if (!append) clearSources()
    invalidateResults()
    const first = validItems.value.find((item) => item.id === keepId) || validItems.value[0] || items.value[0]
    selectedId.value = first?.id || ''
    selected()
    const notice = mixedBatchMessage(added)
    if (notice) warn(notice)
  } catch (error) {
    if (!stillCurrent(id)) return
    warn(publicMessage(error))
  } finally {
    if (stillCurrent(id)) loadingSources.value = false
  }
}

async function sample() {
  sampleFetch?.abort()
  sampleFetch = new AbortController()
  const { signal } = sampleFetch
  try {
    const response = await fetch('/assets/print-0.webp', { signal })
    if (!response.ok) throw new Error('sample')
    const photo = await response.blob()
    signal.throwIfAborted()
    await load([new File([photo], 'Alps.webp', { type: photo.type || 'image/webp' })], items.value.length > 0)
  } catch {
    if (!signal.aborted) warn('Could not load the sample. Choose a file from your device.')
  }
}

function restoreDefaults() {
  applySnapshot({
    ...WATERMARK_DEFAULTS,
    format: support.value[WATERMARK_DEFAULTS.format] ? WATERMARK_DEFAULTS.format : 'png',
    shared: {
      anchorX: WATERMARK_DEFAULTS.anchorX,
      anchorY: WATERMARK_DEFAULTS.anchorY,
      scale: WATERMARK_DEFAULTS.scale,
      rotation: WATERMARK_DEFAULTS.rotation,
      preset: WATERMARK_DEFAULTS.preset,
    },
    overrides: {},
  })
}

function reset(restoreFocus = true) {
  resetting.value = true
  sampleFetch?.abort()
  overlayDecode?.abort()
  loadingSources.value = false
  sliderSnapshot = undefined
  interactionSnapshot = undefined
  processingId.value = ''
  releaseCanvas(cleanupPreview.value)
  cancelArchive()
  clearSources()
  clearQueue()
  clearLogo()
  clearSignatureImage()
  strokes.value = []
  overlayError.value = ''
  overlayLoading.value = false
  selectedId.value = ''
  results.value = []
  downloadError.value = ''
  stale.value = false
  previewBox.value = null
  overlaySelected.value = true
  history.clear()
  restoreDefaults()
  clear()
  const canvas = workspace.value?.canvas
  if (canvas) {
    canvas.width = 0
    canvas.height = 0
  }
  nextTick(() => {
    resetting.value = false
    if (restoreFocus) void chrome.value?.focusPicker()
  })
}

async function loadOverlay(file: File, kind: 'logo' | 'signature') {
  overlayDecode?.abort()
  overlayDecode = new AbortController()
  const { signal } = overlayDecode
  overlayLoading.value = true
  overlayError.value = ''
  invalidateResults()
  refresh()
  try {
    const canvas = await decodeOverlayFile(file, signal)
    if (signal.aborted) {
      releaseCanvas(canvas)
      return
    }
    if (kind === 'logo') {
      clearLogo()
      logoFile.value = file
      logoCanvas.value = canvas
      logoUrl.value = URL.createObjectURL(file)
    } else {
      clearSignatureImage()
      signatureFile.value = file
      signatureCanvas.value = canvas
      signatureUrl.value = URL.createObjectURL(file)
      refreshCleanup()
    }
  } catch (error) {
    if (signal.aborted) return
    overlayError.value = publicMessage(error) || WATERMARK_COPY.overlayInvalid
    warn(overlayError.value)
  } finally {
    if (!signal.aborted) {
      overlayLoading.value = false
      refresh()
    }
  }
}

function refreshCleanup() {
  overlayError.value = ''
  releaseCanvas(cleanupPreview.value)
  releaseCanvas(cleanedCanvas.value)
  cleanedCanvas.value = undefined
  if (!cleanup.value || !signatureCanvas.value) return
  try {
    cleanedCanvas.value = cleanupPaper(signatureCanvas.value, paperTol.value)
    overlayError.value = ''
    nextTick(() => {
      const canvas = cleanupPreview.value
      const source = cleanedCanvas.value
      if (!canvas || !source) return
      canvas.width = source.width
      canvas.height = source.height
      canvas.getContext('2d')?.drawImage(source, 0, 0)
    })
  } catch (error) {
    overlayError.value = publicMessage(error)
  }
}

function onLogo(event: Event) {
  const file = (event.target as HTMLInputElement).files?.[0]
  ;(event.target as HTMLInputElement).value = ''
  if (file) void loadOverlay(file, tab.value === 'sign' ? 'signature' : 'logo')
}

function removeAsset() {
  overlayDecode?.abort()
  overlayLoading.value = false
  overlayError.value = ''
  if (tab.value === 'sign') clearSignatureImage()
  else clearLogo()
  invalidateResults()
  refresh()
}

function applyPreset(id: Exclude<PositionPreset, 'custom'>) {
  const preset = POSITION_PRESETS.find((entry) => entry.id === id)
  if (!preset) return
  writePlacement({ ...currentPlacement.value, anchorX: preset.x, anchorY: preset.y, preset: id })
  overlaySelected.value = true
}

function onOverlayChange(box: OverlayBox, handle: OverlayHandle) {
  const target = imageSize.value
  const anchor = anchorFromBox(target, box, margin.value / 100)
  writePlacement({
    anchorX: anchor.x,
    anchorY: anchor.y,
    scale: handle === 'move' || handle === 'rotate' ? currentPlacement.value.scale : scaleFromDrawWidth(target.w, box.drawW),
    rotation: Math.round(box.rotation),
    preset: 'custom',
  })
  previewBox.value = box
}

function onOverlayCommit() {
  if (interactionSnapshot) history.record(interactionSnapshot, snapshot())
  interactionSnapshot = undefined
}

function onOverlayCancel() {
  if (interactionSnapshot) applySnapshot(interactionSnapshot)
  interactionSnapshot = undefined
  refresh()
}

function onOverlaySelect(value: boolean) {
  overlaySelected.value = value
  if (value) interactionSnapshot = snapshot()
}

function onNudge(dx: number, dy: number) {
  const box = previewBox.value
  if (!box) return
  const next = moveOverlay(imageSize.value, box, dx, dy, margin.value / 100, previewPadding.value)
  onOverlayChange(next, 'move')
}

function undo() {
  const previous = history.undo(snapshot())
  if (previous) applySnapshot(previous)
}
function redo() {
  const next = history.redo(snapshot())
  if (next) applySnapshot(next)
}

async function download() {
  if (downloadDisabled.value) {
    message.value = issue.value
    return
  }
  if (results.value.length && !downloadBusy.value && state.value === 'results' && !stale.value) {
    try {
      if (results.value.length > 1) message.value = 'Preparing download…'
      const exported = await downloadOutputs(
        results.value.map((row) => ({ blob: row.blob, name: downloadNames.value[row.id] || overlayDownloadName(row.name, tab.value, format.value) })),
        ARCHIVE_NAMES.watermarked,
      )
      if (exported) message.value = exported.count + (exported.count === 1 ? ' file' : ' files') + ' downloaded'
    } catch {
      message.value = downloadError.value || IMAGE_COPY.export
    }
    return
  }
  await run(async ({ id, signal }) => {
    const rows: { id: string; name: string; blob: Blob; format: StillFormat }[] = []
    for (const item of validItems.value) {
      if (!stillCurrent(id)) return
      processingId.value = item.id
      const style = styleFor(item.id)
      try {
        await ensureOverlayFonts(style)
        signal.throwIfAborted()
        const blob = await withDecoded(item.file, async ({ bitmap, width, height }) => {
          signal.throwIfAborted()
          const canvas = canvas2d(width, height)
          try {
            paint(canvas, bitmap, style, false)
            return await encodeRaster(canvas, format.value, format.value === 'png' ? 1 : quality.value / 100)
          } finally {
            releaseCanvas(canvas)
          }
        }, signal)
        signal.throwIfAborted()
        rows.push({ id: item.id, name: item.file.name, blob, format: format.value })
      } finally {
        if (stillCurrent(id)) processingId.value = ''
      }
    }
    if (!stillCurrent(id)) return
    processingId.value = ''
    results.value = rows
    stale.value = false
    if (!rows.length) throw new ImageError(IMAGE_COPY.export)
    if (rows.length > 1) message.value = 'Preparing download…'
    const exported = await downloadOutputs(
      rows.map((row) => ({ blob: row.blob, name: downloadNames.value[row.id] || overlayDownloadName(row.name, tab.value, format.value) })),
      ARCHIVE_NAMES.watermarked,
    )
    if (!exported || !stillCurrent(id)) return
    message.value = rows.length + ' ready · ' + format.value.toUpperCase()
  })
}

function removeImage(id: string) {
  const remaining = items.value.filter((item) => item.id !== id)
  remove(id)
  overrides.value = Object.fromEntries(Object.entries(overrides.value).filter(([key]) => key !== id))
  invalidateResults()
  if (!remaining.length) {
    reset()
    return
  }
  if (selectedId.value === id) selectedId.value = remaining.find((item) => !item.error)?.id || remaining[0]!.id
  if (remaining.length === 1) {
    Object.assign(shared, placementFor(selectedId.value))
    overrides.value = {}
    scope.value = 'all'
  }
}

function onWindowKey(event: KeyboardEvent) {
  const target = event.target as HTMLElement | null
  if (!loaded.value || interactionSnapshot || target?.closest('input, textarea, select, [contenteditable], .signature-pad')) return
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
watch(snapshot, (next, prev) => {
  if (!loaded.value || sameSnapshot(next, prev)) return
  if (!resetting.value && !interactionSnapshot && !sliderSnapshot) history.record(prev, next)
  if (next.tab !== prev.tab || next.markMode !== prev.markMode || next.signMode !== prev.signMode) {
    overlayDecode?.abort()
    overlayLoading.value = false
    overlaySelected.value = true
  }
  if (next.tab !== 'sign' || next.signMode !== 'upload' || !next.cleanup || cleanedCanvas.value) overlayError.value = ''
  if (next.tab === 'sign' && next.signMode === 'upload' &&
    (next.cleanup !== prev.cleanup || next.paperTol !== prev.paperTol || next.tab !== prev.tab || next.signMode !== prev.signMode)) {
    refreshCleanup()
  }
  invalidateResults()
  refresh()
})
watch(strokes, () => {
  if (loaded.value) invalidateResults()
})
watch(selectedId, () => {
  clearSources()
  overlaySelected.value = true
  if (loaded.value) refresh()
})
onMounted(async () => {
  window.addEventListener('keydown', onWindowKey)
  window.addEventListener('pointerup', endSlider)
  window.addEventListener('pointercancel', endSlider)
  support.value = await detectEncoderSupport()
  if (!support.value[format.value]) format.value = support.value.png ? 'png' : 'jpeg'
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onWindowKey)
  window.removeEventListener('pointerup', endSlider)
  window.removeEventListener('pointercancel', endSlider)
  reset(false)
})
</script>
<template>
  <EditorChrome
    ref="chrome"
    multiple
    :loaded="loaded"
    :summary="summary"
    :status="(loaded && issue) || message"
    :status-error="state === 'error' || Boolean(downloadError) || Boolean(issue && loaded)"
    :busy="state === 'processing' || downloadBusy"
    :download-disabled="downloadDisabled"
    :primary-label="primaryLabel"
    @sample="sample"
    @reset="reset"
    @submit="download"
  >
    <template #preview>
      <div class="crop-preview overlay-preview">
        <div class="crop-toolbar" role="toolbar" aria-label="Watermark history">
          <button type="button" class="crop-tool" aria-label="Undo" title="Undo" :disabled="!history.canUndo.value" @click="undo">
            <SiteIcon name="undo" />
          </button>
          <button type="button" class="crop-tool" aria-label="Redo" title="Redo" :disabled="!history.canRedo.value" @click="redo">
            <SiteIcon name="redo" />
          </button>
        </div>
        <OverlayWorkspace
          ref="workspace"
          :image="imageSize"
          :box="previewBox"
          :selected="overlaySelected"
          :interactive="!repeated && !issue"
          :repeated="repeated"
          :margin="margin / 100"
          :padding="previewPadding"
          @change="onOverlayChange"
          @commit="onOverlayCommit"
          @cancel="onOverlayCancel"
          @select="onOverlaySelect"
          @nudge="onNudge"
        />
        <p v-if="previewBox && !repeated && !issue" class="soft crop-help">Drag the watermark to move it. Use a corner to resize it or the top handle to rotate it.</p>
      </div>
    </template>
    <template #queue-actions>
      <button v-if="items.length < 20" class="image-list-add" type="button" data-pick="tool" :disabled="loadingSources">
        <SiteIcon name="plus" />
        Add images
      </button>
      <span v-else class="soft">You can add up to 20 images.</span>
    </template>
    <template #queue>
      <ImageList
        :items="listItems"
        :active-id="selectedId"
        :disabled="loadingSources || state === 'processing' || downloadBusy"
        numbered
        removable
        item-noun="image"
        :name-in-label="false"
        @select="validItems.some(item => item.id === $event) && (selectedId = $event)"
        @remove="removeImage"
      >
        <template #result="{ item }">
          <div v-if="results.find((row) => row.id === item.id)" class="result">
            <div class="result-actions">
              <button
                type="button"
                class="text-btn"
                :aria-label="downloadLabel(item.id)"
                @click="downloadOutputs([{ blob: results.find((row) => row.id === item.id)!.blob, name: downloadNames[item.id]! }], ARCHIVE_NAMES.watermarked)"
              >
                Download
              </button>
            </div>
          </div>
        </template>
        <template #after>
          <p v-if="downloadError" class="error" role="alert">{{ downloadError }}</p>
        </template>
      </ImageList>
    </template>

    <div class="overlay-settings" @pointerdown.capture="beginSlider">
      <div class="overlay-segment" role="group" aria-label="Tool mode">
        <button type="button" class="secondary" :aria-pressed="tab === 'watermark'" @click="tab = 'watermark'">Watermark</button>
        <button type="button" class="secondary" :aria-pressed="tab === 'sign'" @click="tab = 'sign'">Sign</button>
      </div>

      <template v-if="tab === 'watermark'">
        <div class="overlay-segment" role="group" aria-label="Watermark source">
          <button type="button" class="secondary" :aria-pressed="markMode === 'text'" @click="markMode = 'text'">Text</button>
          <button type="button" class="secondary" :aria-pressed="markMode === 'logo'" @click="markMode = 'logo'">Logo</button>
        </div>
        <WatermarkTextControls
          v-if="markMode === 'text'"
          v-model:caption="caption"
          v-model:font="font"
          v-model:bold="bold"
          v-model:italic="italic"
          v-model:align="align"
          v-model:ink="ink"
        />
        <div v-else class="overlay-asset">
          <label class="overlay-upload">
            {{ logoFile ? 'Replace logo' : 'Logo' }}
            <input type="file" accept="image/png,image/jpeg,image/webp" @change="onLogo">
          </label>
          <div v-if="logoFile" class="overlay-asset-card">
            <img v-if="logoUrl" :src="logoUrl" alt="">
            <div>
              <p>{{ logoFile.name }}</p>
              <button type="button" class="text-btn" @click="removeAsset">Remove logo</button>
            </div>
          </div>
        </div>
        <WatermarkPatternControls
          v-model:pattern="pattern"
          v-model:gap-x="gapX"
          v-model:gap-y="gapY"
          v-model:stagger="stagger"
          v-model:rotation="patternRotation"
        />
      </template>

      <template v-else>
        <p class="soft">Add a visual signature to images you are authorized to sign. This does not create a cryptographically verified digital signature.</p>
        <label>Signature source
          <select v-model="signMode" name="signMode">
            <option value="draw">Draw signature</option>
            <option value="upload">Signature or logo file</option>
            <option value="type">Type signature</option>
          </select>
        </label>
        <SignaturePad v-if="signMode === 'draw'" v-model="strokes" :ink="signInk" :thickness="thickness" @change="refresh" />
        <label v-if="signMode === 'draw'">Stroke size <output>{{ thickness }}</output>
          <input v-model.number="thickness" type="range" min="1" max="24" aria-label="Stroke size">
        </label>
        <template v-if="signMode === 'type'">
          <label>Typed signature<input v-model="typed" name="typed" maxlength="80"></label>
          <SignatureFontSelector v-model="signFont" :text="typed" :ink="signInk" />
        </template>
        <div v-if="signMode === 'upload'" class="overlay-asset">
          <label class="overlay-upload">
            {{ signatureFile ? 'Replace signature' : 'Signature' }}
            <input type="file" accept="image/png,image/jpeg,image/webp" @change="onLogo">
          </label>
          <div v-if="signatureFile" class="overlay-asset-card">
            <img v-if="signatureUrl" :src="signatureUrl" alt="">
            <div>
              <p>{{ signatureFile.name }}</p>
              <button type="button" class="text-btn" @click="removeAsset">Remove signature</button>
            </div>
          </div>
          <CheckInput v-model="cleanup" name="cleanup">Remove paper background</CheckInput>
          <label v-if="cleanup">Paper tolerance <output>{{ paperTol }}%</output>
            <input v-model.number="paperTol" type="range" min="0" max="60" aria-label="Paper tolerance">
          </label>
          <p v-if="cleanup" class="soft">{{ WATERMARK_COPY.paleCleanup }}</p>
          <canvas v-if="cleanup && cleanedCanvas" ref="cleanupPreview" class="overlay-cleanup-preview" aria-label="Cleanup preview" />
        </div>
        <label v-if="signMode !== 'upload'">Ink colour<input v-model="signInk" type="color" name="signInk"></label>
      </template>

      <label>Size <output>{{ Math.round(currentPlacement.scale) }}%</output>
        <input
          :value="currentPlacement.scale"
          type="range"
          min="5"
          max="90"
          aria-label="Size"
          @input="writePlacement({ ...currentPlacement, scale: Number(($event.target as HTMLInputElement).value) })"
        >
      </label>
      <label>Opacity <output>{{ tab === 'sign' ? signOpacity : repeated ? patternOpacity : opacity }}%</output>
        <input
          v-if="tab === 'sign'"
          v-model.number="signOpacity"
          type="range"
          min="0"
          max="100"
          aria-label="Opacity"
        >
        <input
          v-else-if="repeated"
          v-model.number="patternOpacity"
          type="range"
          min="0"
          max="100"
          aria-label="Opacity"
        >
        <input
          v-else
          v-model.number="opacity"
          type="range"
          min="0"
          max="100"
          aria-label="Opacity"
        >
      </label>
      <p v-if="activeOpacity === 0" class="soft">{{ WATERMARK_COPY.invisible }}</p>

      <template v-if="!repeated">
        <OverlayPositionSelector :model-value="currentPlacement.preset" @pick="applyPreset" />
        <label>Margin <output>{{ margin }}%</output>
          <input v-model.number="margin" type="range" min="0" max="20" aria-label="Margin">
        </label>
        <label>Rotation <output>{{ currentPlacement.rotation }}°</output>
          <input
            :value="currentPlacement.rotation"
            type="range"
            min="-180"
            max="180"
            aria-label="Rotation"
            @input="writePlacement({ ...currentPlacement, rotation: Number(($event.target as HTMLInputElement).value) })"
          >
        </label>
        <label>Rotation degrees
          <input
            :value="currentPlacement.rotation"
            type="number"
            min="-180"
            max="180"
            name="rotation"
            @input="writePlacement({ ...currentPlacement, rotation: ($event.target as HTMLInputElement).valueAsNumber })"
          >
        </label>
        <button type="button" class="text-btn" @click="writePlacement({ ...currentPlacement, rotation: 0 })">Reset rotation</button>
        <details class="crop-advanced">
          <summary>Advanced position</summary>
          <label>Horizontal position
            <input
              :value="currentPlacement.anchorX"
              type="range"
              min="0"
              max="1"
              step="0.01"
              aria-label="Horizontal position"
              @input="writePlacement({ ...currentPlacement, anchorX: Number(($event.target as HTMLInputElement).value), preset: 'custom' })"
            >
          </label>
          <label>Vertical position
            <input
              :value="currentPlacement.anchorY"
              type="range"
              min="0"
              max="1"
              step="0.01"
              aria-label="Vertical position"
              @input="writePlacement({ ...currentPlacement, anchorY: Number(($event.target as HTMLInputElement).value), preset: 'custom' })"
            >
          </label>
        </details>
      </template>

      <div v-if="items.length > 1" class="overlay-scope">
        <p class="soft">Editing scope</p>
        <RadioInput v-model="scope" name="scope" value="all">Apply to all images</RadioInput>
        <RadioInput v-model="scope" name="scope" value="current">Adjust current image only</RadioInput>
        <button v-if="selectedId && overrides[selectedId]" type="button" class="text-btn" @click="overrides = Object.fromEntries(Object.entries(overrides).filter(([id]) => id !== selectedId))">Reset this image placement</button>
        <button type="button" class="text-btn" @click="Object.assign(shared, currentPlacement); overrides = {}">Apply current placement to all images</button>
      </div>

      <details v-if="tab === 'watermark' && markMode === 'text'" class="crop-advanced">
        <summary>Appearance</summary>
        <CheckInput v-model="outline" name="outline">Outline</CheckInput>
        <label v-if="outline">Outline colour<input v-model="outlineColor" type="color" name="outlineColor"></label>
        <label v-if="outline">Outline thickness <output>{{ outlineWidth }}</output>
          <input v-model.number="outlineWidth" type="range" min="2" max="24" aria-label="Outline thickness">
        </label>
        <CheckInput v-model="shadow" name="shadow">Shadow</CheckInput>
        <label v-if="shadow">Shadow colour<input v-model="shadowColor" type="color" name="shadowColor"></label>
        <label v-if="shadow">Shadow blur <output>{{ shadowBlur }}</output>
          <input v-model.number="shadowBlur" type="range" min="0" max="40" aria-label="Shadow blur">
        </label>
        <label v-if="shadow">Shadow offset <output>{{ shadowOffset }}</output>
          <input v-model.number="shadowOffset" type="range" min="0" max="24" aria-label="Shadow offset">
        </label>
      </details>

      <label>Save as
        <select v-model="format" name="fmt">
          <option v-if="support.png" value="png">PNG</option>
          <option v-if="support.jpeg" value="jpeg">JPG</option>
          <option v-if="support.webp" value="webp">WebP</option>
        </select>
      </label>
      <label v-if="format !== 'png'">
        Quality
        <output>{{ quality }}%</output>
        <input v-model.number="quality" type="range" min="10" max="100" aria-label="Quality">
      </label>
      <p v-else class="soft">PNG is lossless. Quality does not apply.</p>
      <label v-if="format === 'jpeg'">
        JPEG background
        <input v-model="background" type="color" name="background">
      </label>
    </div>
  </EditorChrome>
</template>
