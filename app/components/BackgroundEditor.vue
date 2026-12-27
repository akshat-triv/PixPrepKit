<script setup lang="ts">
import {
  alphaMask,
  applyBrushStroke,
  DEFAULT_REFINE,
  MaskHistory,
  refineMask,
  subtractMask,
  type RefineOptions,
} from '~/lib/background-mask'
import {
  disposeAiWorker,
  isAiModelLoaded,
  isWasmSupported,
  runAiBackgroundRemoval,
  type AiProgress,
  type AiStage,
} from '~/lib/bg-ai-client'
import { createBlurClient } from '~/lib/blur-client'
import {
  canvas2d,
  decodeImage,
  downloadBlob,
  encodeRaster,
  formatBytes,
  ImageError,
  publicMessage,
  safeDownloadName,
  type StillFormat,
} from '~/lib/image-io'
import { IMAGE_COPY } from '~/lib/image-copy'
import type { PointerTool } from './BackgroundToolbar.vue'

type RemovalMode = 'auto' | 'manual'
type ManualScope = 'edges' | 'global' | 'seed'
type BgMode = 'transparent' | 'solid' | 'image' | 'blur'

const SOLID_SWATCHES = ['#ffffff', '#000000', '#f3f4f6', '#dbeafe', '#fef3c7', '#dcfce7', '#fce7f3', '#ede9fe']
const BLUR_PREVIEW_FAILED = 'The background blur could not be previewed. Change the intensity to try again.'
const BLUR_EXPORT_FAILED =
  'The background could not be blurred, so nothing was downloaded. Close other tabs or use a smaller image, then try again. Your edits are kept.'
const BG_LIMITS = { side: 4096, pixels: 8_000_000 }
const TOO_WIDE = 'Background removal supports images up to ' + BG_LIMITS.side + ' px per side. Resize this image or choose a smaller one.'
const TOO_MANY_PIXELS =
  'Background removal supports images up to ' + BG_LIMITS.pixels / 1e6 + ' megapixels. Resize this image or choose a smaller one.'
const EMPTY_HINT =
  'Or drop an image here. Choose a still JPG, PNG or WebP file up to 25 MB, 4096 px per side and 8 megapixels.'

const props = defineProps<{ incoming: File[] }>()
const emit = defineEmits<{ consumed: [] }>()
const warn = inject<(message: string) => void>('toolWarn', () => {})
const { job, state, message, clear, selected, run, stillCurrent } = useJob()
const chrome = ref<{ focusPicker: () => Promise<void> }>()

const decoding = ref(false)

// Image & mask state (shallowRef to avoid reactive tracking of large pixel buffers)
const file = shallowRef<File>()
const source = shallowRef<ImageData>()
const baseMask = shallowRef<Uint8ClampedArray>()
const effectiveMask = shallowRef<Uint8ClampedArray>()
const bgImage = shallowRef<ImageBitmap>()
const bgImageName = ref('')

// History
const history = new MaskHistory(25)
const historyTick = ref(0)
const canUndo = computed(() => {
  void historyTick.value
  return history.canUndo
})
const canRedo = computed(() => {
  void historyTick.value
  return history.canRedo
})

// Mode & AI state
const wasmSupported = ref(true)
const mode = ref<RemovalMode>('auto')
const aiRunning = ref(false)
const aiStage = ref<AiStage | ''>('')
const aiProgress = ref<AiProgress | null>(null)
const aiError = ref('')
const aiModelReady = ref(false)
let aiAbort: AbortController | undefined
let loadAbort: AbortController | undefined

// Manual removal state
const key = ref('#ffffff')
const keyHexInput = ref('#ffffff')
const tolerance = ref(12)
const softness = ref(0)
const scope = ref<ManualScope>('edges')
const manualComputing = ref(false)
/** The image the manual mask was last requested for, so mode switches do not repeat the work. */
const manualMaskSource = shallowRef<ImageData>()
let manualBeforeSnapshot: Uint8ClampedArray | undefined

// Pointer tool & brush state
const pointerTool = ref<PointerTool>('erase')
const brushSize = ref(24)
const brushHardness = ref(80)
const painting = ref(false)
const spacePressed = ref(false)
let lastBrushPoint: { x: number; y: number } | null = null
let strokeBeforeSnapshot: Uint8ClampedArray | undefined

// Brush cursor overlay
const cursorVisible = ref(false)
const cursorX = ref(0)
const cursorY = ref(0)

// Edge refinement (non-destructive)
const refine = reactive<RefineOptions>({ ...DEFAULT_REFINE })

// Background replacement
const bgMode = ref<BgMode>('transparent')
const bgColor = ref('#ffffff')
const bgColorHex = ref('#ffffff')
const bgFit = ref<'cover' | 'contain'>('cover')
const bgOffsetX = ref(50)
const bgOffsetY = ref(50)
const bgBlur = ref(12)
const bgFileInput = ref<HTMLInputElement>()

// Comparison
const comparing = ref(false)
const compareSplit = ref(50)
const draggingSplit = ref(false)
const holdingOriginal = ref(false)

// Export
const format = ref<StillFormat>('png')
const quality = ref(90)
const estimatedSize = ref('')

// Viewport zoom & pan
const stageRef = ref<HTMLDivElement>()
const previewCanvas = ref<HTMLCanvasElement>()
const originalCanvas = ref<HTMLCanvasElement>()
const zoom = ref(1)
const fitZoom = ref(1)
const panX = ref(0)
const panY = ref(0)
const panning = ref(false)
let panStart = { x: 0, y: 0, panX: 0, panY: 0 }
const activePointers = new Map<number, { x: number; y: number }>()
let pinchStartDist = 0
let pinchStartZoom = 1

// Preview downscale cache (reused across frames to avoid full-res allocations during painting)
let previewScale = 1
let previewOrigCanvas: HTMLCanvasElement | undefined
let previewFgCanvas: HTMLCanvasElement | undefined
let previewFgData: ImageData | undefined
let paintRaf = 0
let paintedImage: ImageData | undefined

// Blurred copy of the original at preview size, keyed by intensity and mask version.
const blurClient = createBlurClient()
let maskVersion = 0
let previewBlur: { intensity: number; maskVersion: number; pixels: ImageData } | undefined
let previewBlurBusy = false
let previewBlurWarned = false

// Manual worker
let maskWorker: Worker | undefined
let maskWorkerGen = -1
let maskSerial = 0
let rebuildGen = 0
let rebuildQueue = Promise.resolve()

// Computed helpers
const loaded = computed(() => Boolean(file.value) && state.value !== 'idle')
const summary = computed(() => (source.value ? `${source.value.width} × ${source.value.height} px` : ''))
const emptyMask = computed(() => Boolean(effectiveMask.value?.every((v) => v === 0)))
const busy = computed(() => state.value === 'processing' || decoding.value || manualComputing.value || aiRunning.value)
const activeTool = computed<PointerTool>(() => (spacePressed.value ? 'pan' : pointerTool.value))
const zoomPercent = computed(() => Math.round(zoom.value * 100))
const brushActive = computed(() => !comparing.value && (activeTool.value === 'erase' || activeTool.value === 'restore'))
const canResetEdits = computed(() => {
  void historyTick.value
  return Boolean(source.value && (history.canUndo || hasRefinement.value || manualMaskSource.value === source.value))
})
const hasRefinement = computed(() => refine.feather !== 0 || refine.smooth !== 0 || refine.expand !== 0)
const jpgNeedsOpaque = computed(() => format.value === 'jpeg' && bgMode.value === 'transparent')
const showQuality = computed(() => format.value === 'webp' || format.value === 'jpeg')

const aiStageLabel = computed(() => {
  if (aiStage.value === 'loading') {
    if (aiProgress.value && aiProgress.value.total > 0) {
      return `Loading AI model… ${formatBytes(aiProgress.value.loaded)} / ${formatBytes(aiProgress.value.total)}`
    }
    return 'Loading AI model…'
  }
  if (aiStage.value === 'inferring') return 'Removing background…'
  if (aiStage.value === 'preparing') return 'Preparing preview…'
  return ''
})

const scopeDescription = computed(() => {
  if (scope.value === 'edges') return 'Removes matching colours connected to the outer border.'
  if (scope.value === 'global') return 'Removes matching colours across the whole image, including inside the subject.'
  return 'Click any region on the image to remove connected matching colours.'
})

const statusText = computed(() => {
  if (aiRunning.value) return aiStageLabel.value || 'Removing background…'
  if (manualComputing.value) return 'Updating mask…'
  return message.value
})

const stageCursorClass = computed(() => {
  if (comparing.value) return 'cursor-default'
  if (activeTool.value === 'pan') return panning.value ? 'cursor-grabbing' : 'cursor-grab'
  if (activeTool.value === 'pick') return 'cursor-eyedropper'
  if (activeTool.value === 'erase' || activeTool.value === 'restore') return 'cursor-none'
  return 'cursor-default'
})

const brushCursorDiameter = computed(() => {
  if (!source.value) return 24
  return Math.max(6, Math.round(brushSize.value * 2 * zoom.value))
})

const canvasTransformStyle = computed(() => ({
  transform: `translate(${panX.value}px, ${panY.value}px) scale(${zoom.value})`,
  transformOrigin: '0 0',
}))

function hexRgb(value: string): [number, number, number] {
  const clean = normalizeHex(value) || '#ffffff'
  return [1, 3, 5].map((i) => parseInt(clean.slice(i, i + 2), 16)) as [number, number, number]
}

function normalizeHex(value: string): string | null {
  const trimmed = value.trim()
  const match = trimmed.match(/^#?([0-9a-fA-F]{6})$/)
  return match ? '#' + match[1]!.toLowerCase() : null
}

function dropMaskWorker() {
  maskWorker?.terminate()
  maskWorker = undefined
  maskWorkerGen = -1
}

function ensureMaskWorker() {
  if (maskWorker && maskWorkerGen === job.generation) return maskWorker
  dropMaskWorker()
  maskWorker = new Worker(new URL('../lib/mask.worker.ts', import.meta.url), { type: 'module' })
  maskWorkerGen = job.generation
  job.trackWorker(maskWorker)
  return maskWorker
}

function createOriginalMask(image: ImageData): Uint8ClampedArray {
  const out = new Uint8ClampedArray(image.width * image.height)
  for (let i = 0; i < out.length; i++) out[i] = image.data[i * 4 + 3]!
  return out
}

function recomputeEffectiveMask() {
  if (!baseMask.value || !source.value) {
    effectiveMask.value = undefined
    return
  }
  effectiveMask.value = refineMask(baseMask.value, source.value.width, source.value.height, refine)
  maskVersion++
  if (!painting.value) void updatePreviewBlur()
}

function schedulePaint() {
  if (paintRaf) return
  paintRaf = requestAnimationFrame(() => {
    paintRaf = 0
    paintPreview()
  })
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  blurred: ImageData | undefined,
  forceOpaqueWhite = false,
) {
  ctx.clearRect(0, 0, w, h)
  if (bgMode.value === 'transparent' && !forceOpaqueWhite) return
  if (bgMode.value === 'solid' || forceOpaqueWhite) {
    ctx.fillStyle = bgMode.value === 'solid' ? bgColor.value : '#ffffff'
    ctx.fillRect(0, 0, w, h)
    return
  }
  if (bgMode.value === 'blur') {
    if (blurred) ctx.putImageData(blurred, 0, 0)
    return
  }
  if (bgMode.value === 'image' && bgImage.value) {
    const img = bgImage.value
    const imgRatio = img.width / img.height
    const dstRatio = w / h
    let drawW = w
    let drawH = h
    if (bgFit.value === 'cover') {
      if (imgRatio > dstRatio) {
        drawH = h
        drawW = h * imgRatio
      } else {
        drawW = w
        drawH = w / imgRatio
      }
    } else {
      if (imgRatio > dstRatio) {
        drawW = w
        drawH = w / imgRatio
      } else {
        drawH = h
        drawW = h * imgRatio
      }
    }
    const dx = ((w - drawW) * bgOffsetX.value) / 100
    const dy = ((h - drawH) * bgOffsetY.value) / 100
    ctx.drawImage(img, dx, dy, drawW, drawH)
  }
}

/** Draw the full-size result. `blurred` replaces the current background and must match the image size. */
function renderComposite(
  target: HTMLCanvasElement,
  image: ImageData,
  alpha: Uint8ClampedArray,
  blurred: ImageData | undefined,
  forceOpaqueWhite: boolean,
) {
  const w = image.width
  const h = image.height
  const ctx = target.getContext('2d')
  const fgTmp = canvas2d(w, h)
  const fgCtx = fgTmp.getContext('2d')
  if (!ctx || !fgCtx) throw new ImageError('This image is too large for the browser right now. Close other tabs and try again.')

  // A blur is computed before this point, and the mode may have been changed while it ran.
  if (blurred) ctx.putImageData(blurred, 0, 0)
  else drawBackground(ctx, w, h, undefined, forceOpaqueWhite)

  const fg = new ImageData(image.width, image.height)
  for (let i = 0; i < alpha.length; i++) {
    const o = i * 4
    fg.data[o] = image.data[o]!
    fg.data[o + 1] = image.data[o + 1]!
    fg.data[o + 2] = image.data[o + 2]!
    fg.data[o + 3] = alpha[i]!
  }
  fgCtx.putImageData(fg, 0, 0)
  ctx.drawImage(fgTmp, 0, 0, w, h)
  fgTmp.width = 0
}

function dropPreviewCache() {
  if (previewOrigCanvas) previewOrigCanvas.width = 0
  if (previewFgCanvas) previewFgCanvas.width = 0
  previewOrigCanvas = undefined
  previewFgCanvas = undefined
  previewFgData = undefined
  previewBlur = undefined
  previewBlurWarned = false
  paintedImage = undefined
}

function buildPreviewCache(image: ImageData) {
  dropPreviewCache()
  previewScale = Math.min(1, 1400 / Math.max(image.width, image.height))
  const pw = Math.max(1, Math.round(image.width * previewScale))
  const ph = Math.max(1, Math.round(image.height * previewScale))

  const full = canvas2d(image.width, image.height)
  full.getContext('2d')!.putImageData(image, 0, 0)

  previewOrigCanvas = canvas2d(pw, ph)
  previewOrigCanvas.getContext('2d')!.drawImage(full, 0, 0, pw, ph)
  full.width = 0

  previewFgCanvas = canvas2d(pw, ph)
  previewFgData = new ImageData(pw, ph)
}

/** Original pixels at preview size, in a buffer the blur worker can take over. */
function previewPixels(image: ImageData) {
  if (previewScale === 1) return new Uint8ClampedArray(image.data)
  const canvas = previewOrigCanvas!
  return canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
}

/** Mask at preview size, in a buffer the blur worker can take over. */
function previewMask(alpha: Uint8ClampedArray, sw: number, sh: number, w: number, h: number) {
  if (w === sw && h === sh) return new Uint8ClampedArray(alpha)
  const out = new Uint8ClampedArray(w * h)
  const sxRatio = sw / w
  const syRatio = sh / h
  for (let y = 0; y < h; y++) {
    const sy = Math.min(sh - 1, Math.floor(y * syRatio))
    const srcRow = sy * sw
    const dstRow = y * w
    for (let x = 0; x < w; x++) {
      out[dstRow + x] = alpha[srcRow + Math.min(sw - 1, Math.floor(x * sxRatio))]!
    }
  }
  return out
}

/** Blur the preview for the current intensity and mask. One request runs at a time and catches up with changes. */
async function updatePreviewBlur() {
  const image = source.value
  const alpha = effectiveMask.value
  const intensity = bgBlur.value
  const version = maskVersion
  if (bgMode.value !== 'blur' || !image || !alpha || !previewOrigCanvas || decoding.value || painting.value || previewBlurBusy)
    return
  if (previewBlur?.intensity === intensity && previewBlur.maskVersion === version) return
  previewBlurBusy = true
  let failed = false
  try {
    const { width, height } = previewOrigCanvas
    const mask = previewMask(alpha, image.width, image.height, width, height)
    const pixels = await blurClient.blur(previewPixels(image), width, height, intensity * previewScale, mask)
    if (source.value === image) previewBlur = { intensity, maskVersion: version, pixels }
  } catch (error) {
    failed = !(error instanceof DOMException && error.name === 'AbortError')
    if (failed && !previewBlurWarned) {
      previewBlurWarned = true
      warn(BLUR_PREVIEW_FAILED)
    }
  } finally {
    previewBlurBusy = false
    if (source.value) schedulePaint()
    // After a failure, wait for a new intensity or mask instead of repeating the same request.
    if (!failed || bgBlur.value !== intensity || maskVersion !== version) void updatePreviewBlur()
  }
}

/** Full-size blurred original for export, always computed from the untouched source and current mask. */
async function exportBlur(image: ImageData, alpha: Uint8ClampedArray, intensity: number, version: number) {
  if (previewScale === 1 && previewBlur?.intensity === intensity && previewBlur.maskVersion === version)
    return previewBlur.pixels
  try {
    return await blurClient.blur(
      new Uint8ClampedArray(image.data),
      image.width,
      image.height,
      intensity,
      new Uint8ClampedArray(alpha),
    )
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    throw new ImageError(BLUR_EXPORT_FAILED)
  }
}

function paintPreview() {
  const canvas = previewCanvas.value
  const image = source.value
  const alpha = effectiveMask.value
  if (!canvas || !image || !alpha) return

  if (!previewOrigCanvas || !previewFgCanvas || !previewFgData) {
    buildPreviewCache(image)
  }
  const origC = previewOrigCanvas!
  const fgC = previewFgCanvas!
  const fgData = previewFgData!
  const w = origC.width
  const h = origC.height

  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w
    canvas.height = h
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return

  // Until the first blur is ready, keep the previous frame of this image.
  const awaitingBlur = bgMode.value === 'blur' && !previewBlur && previewBlurBusy && paintedImage === image
  if (holdingOriginal.value) {
    ctx.clearRect(0, 0, w, h)
    ctx.drawImage(origC, 0, 0, w, h)
  } else if (!awaitingBlur) {
    paintedImage = image
    drawBackground(ctx, w, h, previewBlur?.pixels)
    const dst = fgData.data
    const src = image.data
    const sw = image.width
    const sh = image.height
    if (w === sw && h === sh) {
      for (let i = 0; i < alpha.length; i++) {
        const o = i * 4
        dst[o] = src[o]!
        dst[o + 1] = src[o + 1]!
        dst[o + 2] = src[o + 2]!
        dst[o + 3] = alpha[i]!
      }
    } else {
      const sxRatio = sw / w
      const syRatio = sh / h
      for (let y = 0; y < h; y++) {
        const sy = Math.min(sh - 1, Math.floor(y * syRatio))
        const srcRow = sy * sw
        const dstRow = y * w
        for (let x = 0; x < w; x++) {
          const sx = Math.min(sw - 1, Math.floor(x * sxRatio))
          const si = srcRow + sx
          const so = si * 4
          const di = (dstRow + x) * 4
          dst[di] = src[so]!
          dst[di + 1] = src[so + 1]!
          dst[di + 2] = src[so + 2]!
          dst[di + 3] = alpha[si]!
        }
      }
    }
    fgC.getContext('2d')!.putImageData(fgData, 0, 0)
    ctx.drawImage(fgC, 0, 0, w, h)
  }

  if (comparing.value && originalCanvas.value) {
    const orig = originalCanvas.value
    if (orig.width !== w || orig.height !== h) {
      orig.width = w
      orig.height = h
    }
    const octx = orig.getContext('2d')
    if (octx) {
      octx.clearRect(0, 0, w, h)
      octx.drawImage(origC, 0, 0, w, h)
    }
  }
}

function fitToStage() {
  const stage = stageRef.value
  const image = source.value
  if (!stage || !image) return
  const rect = stage.getBoundingClientRect()
  if (rect.width < 10 || rect.height < 10) return
  const pad = 24
  const availW = Math.max(40, rect.width - pad * 2)
  const availH = Math.max(40, rect.height - pad * 2)
  const scale = Math.min(availW / image.width, availH / image.height, 1)
  fitZoom.value = scale
  zoom.value = scale
  panX.value = Math.round((rect.width - image.width * scale) / 2)
  panY.value = Math.round((rect.height - image.height * scale) / 2)
}

function setZoomAround(nextZoom: number, clientX?: number, clientY?: number) {
  const stage = stageRef.value
  const image = source.value
  if (!stage || !image) return
  const clamped = Math.max(0.1, Math.min(8, nextZoom))
  const rect = stage.getBoundingClientRect()
  const cx = clientX != null ? clientX - rect.left : rect.width / 2
  const cy = clientY != null ? clientY - rect.top : rect.height / 2
  const imgX = (cx - panX.value) / zoom.value
  const imgY = (cy - panY.value) / zoom.value
  zoom.value = clamped
  panX.value = cx - imgX * clamped
  panY.value = cy - imgY * clamped
}

function zoomIn() {
  setZoomAround(zoom.value * 1.25)
}

function zoomOut() {
  setZoomAround(zoom.value / 1.25)
}

function zoomActual() {
  setZoomAround(1)
}

function describeMask() {
  if (!effectiveMask.value || !source.value) return
  const empty = effectiveMask.value.every((v) => v === 0)
  const unchanged = effectiveMask.value.every((v, i) => v === source.value!.data[i * 4 + 3])
  if (empty) message.value = 'The mask is empty. Undo, lower tolerance, or use the Restore brush.'
  else if (unchanged && mode.value === 'manual') message.value = 'No background pixels matched.'
  else message.value = ''
}

async function computeManualMask(image: ImageData, chosenScope: 'edges' | 'global' | number) {
  const rgb = hexRgb(key.value)
  const id = ++maskSerial
  const rgba = new Uint8ClampedArray(image.data)
  try {
    const active = ensureMaskWorker()
    const signal = job.signal
    const alpha = await new Promise<Uint8ClampedArray>((resolve, reject) => {
      const cleanup = () => {
        active.removeEventListener('message', onMessage)
        active.removeEventListener('error', onError)
        signal?.removeEventListener('abort', onAbort)
      }
      const onMessage = (event: MessageEvent<{ id: number; alpha?: Uint8ClampedArray; error?: string }>) => {
        if (event.data.id !== id) return
        cleanup()
        if (event.data.error || !event.data.alpha) reject(new ImageError(event.data.error || 'Mask failed'))
        else resolve(event.data.alpha)
      }
      const onError = () => {
        cleanup()
        reject(new ImageError('Mask failed'))
      }
      // The job terminates this worker, so no reply would ever settle the queue.
      const onAbort = () => {
        cleanup()
        reject(new DOMException('Cancelled', 'AbortError'))
      }
      active.addEventListener('message', onMessage)
      active.addEventListener('error', onError)
      signal?.addEventListener('abort', onAbort)
      active.postMessage({
        id,
        rgba,
        width: image.width,
        height: image.height,
        rgb,
        tolerance: tolerance.value / 100,
        softness: softness.value / 100,
        scope: chosenScope,
      })
    })
    if (id !== maskSerial) throw new DOMException('stale', 'AbortError')
    return alpha
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    if (id !== maskSerial) throw new DOMException('stale', 'AbortError')
    return alphaMask(image.data, image.width, image.height, rgb, tolerance.value / 100, softness.value / 100, chosenScope)
  }
}

async function runManualRebuild(chosenScope: 'edges' | 'global' | number, incremental = false, recordHistory = true) {
  if (!source.value) return
  const gen = ++rebuildGen
  manualComputing.value = true
  const image = source.value
  manualMaskSource.value = image
  const before = baseMask.value ? new Uint8ClampedArray(baseMask.value) : createOriginalMask(image)

  const exec = async () => {
    try {
      if (gen !== rebuildGen || source.value !== image) return
      const computed = await computeManualMask(image, chosenScope)
      if (gen !== rebuildGen || source.value !== image) return
      const next = incremental ? subtractMask(before, computed) : computed
      if (recordHistory) {
        if (history.push(before, next, image.width, image.height)) historyTick.value++
      }
      baseMask.value = next
      recomputeEffectiveMask()
      schedulePaint()
      describeMask()
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) warn(publicMessage(error))
    } finally {
      if (gen === rebuildGen) manualComputing.value = false
    }
  }

  rebuildQueue = rebuildQueue.then(exec, exec)
  return rebuildQueue
}

/** Apply the current manual settings to an image that has no mask or edits yet. */
async function ensureManualMask() {
  const image = source.value
  if (!image || mode.value !== 'manual' || scope.value === 'seed' || aiRunning.value) return
  if (manualMaskSource.value === image || history.length > 0) return
  await runManualRebuild(scope.value, false, false)
}

function onManualSliderStart() {
  if (baseMask.value && !manualBeforeSnapshot) {
    manualBeforeSnapshot = new Uint8ClampedArray(baseMask.value)
  }
}

function onManualSliderCommit() {
  if (manualBeforeSnapshot && baseMask.value && source.value) {
    if (history.push(manualBeforeSnapshot, baseMask.value, source.value.width, source.value.height)) {
      historyTick.value++
    }
  }
  manualBeforeSnapshot = undefined
}

async function runAutoRemoval() {
  if (!source.value || aiRunning.value || manualComputing.value) return
  aiAbort?.abort()
  const controller = new AbortController()
  aiAbort = controller
  const image = source.value
  const loadGen = job.generation

  aiRunning.value = true
  aiError.value = ''
  aiStage.value = isAiModelLoaded() ? 'inferring' : 'loading'
  aiProgress.value = null
  message.value = ''

  const before = baseMask.value ? new Uint8ClampedArray(baseMask.value) : createOriginalMask(image)

  try {
    const next = await runAiBackgroundRemoval(image, {
      signal: controller.signal,
      onStage: (s) => {
        if (job.generation === loadGen) aiStage.value = s
      },
      onProgress: (p) => {
        if (job.generation === loadGen) aiProgress.value = p
      },
    })
    if (controller.signal.aborted || job.generation !== loadGen || source.value !== image) return
    aiModelReady.value = true
    if (history.push(before, next, image.width, image.height)) historyTick.value++
    baseMask.value = next
    recomputeEffectiveMask()
    schedulePaint()
    describeMask()
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      if (job.generation === loadGen) message.value = IMAGE_COPY.cancelled
      return
    }
    if (job.generation !== loadGen) return
    aiError.value = publicMessage(error)
  } finally {
    if (aiAbort === controller) {
      aiRunning.value = false
      aiStage.value = ''
      aiProgress.value = null
      // Covers a switch to Manual made while a run that then failed or was cancelled was active.
      if (job.generation === loadGen) void ensureManualMask()
    }
  }
}

function cancelAiRemoval() {
  aiAbort?.abort()
}

function switchToManual() {
  aiError.value = ''
  mode.value = 'manual'
  pointerTool.value = 'pick'
  void ensureManualMask()
}

function setMode(next: RemovalMode) {
  if (mode.value === next) return
  mode.value = next
  aiError.value = ''
  if (next === 'manual' && pointerTool.value !== 'erase' && pointerTool.value !== 'restore' && pointerTool.value !== 'pan') {
    pointerTool.value = 'pick'
  } else if (next === 'auto' && pointerTool.value === 'pick') {
    pointerTool.value = 'erase'
  }
  void ensureManualMask()
}

function resetManualSettings() {
  key.value = '#ffffff'
  keyHexInput.value = '#ffffff'
  tolerance.value = 12
  softness.value = 0
  scope.value = 'edges'
  if (source.value && mode.value === 'manual') {
    void runManualRebuild('edges', false, true)
  }
}

function resetRefinement() {
  refine.feather = DEFAULT_REFINE.feather
  refine.smooth = DEFAULT_REFINE.smooth
  refine.expand = DEFAULT_REFINE.expand
}

function resetEdits() {
  if (!source.value || !baseMask.value) return
  const before = new Uint8ClampedArray(baseMask.value)
  const original = createOriginalMask(source.value)
  if (history.push(before, original, source.value.width, source.value.height)) historyTick.value++
  baseMask.value = original
  resetRefinement()
  recomputeEffectiveMask()
  schedulePaint()
  message.value = 'Edits reset to original image.'
}

function undo() {
  if (!baseMask.value || !source.value) return
  const copy = new Uint8ClampedArray(baseMask.value)
  if (!history.undo(copy, source.value.width)) return
  baseMask.value = copy
  historyTick.value++
  recomputeEffectiveMask()
  schedulePaint()
  describeMask()
}

function redo() {
  if (!baseMask.value || !source.value) return
  const copy = new Uint8ClampedArray(baseMask.value)
  if (!history.redo(copy, source.value.width)) return
  baseMask.value = copy
  historyTick.value++
  recomputeEffectiveMask()
  schedulePaint()
  describeMask()
}

// Stage pointer coordinate mapping
function clientToImage(clientX: number, clientY: number) {
  const stage = stageRef.value
  const image = source.value
  if (!stage || !image) return { x: 0, y: 0 }
  const rect = stage.getBoundingClientRect()
  const sx = clientX - rect.left
  const sy = clientY - rect.top
  const x = Math.max(0, Math.min(image.width - 1, (sx - panX.value) / zoom.value))
  const y = Math.max(0, Math.min(image.height - 1, (sy - panY.value) / zoom.value))
  return { x, y }
}

function onStagePointerDown(event: PointerEvent) {
  const stage = stageRef.value
  const image = source.value
  if (!stage || !image) return

  activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  if (activePointers.size === 2) {
    const pts = [...activePointers.values()]
    pinchStartDist = Math.hypot(pts[1]!.x - pts[0]!.x, pts[1]!.y - pts[0]!.y)
    pinchStartZoom = zoom.value
    painting.value = false
    panning.value = false
    return
  }

  if (comparing.value) return

  if (activeTool.value === 'pan' || event.button === 1) {
    panning.value = true
    panStart = { x: event.clientX, y: event.clientY, panX: panX.value, panY: panY.value }
    stage.setPointerCapture(event.pointerId)
    return
  }

  if (busy.value) return

  const pt = clientToImage(event.clientX, event.clientY)

  if (activeTool.value === 'pick') {
    const ix = Math.floor(pt.x)
    const iy = Math.floor(pt.y)
    const o = (iy * image.width + ix) * 4
    if (image.data[o + 3] === 0) return
    const hex =
      '#' +
      [image.data[o], image.data[o + 1], image.data[o + 2]]
        .map((n) => n!.toString(16).padStart(2, '0'))
        .join('')
    key.value = hex
    keyHexInput.value = hex
    if (scope.value === 'seed') {
      void runManualRebuild(iy * image.width + ix, true, true)
    } else {
      void runManualRebuild(scope.value, false, true)
    }
    return
  }

  if ((activeTool.value === 'erase' || activeTool.value === 'restore') && baseMask.value) {
    painting.value = true
    strokeBeforeSnapshot = new Uint8ClampedArray(baseMask.value)
    lastBrushPoint = pt
    stage.setPointerCapture(event.pointerId)
    applyBrushStroke(
      baseMask.value,
      image.data,
      image.width,
      image.height,
      pt.x,
      pt.y,
      pt.x,
      pt.y,
      brushSize.value,
      brushHardness.value / 100,
      activeTool.value,
    )
    recomputeEffectiveMask()
    schedulePaint()
  }
}

function onStagePointerMove(event: PointerEvent) {
  const stage = stageRef.value
  const image = source.value
  if (!stage || !image) return

  const rect = stage.getBoundingClientRect()
  cursorX.value = event.clientX - rect.left
  cursorY.value = event.clientY - rect.top
  cursorVisible.value = true

  if (activePointers.has(event.pointerId)) {
    activePointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  }

  if (activePointers.size === 2 && pinchStartDist > 0) {
    const pts = [...activePointers.values()]
    const dist = Math.hypot(pts[1]!.x - pts[0]!.x, pts[1]!.y - pts[0]!.y)
    const midX = (pts[0]!.x + pts[1]!.x) / 2
    const midY = (pts[0]!.y + pts[1]!.y) / 2
    setZoomAround(pinchStartZoom * (dist / pinchStartDist), midX, midY)
    return
  }

  if (panning.value) {
    panX.value = panStart.panX + (event.clientX - panStart.x)
    panY.value = panStart.panY + (event.clientY - panStart.y)
    return
  }

  if (painting.value && baseMask.value && lastBrushPoint && (activeTool.value === 'erase' || activeTool.value === 'restore')) {
    const pt = clientToImage(event.clientX, event.clientY)
    applyBrushStroke(
      baseMask.value,
      image.data,
      image.width,
      image.height,
      lastBrushPoint.x,
      lastBrushPoint.y,
      pt.x,
      pt.y,
      brushSize.value,
      brushHardness.value / 100,
      activeTool.value,
    )
    lastBrushPoint = pt
    recomputeEffectiveMask()
    schedulePaint()
  }
}

function onStagePointerUp(event: PointerEvent) {
  activePointers.delete(event.pointerId)
  if (activePointers.size < 2) pinchStartDist = 0

  if (panning.value) {
    panning.value = false
  }

  if (painting.value) {
    painting.value = false
    lastBrushPoint = null
    if (strokeBeforeSnapshot && baseMask.value && source.value) {
      if (history.push(strokeBeforeSnapshot, baseMask.value, source.value.width, source.value.height)) {
        historyTick.value++
      }
    }
    strokeBeforeSnapshot = undefined
    describeMask()
    void updatePreviewBlur()
  }
}

function onStageWheel(event: WheelEvent) {
  if (!source.value) return
  event.preventDefault()
  const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12
  setZoomAround(zoom.value * factor, event.clientX, event.clientY)
}

function onComparePointerDown(event: PointerEvent) {
  draggingSplit.value = true
  ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
  updateCompareSplit(event.clientX)
}

function onComparePointerMove(event: PointerEvent) {
  if (!draggingSplit.value) return
  updateCompareSplit(event.clientX)
}

function onComparePointerUp() {
  draggingSplit.value = false
}

function updateCompareSplit(clientX: number) {
  const stage = stageRef.value
  if (!stage) return
  const rect = stage.getBoundingClientRect()
  const pct = ((clientX - rect.left) / rect.width) * 100
  compareSplit.value = Math.max(0, Math.min(100, pct))
}

// Custom background image upload
async function onBgFileChange(event: Event) {
  const input = event.target as HTMLInputElement
  const picked = input.files?.[0]
  input.value = ''
  if (!picked) return
  try {
    const decoded = await decodeImage(picked)
    bgImage.value?.close()
    bgImage.value = decoded.bitmap
    bgImageName.value = picked.name
    bgMode.value = 'image'
    schedulePaint()
  } catch (error) {
    warn(publicMessage(error))
  }
}

function onKeyHexInput(val: string) {
  keyHexInput.value = val
  const norm = normalizeHex(val)
  if (norm && norm !== key.value) {
    key.value = norm
    if (source.value && mode.value === 'manual' && scope.value !== 'seed') {
      void runManualRebuild(scope.value, false, true)
    }
  }
}

function onBgHexInput(val: string) {
  bgColorHex.value = val
  const norm = normalizeHex(val)
  if (norm) bgColor.value = norm
}

function applyWhiteForJpg() {
  bgMode.value = 'solid'
  bgColor.value = '#ffffff'
  bgColorHex.value = '#ffffff'
}

// Load image
async function load(files: File[]) {
  if (!files.length) return
  if (files.length > 1) return warn(IMAGE_COPY.single)
  loadAbort?.abort()
  const controller = new AbortController()
  loadAbort = controller
  // An open image, its mask and any running removal stay untouched until the new one has decoded.
  const replacing = Boolean(source.value)
  if (!replacing) {
    file.value = files[0]
    selected()
  }
  decoding.value = true
  let id = job.generation

  try {
    const decoded = await decodeImage(files[0]!, controller.signal)
    const tooWide = decoded.width > BG_LIMITS.side || decoded.height > BG_LIMITS.side
    if (tooWide || decoded.width * decoded.height > BG_LIMITS.pixels) {
      decoded.bitmap.close()
      throw new ImageError(tooWide ? TOO_WIDE : TOO_MANY_PIXELS)
    }
    const canvas = canvas2d(decoded.width, decoded.height)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) {
      decoded.bitmap.close()
      throw new ImageError(IMAGE_COPY.processing)
    }
    ctx.drawImage(decoded.bitmap, 0, 0)
    const imageData = ctx.getImageData(0, 0, decoded.width, decoded.height)
    canvas.width = 0
    decoded.bitmap.close()

    if (controller.signal.aborted) return

    aiAbort?.abort()
    blurClient.dispose()
    id = job.start()
    selected()
    file.value = files[0]
    aiError.value = ''
    estimatedSize.value = ''
    source.value = imageData
    manualMaskSource.value = undefined
    buildPreviewCache(imageData)
    history.clear()
    historyTick.value++
    baseMask.value = createOriginalMask(imageData)
    recomputeEffectiveMask()
    comparing.value = false
    holdingOriginal.value = false

    await nextTick()
    if (!stillCurrent(id)) return
    fitToStage()
    paintPreview()
    selected()
    decoding.value = false
    void updatePreviewBlur()
    await ensureManualMask()
  } catch (error) {
    if (controller.signal.aborted || (id !== job.generation && !replacing)) return
    decoding.value = false
    if (!replacing) reset()
    warn(publicMessage(error))
  }
}

async function sample() {
  try {
    const response = await fetch('/assets/mandarin.webp')
    if (!response.ok) throw new Error('sample')
    const photo = await response.blob()
    const canvas = canvas2d(650, 650)
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#bbe4fc'
    ctx.fillRect(0, 0, 650, 650)
    const bitmap = await createImageBitmap(photo)
    ctx.drawImage(bitmap, 25, 25)
    bitmap.close()
    const blob = await encodeRaster(canvas, 'png')
    canvas.width = 0
    await load([new File([blob], 'Orange.png', { type: 'image/png' })])
  } catch {
    warn('Could not load the sample. Choose a file from your device.')
  }
}

/** Full Start over reset (retains loaded AI session for performance). */
function reset() {
  loadAbort?.abort()
  aiAbort?.abort()
  aiRunning.value = false
  aiStage.value = ''
  aiProgress.value = null
  aiError.value = ''

  file.value = undefined
  source.value = undefined
  decoding.value = false
  manualMaskSource.value = undefined
  baseMask.value = undefined
  effectiveMask.value = undefined
  bgImage.value?.close()
  bgImage.value = undefined
  bgImageName.value = ''

  history.clear()
  historyTick.value++
  manualBeforeSnapshot = undefined
  strokeBeforeSnapshot = undefined

  mode.value = wasmSupported.value ? 'auto' : 'manual'
  pointerTool.value = wasmSupported.value ? 'erase' : 'pick'

  key.value = '#ffffff'
  keyHexInput.value = '#ffffff'
  tolerance.value = 12
  softness.value = 0
  scope.value = 'edges'

  brushSize.value = 24
  brushHardness.value = 80

  refine.feather = DEFAULT_REFINE.feather
  refine.smooth = DEFAULT_REFINE.smooth
  refine.expand = DEFAULT_REFINE.expand

  bgMode.value = 'transparent'
  bgColor.value = '#ffffff'
  bgColorHex.value = '#ffffff'
  bgFit.value = 'cover'
  bgOffsetX.value = 50
  bgOffsetY.value = 50
  bgBlur.value = 12

  comparing.value = false
  compareSplit.value = 50
  holdingOriginal.value = false

  format.value = 'png'
  quality.value = 90
  estimatedSize.value = ''

  zoom.value = 1
  panX.value = 0
  panY.value = 0

  dropPreviewCache()
  blurClient.dispose()
  dropMaskWorker()
  clear()
}

function startOver() {
  reset()
  void chrome.value?.focusPicker()
}

async function download() {
  // Let setting watchers queue their rebuild, then wait for the newest one.
  await nextTick()
  while (manualComputing.value) await rebuildQueue
  if (!source.value || !effectiveMask.value || decoding.value || aiRunning.value) return
  if (effectiveMask.value.every((v) => v === 0)) {
    message.value = 'The mask is empty. Adjust your selection before downloading.'
    return
  }
  await run(async ({ signal }) => {
    const image = source.value!
    const alpha = new Uint8ClampedArray(effectiveMask.value!)
    const version = maskVersion
    const outFormat = format.value
    const forceWhite = outFormat === 'jpeg' && bgMode.value === 'transparent'
    const q = showQuality.value ? quality.value / 100 : 0.92
    const suffix = bgMode.value === 'transparent' && !forceWhite ? '-no-bg' : '-bg-replaced'
    const name = safeDownloadName(file.value?.name || 'image', suffix, outFormat)
    const blurred = bgMode.value === 'blur' ? await exportBlur(image, alpha, bgBlur.value, version) : undefined
    signal.throwIfAborted()
    const canvas = canvas2d(image.width, image.height)
    try {
      renderComposite(canvas, image, alpha, blurred, forceWhite)
      const blob = await encodeRaster(canvas, outFormat, q)
      signal.throwIfAborted()
      downloadBlob(blob, name)
      estimatedSize.value = formatBytes(blob.size)
      message.value = `${outFormat.toUpperCase()} · ${image.width} × ${image.height} px · ${formatBytes(blob.size)}`
    } finally {
      canvas.width = 0
    }
  })
}

// Keyboard shortcuts
function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

function onKeyDown(event: KeyboardEvent) {
  if (!loaded.value) return
  if (isEditableTarget(event.target)) return

  const mod = event.metaKey || event.ctrlKey
  if (mod && event.key.toLowerCase() === 'z') {
    event.preventDefault()
    if (event.shiftKey) redo()
    else undo()
    return
  }
  if (mod) return

  if (event.code === 'Space') {
    // Space activates a control reached with the keyboard. Elsewhere it pans.
    if ((event.target as HTMLElement).closest?.('button:focus-visible, summary:focus-visible')) return
    event.preventDefault()
    spacePressed.value = true
    return
  }
  const k = event.key.toLowerCase()
  if (k === 'b') pointerTool.value = 'erase'
  else if (k === 'r') pointerTool.value = 'restore'
  else if (k === 'i' && mode.value === 'manual') pointerTool.value = 'pick'
  else if (k === '+' || k === '=') {
    event.preventDefault()
    zoomIn()
  } else if (k === '-') {
    event.preventDefault()
    zoomOut()
  } else if (k === '0') {
    event.preventDefault()
    fitToStage()
  }
}

function onKeyUp(event: KeyboardEvent) {
  if (event.code === 'Space') spacePressed.value = false
}

// Watchers
watch(
  () => props.incoming,
  (files) => {
    if (files.length) {
      void load(files)
      emit('consumed')
    }
  },
  { immediate: true },
)

watch([tolerance, softness], () => {
  if (source.value && mode.value === 'manual' && scope.value !== 'seed') {
    void runManualRebuild(scope.value, false, false)
  }
})

watch(scope, (next) => {
  if (source.value && mode.value === 'manual' && next !== 'seed') {
    void runManualRebuild(next, false, true)
  }
})

watch(key, (next) => {
  keyHexInput.value = next
  if (source.value && mode.value === 'manual' && scope.value !== 'seed') {
    void runManualRebuild(scope.value, false, true)
  }
})

watch(
  () => [refine.feather, refine.smooth, refine.expand],
  () => {
    if (!source.value) return
    recomputeEffectiveMask()
    schedulePaint()
  },
)

watch([bgMode, bgColor, bgFit, bgOffsetX, bgOffsetY, bgBlur, comparing, holdingOriginal], () => {
  if (bgColorHex.value.toLowerCase() !== bgColor.value.toLowerCase()) {
    bgColorHex.value = bgColor.value
  }
  if (source.value) schedulePaint()
})

watch([bgMode, bgBlur], () => void updatePreviewBlur())

onMounted(() => {
  wasmSupported.value = isWasmSupported()
  aiModelReady.value = isAiModelLoaded()
  if (!wasmSupported.value) {
    mode.value = 'manual'
    pointerTool.value = 'pick'
  }
  window.addEventListener('keydown', onKeyDown)
  window.addEventListener('keyup', onKeyUp)
  window.addEventListener('resize', fitToStage)
})

onBeforeUnmount(() => {
  if (paintRaf) cancelAnimationFrame(paintRaf)
  window.removeEventListener('keydown', onKeyDown)
  window.removeEventListener('keyup', onKeyUp)
  window.removeEventListener('resize', fitToStage)
  reset()
  disposeAiWorker()
})
</script>
<template>
  <EditorChrome
    ref="chrome"
    :loaded="loaded"
    :summary="summary"
    :status="statusText"
    :status-error="state === 'error' || Boolean(aiError)"
    :busy="busy"
    :download-disabled="emptyMask || aiRunning"
    :empty-hint="EMPTY_HINT"
    @sample="sample"
    @reset="startOver"
    @submit="download"
  >
    <template #preview>
      <div class="bg-workspace">
        <BackgroundToolbar
          :active-tool="activeTool"
          :show-color-picker="mode === 'manual'"
          :can-undo="canUndo"
          :can-redo="canRedo"
          :can-reset="canResetEdits"
          :zoom-percent="zoomPercent"
          :comparing="comparing"
          :busy="busy"
          @select-tool="(t) => { comparing = false; pointerTool = t }"
          @zoom-in="zoomIn"
          @zoom-out="zoomOut"
          @zoom-fit="fitToStage"
          @zoom-actual="zoomActual"
          @undo="undo"
          @redo="redo"
          @reset-edits="resetEdits"
          @toggle-compare="comparing = !comparing"
        />

        <div
          ref="stageRef"
          class="bg-stage"
          :class="[stageCursorClass, { 'bg-stage-checker': bgMode === 'transparent' }]"
          @pointerdown="onStagePointerDown"
          @pointermove="onStagePointerMove"
          @pointerup="onStagePointerUp"
          @pointercancel="onStagePointerUp"
          @pointerleave="cursorVisible = false"
          @wheel="onStageWheel"
        >
          <div class="bg-canvas-layer" :style="canvasTransformStyle">
            <canvas
              id="preview"
              ref="previewCanvas"
              :style="source ? { width: source.width + 'px', height: source.height + 'px' } : undefined"
              aria-label="Image preview"
            />
          </div>

          <div
            v-if="comparing"
            class="bg-compare-layer"
            :style="{ clipPath: `inset(0 ${100 - compareSplit}% 0 0)` }"
          >
            <div class="bg-canvas-layer" :style="canvasTransformStyle">
              <canvas
                ref="originalCanvas"
                :style="source ? { width: source.width + 'px', height: source.height + 'px' } : undefined"
                aria-hidden="true"
              />
            </div>
          </div>

          <div
            v-if="comparing"
            class="bg-compare-divider"
            :style="{ left: compareSplit + '%' }"
            role="slider"
            aria-label="Before and after comparison divider"
            :aria-valuenow="Math.round(compareSplit)"
            aria-valuemin="0"
            aria-valuemax="100"
            tabindex="0"
            @pointerdown.stop="onComparePointerDown"
            @pointermove.stop="onComparePointerMove"
            @pointerup.stop="onComparePointerUp"
            @pointercancel.stop="onComparePointerUp"
            @keydown.left.prevent="compareSplit = Math.max(0, compareSplit - 5)"
            @keydown.right.prevent="compareSplit = Math.min(100, compareSplit + 5)"
          >
            <span class="bg-compare-handle" aria-hidden="true">↔</span>
          </div>

          <div
            v-if="brushActive && cursorVisible"
            class="bg-brush-cursor"
            :style="{
              width: brushCursorDiameter + 'px',
              height: brushCursorDiameter + 'px',
              transform: `translate(${cursorX - brushCursorDiameter / 2}px, ${cursorY - brushCursorDiameter / 2}px)`,
            }"
            aria-hidden="true"
          />

          <div v-if="aiRunning" class="bg-loading-overlay" role="status" aria-live="polite">
            <div class="bg-loading-card">
              <p>{{ aiStageLabel || 'Removing background…' }}</p>
              <button type="button" class="secondary" @click="cancelAiRemoval">Cancel</button>
            </div>
          </div>
        </div>

        <div class="bg-stage-footer">
          <p class="crop-help">
            <template v-if="comparing">Drag the divider to compare original and processed images.</template>
            <template v-else-if="activeTool === 'pick'">Click the image to sample a background colour.</template>
            <template v-else-if="activeTool === 'erase'">Drag to erase foreground pixels. Hold Space to pan.</template>
            <template v-else-if="activeTool === 'restore'">Drag to restore original pixels. Hold Space to pan.</template>
            <template v-else>Drag to pan. Scroll or pinch to zoom.</template>
          </p>
          <button
            v-if="!comparing"
            type="button"
            class="text-btn bg-hold-btn"
            @pointerdown="holdingOriginal = true"
            @pointerup="holdingOriginal = false"
            @pointerleave="holdingOriginal = false"
            @pointercancel="holdingOriginal = false"
          >
            Hold for original
          </button>
        </div>
      </div>
    </template>

    <!-- 1. Removal Mode Segmented Control -->
    <div class="bg-segmented" role="tablist" aria-label="Background removal mode">
      <button
        type="button"
        role="tab"
        :aria-selected="mode === 'auto'"
        :class="{ active: mode === 'auto' }"
        :disabled="!wasmSupported"
        @click="setMode('auto')"
      >
        Auto
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="mode === 'manual'"
        :class="{ active: mode === 'manual' }"
        @click="setMode('manual')"
      >
        Manual
      </button>
    </div>

    <!-- 2A. Auto Mode Controls -->
    <div v-if="mode === 'auto'" class="bg-section">
      <button
        type="button"
        class="primary bg-ai-btn"
        :disabled="busy || !source"
        @click="runAutoRemoval"
      >
        {{ aiRunning ? (aiStageLabel || 'Removing background…') : 'Remove background' }}
      </button>
      <p v-if="!aiModelReady && !aiRunning" class="soft">
        First run downloads about 16 MB (4.4 MB U²-NetP model + WASM runtime), which your browser may cache for later. All processing stays on your device.
      </p>
      <div v-if="aiError" class="bg-error-box" role="alert">
        <p>{{ aiError }}</p>
        <div class="bg-error-actions">
          <button type="button" class="secondary" @click="runAutoRemoval">Retry</button>
          <button type="button" class="text-btn" @click="switchToManual">Switch to Manual</button>
        </div>
      </div>
      <p class="soft">
        After automatic removal, use the Erase or Restore brushes above to touch up hair, shadows, or edges.
      </p>
    </div>

    <!-- 2B. Manual Mode Controls -->
    <div v-else class="bg-section">
      <label>
        Removal method
        <select v-model="scope" name="scope">
          <option value="edges">Remove from edges</option>
          <option value="global">Remove similar colours everywhere</option>
          <option value="seed">Remove selected area</option>
        </select>
      </label>
      <p class="soft">{{ scopeDescription }}</p>

      <div class="bg-color-row">
        <label class="bg-color-swatch-label">
          Colour
          <input v-model="key" type="color" name="key" aria-label="Remove colour">
        </label>
        <label class="bg-hex-label">
          HEX
          <input
            :value="keyHexInput"
            type="text"
            name="keyHex"
            maxlength="7"
            spellcheck="false"
            aria-label="Remove colour HEX"
            @input="onKeyHexInput(($event.target as HTMLInputElement).value)"
          >
        </label>
      </div>

      <label>
        Tolerance <output>{{ tolerance }}%</output>
        <input
          v-model.number="tolerance"
          type="range"
          min="0"
          max="100"
          aria-label="Tolerance"
          @pointerdown="onManualSliderStart"
          @focus="onManualSliderStart"
          @change="onManualSliderCommit"
        >
      </label>
      <label>
        Softness <output>{{ softness }}%</output>
        <input
          v-model.number="softness"
          type="range"
          min="0"
          max="40"
          aria-label="Softness"
          @pointerdown="onManualSliderStart"
          @focus="onManualSliderStart"
          @change="onManualSliderCommit"
        >
      </label>
      <button type="button" class="text-btn" @click="resetManualSettings">Reset manual settings</button>
    </div>

    <!-- 3. Brush Controls (only visible when a brush is active) -->
    <div v-if="brushActive" class="bg-section">
      <p class="bg-section-title">{{ activeTool === 'erase' ? 'Erase brush' : 'Restore brush' }}</p>
      <label>
        Brush size <output>{{ brushSize }} px</output>
        <input v-model.number="brushSize" type="range" min="2" max="120" aria-label="Brush size">
      </label>
      <label>
        Hardness <output>{{ brushHardness }}%</output>
        <input v-model.number="brushHardness" type="range" min="0" max="100" aria-label="Brush hardness">
      </label>
    </div>

    <!-- 4. Collapsible Edge Refinement -->
    <details class="bg-details">
      <summary>Refine edges</summary>
      <div class="bg-details-body">
        <label>
          Feather <output>{{ refine.feather }} px</output>
          <input v-model.number="refine.feather" type="range" min="0" max="15" aria-label="Feather">
        </label>
        <label>
          Smooth <output>{{ refine.smooth }} px</output>
          <input v-model.number="refine.smooth" type="range" min="0" max="10" aria-label="Smooth">
        </label>
        <label>
          Expand / contract <output>{{ refine.expand > 0 ? '+' + refine.expand : refine.expand }} px</output>
          <input v-model.number="refine.expand" type="range" min="-10" max="10" aria-label="Expand / contract">
        </label>
        <button type="button" class="text-btn" :disabled="!hasRefinement" @click="resetRefinement">
          Reset refinement
        </button>
      </div>
    </details>

    <!-- 5. Background Replacement -->
    <div class="bg-section">
      <p class="bg-section-title">Background</p>
      <div class="bg-options-grid" role="radiogroup" aria-label="Background type">
        <button
          type="button"
          class="bg-opt"
          :class="{ active: bgMode === 'transparent' }"
          :aria-pressed="bgMode === 'transparent'"
          @click="bgMode = 'transparent'"
        >
          <span class="bg-opt-swatch checker" aria-hidden="true" />
          <span>Transparent</span>
        </button>
        <button
          type="button"
          class="bg-opt"
          :class="{ active: bgMode === 'solid' }"
          :aria-pressed="bgMode === 'solid'"
          @click="bgMode = 'solid'"
        >
          <span class="bg-opt-swatch" :style="{ background: bgColor }" aria-hidden="true" />
          <span>Solid</span>
        </button>
        <button
          type="button"
          class="bg-opt"
          :class="{ active: bgMode === 'image' }"
          :aria-pressed="bgMode === 'image'"
          @click="bgMode = 'image'"
        >
          <span class="bg-opt-swatch bg-opt-icon" aria-hidden="true"><SiteIcon name="photo" /></span>
          <span>Image</span>
        </button>
        <button
          type="button"
          class="bg-opt"
          :class="{ active: bgMode === 'blur' }"
          :aria-pressed="bgMode === 'blur'"
          @click="bgMode = 'blur'"
        >
          <span class="bg-opt-swatch bg-opt-icon" aria-hidden="true"><SiteIcon name="contrast" /></span>
          <span>Blur</span>
        </button>
      </div>

      <!-- Solid colour controls -->
      <div v-if="bgMode === 'solid'" class="bg-subpanel">
        <div class="bg-swatches">
          <button
            v-for="swatch in SOLID_SWATCHES"
            :key="swatch"
            type="button"
            class="bg-swatch"
            :class="{ active: bgColor.toLowerCase() === swatch }"
            :style="{ background: swatch }"
            :aria-label="'Set background to ' + swatch"
            @click="bgColor = swatch; bgColorHex = swatch"
          />
        </div>
        <div class="bg-color-row">
          <label class="bg-color-swatch-label">
            Custom
            <input v-model="bgColor" type="color" name="fill" aria-label="Custom background colour">
          </label>
          <label class="bg-hex-label">
            HEX
            <input
              :value="bgColorHex"
              type="text"
              name="fillHex"
              maxlength="7"
              spellcheck="false"
              aria-label="Background colour HEX"
              @input="onBgHexInput(($event.target as HTMLInputElement).value)"
            >
          </label>
        </div>
      </div>

      <!-- Custom image controls -->
      <div v-if="bgMode === 'image'" class="bg-subpanel">
        <input
          ref="bgFileInput"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          class="sr-only"
          @change="onBgFileChange"
        >
        <button type="button" class="secondary" @click="bgFileInput?.click()">
          {{ bgImage ? 'Change background image' : 'Choose background image' }}
        </button>
        <p v-if="bgImageName" class="soft">{{ bgImageName }}</p>
        <template v-if="bgImage">
          <label>
            Fit
            <select v-model="bgFit" name="bgFit">
              <option value="cover">Cover</option>
              <option value="contain">Contain</option>
            </select>
          </label>
          <label>
            Position X <output>{{ bgOffsetX }}%</output>
            <input v-model.number="bgOffsetX" type="range" min="0" max="100" aria-label="Background position X">
          </label>
          <label>
            Position Y <output>{{ bgOffsetY }}%</output>
            <input v-model.number="bgOffsetY" type="range" min="0" max="100" aria-label="Background position Y">
          </label>
        </template>
      </div>

      <!-- Blurred original controls -->
      <div v-if="bgMode === 'blur'" class="bg-subpanel">
        <label>
          Blur intensity <output>{{ bgBlur }} px</output>
          <input v-model.number="bgBlur" type="range" min="2" max="30" aria-label="Blur intensity">
        </label>
      </div>
    </div>

    <!-- 6. Export Settings -->
    <div class="bg-section">
      <label>
        Save as
        <select v-model="format" name="fmt">
          <option value="png">PNG (transparent)</option>
          <option value="webp">WebP (transparent)</option>
          <option value="jpeg">JPG (opaque)</option>
        </select>
      </label>

      <div v-if="jpgNeedsOpaque" class="bg-notice-box">
        <p>JPG does not support transparency. A solid white background will be used unless you pick another colour.</p>
        <button type="button" class="text-btn" @click="applyWhiteForJpg">Use white background</button>
      </div>

      <label v-if="showQuality">
        Quality <output>{{ quality }}%</output>
        <input v-model.number="quality" type="range" min="50" max="100" aria-label="Export quality">
      </label>

      <p v-if="source" class="soft">
        Output: {{ source.width }} × {{ source.height }} px<template v-if="estimatedSize"> · {{ estimatedSize }}</template>
      </p>
    </div>
  </EditorChrome>
</template>
