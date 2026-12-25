<script setup lang="ts">
import { applyTransforms, clampCrop, ratioSize, transformedSize, type RatioName } from '~/lib/crop'
import {
  canvas2d,
  decodeImage,
  downloadBlob,
  encodeRaster,
  formatBytes,
  publicMessage,
  safeDownloadName,
  type StillFormat,
} from '~/lib/image-io'

const props = defineProps<{ incoming: File[] }>()
const emit = defineEmits<{ consumed: [] }>()
const warn = inject<(message: string) => void>('toolWarn', () => {})
const { job, state, message, clear, selected, run, stillCurrent } = useJob()
const file = shallowRef<File>()
const preview = ref<HTMLCanvasElement>()
const sourceW = ref(0)
const sourceH = ref(0)
const rotation = ref(0)
const flipH = ref(false)
const flipV = ref(false)
const rect = reactive({ x: 0, y: 0, w: 1, h: 1 })
const ratio = ref<RatioName>('free')
const format = ref<StillFormat>('png')
const quality = ref(92)
const background = ref('#ffffff')
const notice = ref('')
const loaded = computed(() => Boolean(file.value) && state.value !== 'idle')
const view = computed(() => transformedSize({ w: sourceW.value || 1, h: sourceH.value || 1 }, rotation.value))
const summary = computed(() =>
  file.value ? formatBytes(file.value.size) + ' original · ' + rect.w + ' × ' + rect.h + ' px' : '',
)

function resetSelection(announce = false) {
  const box = view.value
  Object.assign(rect, { x: 0, y: 0, w: box.w, h: box.h })
  if (ratio.value !== 'free') applyRatio()
  if (announce) {
    notice.value = 'The crop selection was reset after the transform.'
    message.value = notice.value
  }
}

function applyRatio() {
  const box = view.value
  if (ratio.value === 'free') return
  const value = ratio.value === 'original' ? box.w / box.h : { '1:1': 1, '4:3': 4 / 3, '3:2': 3 / 2, '16:9': 16 / 9, '9:16': 9 / 16, '4:5': 4 / 5 }[ratio.value]
  Object.assign(rect, ratioSize(box, value))
}

function clamp() {
  Object.assign(rect, clampCrop(view.value, rect))
}

async function draw() {
  if (!file.value) return
  const decoded = await decodeImage(file.value, job.signal)
  job.trackBitmap(decoded.bitmap)
  sourceW.value = decoded.width
  sourceH.value = decoded.height
  const transformed = applyTransforms(decoded.bitmap, { w: decoded.width, h: decoded.height }, rotation.value, flipH.value, flipV.value)
  clamp()
  await nextTick()
  const canvas = preview.value
  if (canvas) {
    const scale = Math.min(1, 1400 / Math.max(transformed.width, transformed.height))
    canvas.width = Math.max(1, Math.round(transformed.width * scale))
    canvas.height = Math.max(1, Math.round(transformed.height * scale))
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.drawImage(transformed, 0, 0, canvas.width, canvas.height)
      ctx.strokeStyle = '#ff5b24'
      ctx.lineWidth = 2
      ctx.strokeRect(rect.x * scale, rect.y * scale, rect.w * scale, rect.h * scale)
    }
  }
  transformed.width = 0
  job.releaseBitmap(decoded.bitmap)
}

async function load(files: File[]) {
  if (!files.length) return
  if (files.length > 1) return warn('Choose one image for this tool.')
  const id = job.start()
  selected()
  file.value = files[0]
  rotation.value = 0
  flipH.value = false
  flipV.value = false
  notice.value = ''
  try {
    const decoded = await decodeImage(files[0]!, job.signal)
    sourceW.value = decoded.width
    sourceH.value = decoded.height
    decoded.bitmap.close()
    resetSelection()
    await draw()
    if (!stillCurrent(id)) return
    selected()
  } catch (error) {
    if (!stillCurrent(id)) return
    reset()
    warn(publicMessage(error))
  }
}

async function sample() {
  try {
    const response = await fetch('/assets/print-0.webp')
    if (!response.ok) throw new Error('sample')
    const photo = await response.blob()
    await load([new File([photo], 'Alps.webp', { type: photo.type || 'image/webp' })])
  } catch {
    warn('Could not load the sample. Choose a file from your device.')
  }
}

function reset() {
  file.value = undefined
  rotation.value = 0
  flipH.value = false
  flipV.value = false
  notice.value = ''
  clear()
}

function rotate(delta: number) {
  rotation.value = (rotation.value + delta + 360) % 360
  resetSelection(true)
  void draw()
}
function flip(axis: 'h' | 'v') {
  if (axis === 'h') flipH.value = !flipH.value
  else flipV.value = !flipV.value
  resetSelection(true)
  void draw()
}

function onKey(event: KeyboardEvent) {
  const step = event.shiftKey ? 10 : 1
  if (event.key === 'ArrowLeft') rect.x -= step
  else if (event.key === 'ArrowRight') rect.x += step
  else if (event.key === 'ArrowUp') rect.y -= step
  else if (event.key === 'ArrowDown') rect.y += step
  else return
  event.preventDefault()
  clamp()
  void draw()
}

function pointer(event: PointerEvent) {
  const canvas = preview.value
  if (!canvas) return
  const box = canvas.getBoundingClientRect()
  const scaleX = view.value.w / box.width
  const scaleY = view.value.h / box.height
  const x = (event.clientX - box.left) * scaleX
  const y = (event.clientY - box.top) * scaleY
  rect.x = Math.round(x - rect.w / 2)
  rect.y = Math.round(y - rect.h / 2)
  clamp()
  void draw()
}

async function download() {
  const source = file.value
  if (!source) return
  await run(async ({ signal }) => {
    const decoded = await decodeImage(source, signal)
    job.trackBitmap(decoded.bitmap)
    try {
      const transformed = applyTransforms(decoded.bitmap, { w: decoded.width, h: decoded.height }, rotation.value, flipH.value, flipV.value)
      const crop = clampCrop({ w: transformed.width, h: transformed.height }, rect)
      const canvas = canvas2d(crop.w, crop.h)
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('canvas')
      if (format.value === 'jpeg') {
        ctx.fillStyle = background.value
        ctx.fillRect(0, 0, crop.w, crop.h)
      }
      ctx.drawImage(transformed, crop.x, crop.y, crop.w, crop.h, 0, 0, crop.w, crop.h)
      const blob = await encodeRaster(canvas, format.value, format.value === 'png' ? 1 : quality.value / 100)
      canvas.width = 0
      transformed.width = 0
      downloadBlob(blob, safeDownloadName(source.name, '-pixprep', format.value))
      message.value = crop.w + ' × ' + crop.h + ' px · ' + formatBytes(blob.size)
    } finally {
      job.releaseBitmap(decoded.bitmap)
    }
  })
}

watch(() => props.incoming, (files) => {
  if (files.length) {
    void load(files)
    emit('consumed')
  }
}, { immediate: true })

watch([() => rect.x, () => rect.y, () => rect.w, () => rect.h], () => {
  clamp()
  if (file.value && state.value !== 'processing') void draw()
})
watch(ratio, () => {
  applyRatio()
  if (file.value && state.value !== 'processing') void draw()
})

onBeforeUnmount(reset)
</script>
<template>
  <EditorChrome
    :loaded="loaded"
    :summary="summary"
    :status="message || notice"
    :status-error="state === 'error'"
    :busy="state === 'processing'"
    @sample="sample"
    @reset="reset"
    @submit="download"
  >
    <template #preview>
      <canvas
        id="preview"
        ref="preview"
        class="checker"
        tabindex="0"
        aria-label="Image preview"
        @pointerdown="pointer"
        @keydown="onKey"
      />
    </template>
    <div class="field-row">
      <label>X (px)<input v-model.number="rect.x" type="number" name="x" min="0"></label>
      <label>Y (px)<input v-model.number="rect.y" type="number" name="y" min="0"></label>
    </div>
    <div class="field-row">
      <label>Width (px)<input v-model.number="rect.w" type="number" name="width" min="1"></label>
      <label>Height (px)<input v-model.number="rect.h" type="number" name="height" min="1"></label>
    </div>
    <label>
      Aspect ratio
      <select v-model="ratio" name="ratio">
        <option value="free">Freeform</option>
        <option value="original">Original</option>
        <option value="1:1">1:1</option>
        <option value="4:3">4:3</option>
        <option value="3:2">3:2</option>
        <option value="16:9">16:9</option>
        <option value="9:16">9:16</option>
        <option value="4:5">4:5</option>
      </select>
    </label>
    <div class="field-row">
      <button type="button" class="secondary" @click="rotate(-90)">Rotate left</button>
      <button type="button" class="secondary" @click="rotate(90)">Rotate right</button>
    </div>
    <div class="field-row">
      <button type="button" class="secondary" @click="flip('h')">Flip horizontal</button>
      <button type="button" class="secondary" @click="flip('v')">Flip vertical</button>
    </div>
    <label>
      Save as
      <select v-model="format" name="fmt">
        <option value="png">PNG</option>
        <option value="jpeg">JPG</option>
        <option value="webp">WebP</option>
      </select>
    </label>
    <p class="soft">Arrow keys move the crop. Numeric fields set exact transformed pixels.</p>
  </EditorChrome>
</template>
