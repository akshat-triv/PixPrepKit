<script setup lang="ts">
import { formatByteSize } from '~/lib/byte-format'
import {
  CROP_DEFAULTS,
  applyTransforms,
} from '~/lib/crop'
import {
  applyNumericPosition,
  applyNumericSize,
  clampRect,
  constrainRectToRatio,
  flipRectHorizontal,
  flipRectVertical,
  fullImageRect,
  largestRatioRect,
  moveRect,
  normalizeRotation,
  parseCustomRatio,
  parsePixelField,
  ratioValue,
  rectCenter,
  rotateRatioPreset,
  rotateRectClockwise,
  rotateRectCounterclockwise,
  storedFlipAxis,
  transformedImageSize,
  type CropRect,
  type CropRotation,
  type ImageSize,
  type RatioPreset,
} from '~/lib/crop-geometry'
import {
  canvas2d,
  decodeImage,
  detectEncoderSupport,
  downloadBlob,
  encodeRaster,
  publicMessage,
  safeDownloadName,
  type StillFormat,
} from '~/lib/image-io'
import { IMAGE_COPY } from '~/lib/image-copy'
import type { CropSnapshot } from '~/composables/useCropHistory'

const props = defineProps<{ incoming: File[] }>()
const emit = defineEmits<{ consumed: [] }>()
const warn = inject<(message: string) => void>('toolWarn', () => {})
const { job, state, message, clear, selected, run, stillCurrent } = useJob()
const chrome = ref<{ focusPicker: () => Promise<void> }>()
const { canUndo, canRedo, clear: clearHistory, record, undo: undoHistory, redo: redoHistory } = useCropHistory()
const workspace = ref<{ canvas?: HTMLCanvasElement; measure: () => void }>()
const file = shallowRef<File>()
/** Owned by the editing session, not the job: every job start or cancel closes the bitmaps it tracks. */
const sourceBitmap = shallowRef<ImageBitmap>()
const sourceW = ref(0)
const sourceH = ref(0)
const rotation = ref<CropRotation>(CROP_DEFAULTS.rotation)
const flipH = ref(CROP_DEFAULTS.flipH)
const flipV = ref(CROP_DEFAULTS.flipV)
const rect = ref<CropRect>({ x: 0, y: 0, width: 1, height: 1 })
const ratio = ref<RatioPreset>(CROP_DEFAULTS.ratio)
const customWidth = ref(CROP_DEFAULTS.customWidth)
const customHeight = ref(CROP_DEFAULTS.customHeight)
const format = ref<StillFormat>(CROP_DEFAULTS.format)
const quality = ref(CROP_DEFAULTS.quality)
const background = ref(CROP_DEFAULTS.background)
const support = ref({ jpeg: true, png: true, webp: true })
const widthText = ref('1')
const heightText = ref('1')
const xText = ref('0')
const yText = ref('0')
const focused = ref<'width' | 'height' | 'x' | 'y' | ''>('')
const fieldError = ref('')
const errorField = ref<'' | 'width' | 'height' | 'x' | 'y'>('')
const interacting = ref(false)
const advancedOpen = ref(false)
const resetting = ref(false)
const dragStart = ref<CropSnapshot>()
const committed = ref<CropSnapshot>()
const loaded = computed(() => Boolean(file.value) && state.value !== 'idle')
const view = computed<ImageSize>(() => transformedImageSize({ width: sourceW.value || 1, height: sourceH.value || 1 }, rotation.value))
const custom = computed(() => parseCustomRatio(customWidth.value, customHeight.value))
const ratioNumber = computed(() =>
  ratioValue(ratio.value, view.value, custom.value.ok ? custom.value.width : 1, custom.value.ok ? custom.value.height : 1),
)
const ratioLocked = computed(() => ratio.value !== 'free' && ratioNumber.value != null)
const summary = computed(() => {
  if (!file.value) return ''
  const original = 'Original: ' + sourceW.value + ' × ' + sourceH.value + ' px · ' + formatByteSize(file.value.size)
  if (view.value.width !== sourceW.value || view.value.height !== sourceH.value) {
    return original + ' · Transformed: ' + view.value.width + ' × ' + view.value.height + ' px'
  }
  return original
})
const outputLabel = computed(() => rect.value.width + ' × ' + rect.value.height + ' px · ' + (format.value === 'jpeg' ? 'JPG' : format.value.toUpperCase()))
const downloadDisabled = computed(() => state.value === 'processing' || !sourceBitmap.value || (ratio.value === 'custom' && !custom.value.ok))

function snapshot(): CropSnapshot {
  return {
    rect: { ...rect.value },
    rotation: rotation.value,
    flipH: flipH.value,
    flipV: flipV.value,
    ratio: ratio.value,
    customWidth: custom.value.ok ? custom.value.width : 1,
    customHeight: custom.value.ok ? custom.value.height : 1,
  }
}

function syncFields() {
  if (focused.value !== 'width') widthText.value = String(rect.value.width)
  if (focused.value !== 'height') heightText.value = String(rect.value.height)
  if (focused.value !== 'x') xText.value = String(rect.value.x)
  if (focused.value !== 'y') yText.value = String(rect.value.y)
}

function rememberCommit() {
  committed.value = snapshot()
}

function setRect(next: CropRect, commit = false, previous = committed.value || snapshot()) {
  rect.value = clampRect(view.value, next)
  syncFields()
  if (commit) {
    record(previous, snapshot())
    rememberCommit()
  }
}

function restoreDefaults() {
  ratio.value = CROP_DEFAULTS.ratio
  format.value = support.value[CROP_DEFAULTS.format] ? CROP_DEFAULTS.format : 'jpeg'
  quality.value = CROP_DEFAULTS.quality
  background.value = CROP_DEFAULTS.background
  rotation.value = CROP_DEFAULTS.rotation
  flipH.value = CROP_DEFAULTS.flipH
  flipV.value = CROP_DEFAULTS.flipV
  customWidth.value = CROP_DEFAULTS.customWidth
  customHeight.value = CROP_DEFAULTS.customHeight
  advancedOpen.value = false
  fieldError.value = ''
}

function restoreSnapshot(next: CropSnapshot) {
  rotation.value = next.rotation
  flipH.value = next.flipH
  flipV.value = next.flipV
  ratio.value = next.ratio
  customWidth.value = String(next.customWidth)
  customHeight.value = String(next.customHeight)
  rect.value = clampRect(view.value, next.rect)
  syncFields()
  rememberCommit()
  void drawPreview()
}

async function drawPreview() {
  const bitmap = sourceBitmap.value
  const exposed = workspace.value?.canvas as HTMLCanvasElement | { value?: HTMLCanvasElement } | undefined
  const canvas = exposed instanceof HTMLCanvasElement ? exposed : exposed?.value
  if (!bitmap || !canvas) return
  const transformed = applyTransforms(bitmap, { w: bitmap.width, h: bitmap.height }, rotation.value, flipH.value, flipV.value)
  const scale = Math.min(1, 1400 / Math.max(transformed.width, transformed.height))
  canvas.width = Math.max(1, Math.round(transformed.width * scale))
  canvas.height = Math.max(1, Math.round(transformed.height * scale))
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(transformed, 0, 0, canvas.width, canvas.height)
  }
  transformed.width = 0
  await nextTick()
  workspace.value?.measure()
}

function applyPreset(preset: RatioPreset) {
  const previous = committed.value || snapshot()
  ratio.value = preset
  if (preset === 'free') {
    record(previous, snapshot())
    rememberCommit()
    return
  }
  const value = ratioValue(preset, view.value, custom.value.ok ? custom.value.width : 1, custom.value.ok ? custom.value.height : 1)
  if (value == null) return
  setRect(largestRatioRect(view.value, value, rectCenter(rect.value)), true, previous)
}

function resetCrop() {
  const previous = committed.value || snapshot()
  if (ratio.value === 'free' || ratioNumber.value == null) setRect(fullImageRect(view.value), true, previous)
  else setRect(largestRatioRect(view.value, ratioNumber.value), true, previous)
  fieldError.value = ''
  message.value = ''
}

function rotate(delta: number) {
  const previous = snapshot()
  if (delta > 0) {
    const next = rotateRectClockwise(view.value, rect.value)
    rotation.value = normalizeRotation(rotation.value + 90)
    ratio.value = rotateRatioPreset(ratio.value)
    if (ratio.value === 'custom') {
      const width = customWidth.value
      customWidth.value = customHeight.value
      customHeight.value = width
    }
    rect.value = next.rect
  } else {
    const next = rotateRectCounterclockwise(view.value, rect.value)
    rotation.value = normalizeRotation(rotation.value - 90)
    ratio.value = rotateRatioPreset(ratio.value)
    if (ratio.value === 'custom') {
      const width = customWidth.value
      customWidth.value = customHeight.value
      customHeight.value = width
    }
    rect.value = next.rect
  }
  if (ratio.value === 'original' && ratioNumber.value != null) {
    rect.value = constrainRectToRatio(view.value, rect.value, ratioNumber.value)
  }
  syncFields()
  record(previous, snapshot())
  rememberCommit()
  void drawPreview()
}

function flip(axis: 'h' | 'v') {
  const previous = snapshot()
  const stored = storedFlipAxis(rotation.value, axis)
  if (stored === 'h') flipH.value = !flipH.value
  else flipV.value = !flipV.value
  rect.value = axis === 'h' ? flipRectHorizontal(view.value, rect.value) : flipRectVertical(view.value, rect.value)
  syncFields()
  record(previous, snapshot())
  rememberCommit()
  void drawPreview()
}

function undo() {
  const previous = undoHistory(snapshot())
  if (previous) restoreSnapshot(previous)
}

function redo() {
  const next = redoHistory(snapshot())
  if (next) restoreSnapshot(next)
}

function onLiveRect(next: CropRect) {
  rect.value = clampRect(view.value, next)
  syncFields()
}

function onCommitRect(next: CropRect) {
  const previous = dragStart.value || snapshot()
  setRect(next, true, previous)
  dragStart.value = undefined
}

function onCancelRect() {
  if (dragStart.value) restoreSnapshot(dragStart.value)
  dragStart.value = undefined
}

function onActive(value: boolean) {
  interacting.value = value
  if (value) dragStart.value = snapshot()
}

function onNudge(dx: number, dy: number) {
  setRect(moveRect(view.value, rect.value, dx, dy), true)
}

function fieldText(field: 'width' | 'height' | 'x' | 'y') {
  return field === 'width' ? widthText.value : field === 'height' ? heightText.value : field === 'x' ? xText.value : yText.value
}

function applyField(field: 'width' | 'height' | 'x' | 'y', commit: boolean) {
  const max = field === 'width' || field === 'x' ? view.value.width : view.value.height
  const parsed = parsePixelField(fieldText(field), field === 'x' || field === 'y' ? max : Math.max(1, max))
  if (!parsed.ok) return false
  fieldError.value = ''
  if (field === 'width' || field === 'height') {
    const value = Math.max(1, parsed.value)
    setRect(
      applyNumericSize(view.value, rect.value, field === 'width' ? { width: value } : { height: value }, ratioLocked.value ? ratioNumber.value : null),
      commit,
    )
  } else {
    setRect(applyNumericPosition(view.value, rect.value, field === 'x' ? { x: parsed.value } : { y: parsed.value }), commit)
  }
  return true
}

function onFieldInput(field: 'width' | 'height' | 'x' | 'y') {
  applyField(field, false)
}

function commitField(field: 'width' | 'height' | 'x' | 'y') {
  focused.value = ''
  if (!applyField(field, true)) {
    fieldError.value = 'Enter a valid pixel value.'
    errorField.value = field
    syncFields()
    return
  }
  syncFields()
}

function unlockRatio() {
  if (ratio.value === 'free') return
  const previous = snapshot()
  ratio.value = 'free'
  record(previous, snapshot())
  rememberCommit()
}

function lockRatio() {
  if (ratio.value !== 'free') return
  const previous = snapshot()
  ratio.value = 'custom'
  customWidth.value = String(rect.value.width)
  customHeight.value = String(rect.value.height)
  record(previous, snapshot())
  rememberCommit()
}

function releaseSource() {
  sourceBitmap.value?.close()
  sourceBitmap.value = undefined
}

async function load(files: File[]) {
  if (!files.length) return
  if (files.length > 1) return warn(IMAGE_COPY.single)
  const id = job.start()
  // An image that is already open stays until the new one has decoded.
  const replacing = Boolean(sourceBitmap.value)
  if (!replacing) file.value = files[0]
  if (!replacing || state.value === 'processing') selected()
  try {
    const decoded = await decodeImage(files[0]!, job.signal)
    if (!stillCurrent(id)) {
      decoded.bitmap.close()
      return
    }
    releaseSource()
    file.value = files[0]
    restoreDefaults()
    clearHistory()
    sourceBitmap.value = decoded.bitmap
    sourceW.value = decoded.width
    sourceH.value = decoded.height
    rect.value = fullImageRect({ width: decoded.width, height: decoded.height })
    syncFields()
    rememberCommit()
    await nextTick()
    await drawPreview()
    if (!stillCurrent(id)) return
    selected()
  } catch (error) {
    if (!stillCurrent(id)) return
    if (!replacing) reset()
    warn(publicMessage(error))
  }
}

async function sample() {
  const id = job.start()
  try {
    const response = await fetch('/assets/print-0.webp', { signal: job.signal })
    if (!response.ok) throw new Error('sample')
    const photo = await response.blob()
    if (!stillCurrent(id)) return
    await load([new File([photo], 'Alps.webp', { type: photo.type || 'image/webp' })])
  } catch {
    if (!stillCurrent(id)) return
    warn('Could not load the sample. Choose a file from your device.')
  }
}

function reset() {
  resetting.value = true
  job.cancel()
  releaseSource()
  file.value = undefined
  sourceW.value = 0
  sourceH.value = 0
  restoreDefaults()
  clearHistory()
  interacting.value = false
  dragStart.value = undefined
  rect.value = { x: 0, y: 0, width: 1, height: 1 }
  clear()
  void nextTick(() => {
    resetting.value = false
  })
}

function startOver() {
  reset()
  void chrome.value?.focusPicker()
}

/** Full-size crop on its own canvas. Runs synchronously, so the session bitmap cannot close partway through. */
function renderCrop(bitmap: ImageBitmap) {
  const transformed = applyTransforms(bitmap, { w: bitmap.width, h: bitmap.height }, rotation.value, flipH.value, flipV.value)
  try {
    const crop = clampRect({ width: transformed.width, height: transformed.height }, rect.value)
    const canvas = canvas2d(crop.width, crop.height)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas')
    if (format.value === 'jpeg') {
      ctx.fillStyle = background.value
      ctx.fillRect(0, 0, crop.width, crop.height)
    }
    ctx.drawImage(transformed, crop.x, crop.y, crop.width, crop.height, 0, 0, crop.width, crop.height)
    return canvas
  } finally {
    transformed.width = 0
  }
}

async function download() {
  const source = file.value
  const bitmap = sourceBitmap.value
  if (!source || !bitmap || downloadDisabled.value) return
  if (!support.value[format.value]) {
    message.value = "Your browser doesn't support this output format."
    return
  }
  await run(async ({ id }) => {
    const canvas = renderCrop(bitmap)
    const { width, height } = canvas
    const type = format.value
    try {
      const blob = await encodeRaster(canvas, type, type === 'png' ? 1 : quality.value / 100)
      if (!stillCurrent(id)) return
      downloadBlob(blob, safeDownloadName(source.name, '-pixprep', type))
      message.value = width + ' × ' + height + ' px · ' + formatByteSize(blob.size)
    } finally {
      canvas.width = 0
    }
  })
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

watch(() => props.incoming, (files) => {
  if (files.length) {
    void load(files)
    emit('consumed')
  }
}, { immediate: true })

function applyCustomRatio() {
  if (ratio.value !== 'custom' || !custom.value.ok) return
  applyPreset('custom')
}

watch([format, quality, background, rect, rotation, flipH, flipV], () => {
  if (resetting.value || interacting.value) return
  if (state.value === 'processing') {
    job.cancel()
    selected()
  }
  if (state.value === 'results') message.value = ''
})

onMounted(async () => {
  support.value = await detectEncoderSupport()
  if (!support.value[format.value]) format.value = support.value.png ? 'png' : 'jpeg'
  window.addEventListener('keydown', onWindowKey)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onWindowKey)
  reset()
})
</script>
<template>
  <EditorChrome
    ref="chrome"
    :loaded="loaded"
    :summary="summary"
    :status="message"
    :status-error="state === 'error'"
    :busy="state === 'processing'"
    :download-disabled="downloadDisabled"
    primary-label="Download cropped image"
    @sample="sample"
    @reset="startOver"
    @submit="download"
  >
    <template #preview>
      <div class="crop-preview">
        <CropToolbar
          :can-undo="canUndo"
          :can-redo="canRedo"
          @rotate="rotate"
          @flip="flip"
          @reset="resetCrop"
          @undo="undo"
          @redo="redo"
        />
        <CropWorkspace
          ref="workspace"
          :image="view"
          :rect="rect"
          :ratio="ratioLocked ? ratioNumber : null"
          @change="onLiveRect"
          @commit="onCommitRect"
          @cancel="onCancelRect"
          @active="onActive"
          @nudge="onNudge"
        />
        <p class="soft crop-help">Drag inside the selection to move it. Drag an edge or corner to resize it.</p>
      </div>
    </template>
    <CropAspectRatioSelector
      v-model:ratio="ratio"
      v-model:custom-width="customWidth"
      v-model:custom-height="customHeight"
      @change="applyPreset"
      @swap="applyPreset(ratio)"
      @custom="applyCustomRatio"
    />
    <div class="field-row">
      <label>
        Width (px)
        <input
          v-model="widthText"
          type="text"
          name="width"
          inputmode="numeric"
          :aria-describedby="fieldError && errorField === 'width' ? 'crop-field-error' : undefined"
          @focus="focused = 'width'"
          @input="onFieldInput('width')"
          @blur="commitField('width')"
          @keydown.enter.prevent="commitField('width')"
        >
      </label>
      <label>
        Height (px)
        <input
          v-model="heightText"
          type="text"
          name="height"
          inputmode="numeric"
          :aria-describedby="fieldError && errorField === 'height' ? 'crop-field-error' : undefined"
          @focus="focused = 'height'"
          @input="onFieldInput('height')"
          @blur="commitField('height')"
          @keydown.enter.prevent="commitField('height')"
        >
      </label>
    </div>
    <p class="soft crop-lock">
      <template v-if="ratioLocked">Aspect ratio locked to {{ ratio === 'custom' ? customWidth + ':' + customHeight : ratio === 'original' ? 'original' : ratio }}.</template>
      <template v-else>Width and height can change independently.</template>
      <button v-if="ratioLocked" type="button" class="text-btn" @click="unlockRatio">Unlock</button>
      <button v-else type="button" class="text-btn" @click="lockRatio">Lock current ratio</button>
    </p>
    <p v-if="fieldError" id="crop-field-error" class="error" role="alert">{{ fieldError }}</p>
    <details class="crop-advanced" :open="advancedOpen" @toggle="advancedOpen = ($event.target as HTMLDetailsElement).open">
      <summary>Position</summary>
      <div class="field-row">
        <label>
          X (px)
          <input
            v-model="xText"
            type="text"
            name="x"
            inputmode="numeric"
            :aria-describedby="fieldError && errorField === 'x' ? 'crop-field-error' : undefined"
            @focus="focused = 'x'"
            @input="onFieldInput('x')"
            @blur="commitField('x')"
            @keydown.enter.prevent="commitField('x')"
          >
        </label>
        <label>
          Y (px)
          <input
            v-model="yText"
            type="text"
            name="y"
            inputmode="numeric"
            :aria-describedby="fieldError && errorField === 'y' ? 'crop-field-error' : undefined"
            @focus="focused = 'y'"
            @input="onFieldInput('y')"
            @blur="commitField('y')"
            @keydown.enter.prevent="commitField('y')"
          >
        </label>
      </div>
    </details>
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
    <label v-if="format === 'jpeg'" class="check">
      JPEG background
      <input v-model="background" type="color" name="background">
    </label>
    <p v-if="format === 'jpeg'" class="soft">Transparent pixels are filled with the JPEG background. White is the default.</p>
    <p class="soft">{{ outputLabel }}</p>
  </EditorChrome>
</template>
