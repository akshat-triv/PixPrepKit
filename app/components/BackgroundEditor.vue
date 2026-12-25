<script setup lang="ts">
import { alphaMask } from '~/lib/background-mask'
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

const props = defineProps<{ incoming: File[] }>()
const emit = defineEmits<{ consumed: [] }>()
const warn = inject<(message: string) => void>('toolWarn', () => {})
const { job, state, message, clear, selected, run, stillCurrent } = useJob()
const file = shallowRef<File>()
const preview = ref<HTMLCanvasElement>()
const source = shallowRef<ImageData>()
const mask = shallowRef<Uint8ClampedArray>()
const history = ref<Uint8ClampedArray[]>([])
const key = ref('#ffffff')
const tolerance = ref(12)
const softness = ref(0)
const scope = ref<'edges' | 'global' | 'seed'>('edges')
const seedX = ref(0)
const seedY = ref(0)
const tool = ref<'pick' | 'erase' | 'restore'>('pick')
const brushSize = ref(18)
const replace = ref(false)
const fill = ref('#ffffff')
const format = ref<StillFormat>('png')
const showOriginal = ref(false)
const computing = ref(false)
const painting = ref(false)
const loaded = computed(() => Boolean(file.value) && state.value !== 'idle')
const summary = computed(() => (source.value ? source.value.width + ' × ' + source.value.height + ' px' : ''))
const emptyMask = computed(() => Boolean(mask.value?.every((value) => value === 0)))
let worker: Worker | undefined
let workerGeneration = -1
let maskSerial = 0
let rebuildGen = 0
let rebuildQueue = Promise.resolve()

function hexRgb(value: string): [number, number, number] {
  return [1, 3, 5].map((i) => parseInt(value.slice(i, i + 2), 16)) as [number, number, number]
}

function dropWorker() {
  worker?.terminate()
  worker = undefined
  workerGeneration = -1
}

function ensureWorker() {
  if (worker && workerGeneration === job.generation) return worker
  dropWorker()
  worker = new Worker(new URL('../lib/mask.worker.ts', import.meta.url), { type: 'module' })
  workerGeneration = job.generation
  job.trackWorker(worker)
  return worker
}

function seedIndex(image: ImageData) {
  const x = Math.max(0, Math.min(image.width - 1, Math.round(seedX.value)))
  const y = Math.max(0, Math.min(image.height - 1, Math.round(seedY.value)))
  return y * image.width + x
}

async function computeMask(image: ImageData) {
  const rgb = hexRgb(key.value)
  const chosen = scope.value === 'seed' ? seedIndex(image) : scope.value
  const id = ++maskSerial
  const rgba = new Uint8ClampedArray(image.data)
  try {
    const active = ensureWorker()
    const alpha = await new Promise<Uint8ClampedArray>((resolve, reject) => {
      const onMessage = (event: MessageEvent<{ id: number; alpha?: Uint8ClampedArray; error?: string }>) => {
        if (event.data.id !== id) return
        active.removeEventListener('message', onMessage)
        if (event.data.error || !event.data.alpha) reject(new ImageError(event.data.error || 'Mask failed'))
        else resolve(event.data.alpha)
      }
      const onError = () => {
        active.removeEventListener('message', onMessage)
        reject(new ImageError('Mask failed'))
      }
      active.addEventListener('message', onMessage)
      active.addEventListener('error', onError, { once: true })
      active.postMessage({
        id,
        rgba,
        width: image.width,
        height: image.height,
        rgb,
        tolerance: tolerance.value / 100,
        softness: softness.value / 100,
        scope: chosen,
      })
    })
    if (id !== maskSerial) throw new DOMException('stale', 'AbortError')
    return alpha
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error
    if (id !== maskSerial) throw new DOMException('stale', 'AbortError')
    return alphaMask(image.data, image.width, image.height, rgb, tolerance.value / 100, softness.value / 100, chosen)
  }
}

function paint() {
  const canvas = preview.value
  const image = source.value
  const alpha = mask.value
  if (!canvas || !image || !alpha) return
  const scale = Math.min(1, 1400 / Math.max(image.width, image.height))
  canvas.width = Math.max(1, Math.round(image.width * scale))
  canvas.height = Math.max(1, Math.round(image.height * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  if (showOriginal.value) {
    const tmp = canvas2d(image.width, image.height)
    tmp.getContext('2d')!.putImageData(image, 0, 0)
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(tmp, 0, 0, canvas.width, canvas.height)
    tmp.width = 0
    return
  }
  const out = new ImageData(image.width, image.height)
  const bg = hexRgb(fill.value)
  for (let i = 0; i < alpha.length; i++) {
    const a = alpha[i]! / 255
    if (replace.value) {
      out.data[i * 4] = Math.round(image.data[i * 4]! * a + bg[0] * (1 - a))
      out.data[i * 4 + 1] = Math.round(image.data[i * 4 + 1]! * a + bg[1] * (1 - a))
      out.data[i * 4 + 2] = Math.round(image.data[i * 4 + 2]! * a + bg[2] * (1 - a))
      out.data[i * 4 + 3] = 255
    } else {
      out.data[i * 4] = image.data[i * 4]!
      out.data[i * 4 + 1] = image.data[i * 4 + 1]!
      out.data[i * 4 + 2] = image.data[i * 4 + 2]!
      out.data[i * 4 + 3] = alpha[i]!
    }
  }
  const tmp = canvas2d(image.width, image.height)
  tmp.getContext('2d')!.putImageData(out, 0, 0)
  if (replace.value) {
    ctx.fillStyle = fill.value
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  } else ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(tmp, 0, 0, canvas.width, canvas.height)
  tmp.width = 0
}

function describeMask() {
  if (!mask.value || !source.value) return
  const empty = mask.value.every((value) => value === 0)
  const unchanged = mask.value.every((value, i) => value === source.value!.data[i * 4 + 3])
  message.value = empty
    ? 'The mask is empty. Lower the tolerance or restore areas.'
    : unchanged
      ? 'No background pixels matched.'
      : ''
}

async function rebuildNow(gen: number) {
  if (!source.value) return
  try {
    const next = await computeMask(source.value)
    if (gen !== rebuildGen) return
    mask.value = next
    history.value = []
    paint()
    describeMask()
  } catch (error) {
    if (!(error instanceof DOMException && error.name === 'AbortError')) warn(publicMessage(error))
  } finally {
    if (gen === rebuildGen) computing.value = false
  }
}

function rebuild() {
  if (!source.value) return rebuildQueue
  const gen = ++rebuildGen
  computing.value = true
  rebuildQueue = rebuildQueue.then(
    () => rebuildNow(gen),
    () => rebuildNow(gen),
  )
  return rebuildQueue
}

async function load(files: File[]) {
  if (!files.length) return
  if (files.length > 1) return warn('Choose one image for this tool.')
  const id = job.start()
  selected()
  file.value = files[0]
  try {
    const decoded = await decodeImage(files[0]!, job.signal)
    if (decoded.width > 4096 || decoded.height > 4096 || decoded.width * decoded.height > 8_000_000)
      throw new ImageError('Use an image up to 4096 px per side and 8 megapixels for background removal.')
    const canvas = canvas2d(decoded.width, decoded.height)
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new ImageError('Could not read this image.')
    ctx.drawImage(decoded.bitmap, 0, 0)
    source.value = ctx.getImageData(0, 0, decoded.width, decoded.height)
    canvas.width = 0
    decoded.bitmap.close()
    seedX.value = 0
    seedY.value = 0
    await nextTick()
    await rebuild()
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

function reset() {
  file.value = undefined
  source.value = undefined
  mask.value = undefined
  history.value = []
  dropWorker()
  clear()
}

function imagePoint(event: PointerEvent) {
  const canvas = preview.value!
  const image = source.value!
  const box = canvas.getBoundingClientRect()
  const x = Math.max(0, Math.min(image.width - 1, Math.floor(((event.clientX - box.left) * image.width) / box.width)))
  const y = Math.max(0, Math.min(image.height - 1, Math.floor(((event.clientY - box.top) * image.height) / box.height)))
  return { x, y }
}

function stamp(x: number, y: number, mode: 'erase' | 'restore') {
  const image = source.value
  const current = mask.value
  if (!image || !current) return
  const radius = brushSize.value
  for (let yy = y - radius; yy <= y + radius; yy++) {
    for (let xx = x - radius; xx <= x + radius; xx++) {
      if (xx < 0 || yy < 0 || xx >= image.width || yy >= image.height) continue
      if ((xx - x) ** 2 + (yy - y) ** 2 > radius ** 2) continue
      const idx = yy * image.width + xx
      current[idx] = mode === 'erase' ? 0 : image.data[idx * 4 + 3]!
    }
  }
}

function pick(event: PointerEvent) {
  const image = source.value
  if (!image || computing.value) return
  const { x, y } = imagePoint(event)
  if (tool.value !== 'pick' || event.shiftKey) {
    if (!mask.value) return
    if (!painting.value) {
      history.value = [...history.value.slice(-7), new Uint8ClampedArray(mask.value)]
      painting.value = true
      preview.value?.setPointerCapture(event.pointerId)
    }
    stamp(x, y, tool.value === 'restore' && !event.shiftKey ? 'restore' : 'erase')
    paint()
    return
  }
  const i = (y * image.width + x) * 4
  if (image.data[i + 3] === 0) return
  seedX.value = x
  seedY.value = y
  key.value =
    '#' +
    [image.data[i], image.data[i + 1], image.data[i + 2]]
      .map((n) => n!.toString(16).padStart(2, '0'))
      .join('')
  if (scope.value === 'seed') void rebuild()
  else void rebuild()
}

function endPaint() {
  painting.value = false
}

function undo() {
  const previous = history.value.at(-1)
  if (!previous) return
  history.value = history.value.slice(0, -1)
  mask.value = new Uint8ClampedArray(previous)
  paint()
  describeMask()
}

function applySeed() {
  if (!source.value) return
  scope.value = 'seed'
  const i = seedIndex(source.value)
  const o = i * 4
  if (source.value.data[o + 3]) {
    key.value =
      '#' +
      [source.value.data[o], source.value.data[o + 1], source.value.data[o + 2]]
        .map((n) => n!.toString(16).padStart(2, '0'))
        .join('')
  }
  void rebuild()
}

function nudge(dx: number, dy: number) {
  if (!source.value) return
  seedX.value = Math.max(0, Math.min(source.value.width - 1, seedX.value + dx))
  seedY.value = Math.max(0, Math.min(source.value.height - 1, seedY.value + dy))
}

async function download() {
  await rebuildQueue
  if (!source.value || !mask.value) return
  if (mask.value.every((value) => value === 0)) {
    message.value = 'The mask is empty. Adjust the selection before download.'
    return
  }
  await run(async () => {
    const image = source.value!
    const alpha = mask.value!
    const canvas = canvas2d(image.width, image.height)
    const ctx = canvas.getContext('2d')!
    const out = new ImageData(image.width, image.height)
    const bg = hexRgb(fill.value)
    for (let i = 0; i < alpha.length; i++) {
      const a = alpha[i]! / 255
      if (replace.value) {
        out.data[i * 4] = Math.round(image.data[i * 4]! * a + bg[0] * (1 - a))
        out.data[i * 4 + 1] = Math.round(image.data[i * 4 + 1]! * a + bg[1] * (1 - a))
        out.data[i * 4 + 2] = Math.round(image.data[i * 4 + 2]! * a + bg[2] * (1 - a))
        out.data[i * 4 + 3] = 255
      } else {
        out.data[i * 4] = image.data[i * 4]!
        out.data[i * 4 + 1] = image.data[i * 4 + 1]!
        out.data[i * 4 + 2] = image.data[i * 4 + 2]!
        out.data[i * 4 + 3] = alpha[i]!
      }
    }
    ctx.putImageData(out, 0, 0)
    const chosen = replace.value ? format.value : 'png'
    const blob = await encodeRaster(canvas, chosen, 0.92)
    canvas.width = 0
    downloadBlob(
      blob,
      safeDownloadName(file.value?.name || 'image', replace.value ? '-background-replaced' : '-background-removed', chosen),
    )
    message.value = chosen.toUpperCase() + ' · ' + image.width + ' × ' + image.height + ' px · ' + formatBytes(blob.size)
  })
}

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
watch([tolerance, softness, scope, replace, fill], () => {
  if (source.value) void rebuild()
})
watch(showOriginal, () => {
  if (source.value) paint()
})
watch(key, () => {
  if (source.value) void rebuild()
})
onBeforeUnmount(reset)
</script>
<template>
  <EditorChrome
    :loaded="loaded"
    :summary="summary"
    :status="computing ? 'Updating the mask…' : message"
    :status-error="state === 'error'"
    :busy="state === 'processing' || computing"
    :download-disabled="emptyMask"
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
        @pointerdown="pick"
        @pointermove="painting ? pick($event) : undefined"
        @pointerup="endPaint"
        @pointercancel="endPaint"
        @keydown.left.prevent="nudge(-1, 0)"
        @keydown.right.prevent="nudge(1, 0)"
        @keydown.up.prevent="nudge(0, -1)"
        @keydown.down.prevent="nudge(0, 1)"
        @keydown.enter.prevent="applySeed"
      />
    </template>
    <p class="soft">
      Pick a background color in the preview. This is color matching, not subject recognition. Erase and restore edit the
      mask; restore recovers the original opacity.
    </p>
    <label class="check"><input v-model="showOriginal" type="checkbox" name="original"> Show original</label>
    <label>Remove color<input v-model="key" type="color" name="key"></label>
    <label>Tolerance <output>{{ tolerance }}%</output><input v-model.number="tolerance" type="range" min="0" max="100" aria-label="Tolerance"></label>
    <label>Softness <output>{{ softness }}%</output><input v-model.number="softness" type="range" min="0" max="40" aria-label="Softness"></label>
    <label>Selection
      <select v-model="scope" name="scope">
        <option value="edges">Connected to edges</option>
        <option value="global">All matching pixels</option>
        <option value="seed">Connected to click</option>
      </select>
    </label>
    <p v-if="scope === 'global'" class="soft">All matching pixels can remove subject colors that match the background.</p>
    <label>Pointer tool
      <select v-model="tool" name="tool">
        <option value="pick">Pick color</option>
        <option value="erase">Erase brush</option>
        <option value="restore">Restore brush</option>
      </select>
    </label>
    <label>Brush size<input v-model.number="brushSize" type="number" min="1" max="80" name="brushSize"></label>
    <label>Seed X<input v-model.number="seedX" type="number" min="0" name="seedX"></label>
    <label>Seed Y<input v-model.number="seedY" type="number" min="0" name="seedY"></label>
    <button type="button" class="secondary" @click="applySeed">Remove connected to seed</button>
    <button type="button" class="text-btn" :disabled="!history.length" @click="undo">Undo brush</button>
    <label class="check"><input v-model="replace" type="checkbox" name="replace"> Replace with solid color</label>
    <label>Replacement<input v-model="fill" type="color" name="fill"></label>
    <label v-if="replace">Save as
      <select v-model="format" name="fmt">
        <option value="png">PNG</option>
        <option value="jpeg">JPG</option>
        <option value="webp">WebP</option>
      </select>
    </label>
  </EditorChrome>
</template>
