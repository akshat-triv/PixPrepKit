<script setup lang="ts">
import { alphaMask } from '~/lib/background-mask'
import { overlayRect } from '~/lib/image-math'
import { ARCHIVE_NAMES } from '~/lib/batch-download'
import {
  canvas2d,
  decodeImage,
  encodeRaster,
  ImageError,
  publicMessage,
  safeDownloadName,
  type StillFormat,
} from '~/lib/image-io'
import { queueItemToListItem } from '~/lib/image-list'

const props = defineProps<{ incoming: File[] }>()
const emit = defineEmits<{ consumed: [] }>()
const warn = inject<(message: string) => void>('toolWarn', () => {})
const { job, state, message, clear, selected, run, stillCurrent } = useJob()
const { items, replace, clear: clearQueue } = useImageQueue(20)
const { downloadBusy, downloadError, cancelArchive, downloadOutputs } = useBatchDownload()
const preview = ref<HTMLCanvasElement>()
const pad = ref<HTMLCanvasElement>()
const tab = ref<'watermark' | 'sign'>('watermark')
const markMode = ref<'text' | 'logo'>('text')
const signMode = ref<'draw' | 'upload' | 'type'>('type')
const caption = ref('© Your name')
const typed = ref('')
const ink = ref('#ffffff')
const opacity = ref(88)
const scale = ref(32)
const margin = ref(5)
const thickness = ref(4)
const anchor = reactive({ x: 1, y: 1 })
const format = ref<StillFormat>('png')
const logo = shallowRef<File>()
const cleaned = shallowRef<HTMLCanvasElement>()
const cleanup = ref(false)
const paperTol = ref(18)
const strokes = ref<{ x: number; y: number }[][]>([])
const drawing = ref(false)
const dragging = ref(false)
const selectedId = ref('')
const results = ref<{ id: string; name: string; blob: Blob; format: StillFormat }[]>([])
const loaded = computed(() => items.value.length > 0 && state.value !== 'idle')
const primaryLabel = computed(() => {
  if (downloadBusy.value) return 'Preparing download…'
  if (results.value.length > 1) return 'Download all (' + results.value.length + ')'
  return 'Download'
})
const current = computed(() => items.value.find((item) => item.id === selectedId.value) || items.value[0])
const summary = computed(() => (current.value?.width ? current.value.width + ' × ' + current.value.height + ' px' : ''))
const listItems = computed(() => items.value.map((item) => queueItemToListItem(item)))
const presets = [
  { x: 0, y: 0, name: 'Top left' },
  { x: 0.5, y: 0, name: 'Top center' },
  { x: 1, y: 0, name: 'Top right' },
  { x: 0, y: 0.5, name: 'Middle left' },
  { x: 0.5, y: 0.5, name: 'Center' },
  { x: 1, y: 0.5, name: 'Middle right' },
  { x: 0, y: 1, name: 'Bottom left' },
  { x: 0.5, y: 1, name: 'Bottom center' },
  { x: 1, y: 1, name: 'Bottom right' },
]

function markSize(targetW: number, targetH: number, markW: number, markH: number) {
  return overlayRect({ w: targetW, h: targetH }, { w: markW, h: markH }, scale.value / 100, anchor, margin.value / 100)
}

function releaseCleaned() {
  if (cleaned.value) cleaned.value.width = 0
  cleaned.value = undefined
}

async function signatureCanvas(): Promise<HTMLCanvasElement | undefined> {
  if (tab.value === 'sign' && signMode.value === 'draw') return pad.value
  if (!logo.value) return undefined
  if (!cleanup.value) {
    const overlay = await decodeImage(logo.value, job.signal)
    if (overlay.width > 2048 || overlay.height > 2048 || overlay.width * overlay.height > 4_000_000) {
      overlay.bitmap.close()
      throw new ImageError('Use a signature image up to 2048 px per side and 4 megapixels.')
    }
    const canvas = canvas2d(overlay.width, overlay.height)
    canvas.getContext('2d')!.drawImage(overlay.bitmap, 0, 0)
    overlay.bitmap.close()
    return canvas
  }
  if (cleaned.value) return cleaned.value
  const overlay = await decodeImage(logo.value, job.signal)
  const canvas = canvas2d(overlay.width, overlay.height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(overlay.bitmap, 0, 0)
  overlay.bitmap.close()
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const alpha = alphaMask(image.data, canvas.width, canvas.height, [255, 255, 255], paperTol.value / 100, 0.08, 'global')
  const out = new ImageData(canvas.width, canvas.height)
  let inkPixels = 0
  for (let i = 0; i < alpha.length; i++) {
    out.data[i * 4] = image.data[i * 4]!
    out.data[i * 4 + 1] = image.data[i * 4 + 1]!
    out.data[i * 4 + 2] = image.data[i * 4 + 2]!
    out.data[i * 4 + 3] = alpha[i]!
    if (alpha[i]! > 16) inkPixels++
  }
  if (!inkPixels) throw new ImageError('Paper cleanup removed the signature. Lower the tolerance or turn cleanup off.')
  ctx.putImageData(out, 0, 0)
  cleaned.value = canvas
  return canvas
}

async function paint(target: HTMLCanvasElement, file: File, exportFull: boolean) {
  const decoded = await decodeImage(file, job.signal)
  const w = decoded.width
  const h = decoded.height
  const ratio = exportFull ? 1 : Math.min(1, 1400 / Math.max(w, h))
  target.width = Math.max(1, Math.round(w * ratio))
  target.height = Math.max(1, Math.round(h * ratio))
  const ctx = target.getContext('2d')
  if (!ctx) {
    decoded.bitmap.close()
    return
  }
  if (format.value === 'jpeg') {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, target.width, target.height)
  }
  ctx.drawImage(decoded.bitmap, 0, 0, target.width, target.height)
  ctx.save()
  ctx.globalAlpha = opacity.value / 100
  if (tab.value === 'watermark' && markMode.value === 'text') {
    ctx.fillStyle = ink.value
    const font = Math.max(12, Math.round((target.width * scale.value) / 400))
    ctx.font = 'bold ' + font + 'px sans-serif'
    const metrics = ctx.measureText(caption.value)
    const box = markSize(target.width, target.height, Math.max(1, Math.round(metrics.width)), font)
    ctx.fillText(caption.value, box.x, box.y + box.h * 0.8)
  } else if (tab.value === 'sign' && signMode.value === 'type' && typed.value.trim()) {
    ctx.fillStyle = ink.value
    const font = Math.max(16, Math.round((target.width * scale.value) / 300))
    ctx.font = 'italic ' + font + 'px serif'
    const metrics = ctx.measureText(typed.value)
    const box = markSize(target.width, target.height, Math.max(1, Math.round(metrics.width)), font)
    ctx.fillText(typed.value, box.x, box.y + box.h * 0.8)
  } else if (
    (tab.value === 'watermark' && markMode.value === 'logo' && logo.value) ||
    (tab.value === 'sign' && signMode.value === 'upload' && logo.value) ||
    (tab.value === 'sign' && signMode.value === 'draw' && pad.value)
  ) {
    const overlay = await signatureCanvas()
    if (overlay) {
      const box = markSize(target.width, target.height, overlay.width, overlay.height)
      ctx.drawImage(overlay, box.x, box.y, box.w, box.h)
      if (overlay !== pad.value && overlay !== cleaned.value) overlay.width = 0
    }
  }
  ctx.restore()
  decoded.bitmap.close()
}

async function refresh() {
  if (!current.value?.file || !preview.value) return
  await paint(preview.value, current.value.file, false)
}

async function load(files: File[]) {
  if (!files.length) return
  const id = job.start()
  selected()
  try {
    await replace(files, job.signal)
    if (!stillCurrent(id)) return
    selectedId.value = items.value[0]?.id || ''
    await nextTick()
    await refresh()
    selected()
  } catch (error) {
    if (!stillCurrent(id)) return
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
  cancelArchive()
  clearQueue()
  logo.value = undefined
  releaseCleaned()
  strokes.value = []
  typed.value = ''
  selectedId.value = ''
  results.value = []
  downloadError.value = ''
  clear()
}

function outputName(name: string) {
  const suffix = tab.value === 'sign' ? '-signed' : '-pixprep'
  return safeDownloadName(name, suffix, format.value)
}

function point(event: PointerEvent) {
  const canvas = pad.value!
  const box = canvas.getBoundingClientRect()
  return {
    x: ((event.clientX - box.left) * canvas.width) / box.width,
    y: ((event.clientY - box.top) * canvas.height) / box.height,
  }
}
function startDraw(event: PointerEvent) {
  if (!pad.value) return
  pad.value.setPointerCapture(event.pointerId)
  drawing.value = true
  strokes.value = [...strokes.value, [point(event)]]
  redrawPad()
}
function moveDraw(event: PointerEvent) {
  if (!drawing.value || !pad.value) return
  strokes.value[strokes.value.length - 1]!.push(point(event))
  redrawPad()
}
function endDraw() {
  drawing.value = false
  redrawPad()
  void refresh()
}
function redrawPad() {
  const canvas = pad.value
  if (!canvas) return
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.strokeStyle = ink.value === '#ffffff' ? '#141414' : ink.value
  ctx.fillStyle = ctx.strokeStyle
  ctx.lineWidth = thickness.value
  ctx.lineCap = 'round'
  for (const stroke of strokes.value) {
    if (stroke.length === 1) {
      ctx.beginPath()
      ctx.arc(stroke[0]!.x, stroke[0]!.y, thickness.value / 2, 0, Math.PI * 2)
      ctx.fill()
      continue
    }
    ctx.beginPath()
    stroke.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)))
    ctx.stroke()
  }
}

function place(event: PointerEvent) {
  const canvas = preview.value
  if (!canvas) return
  canvas.setPointerCapture(event.pointerId)
  dragging.value = true
  movePlace(event)
}
function movePlace(event: PointerEvent) {
  if (!dragging.value || !preview.value) return
  const box = preview.value.getBoundingClientRect()
  anchor.x = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width))
  anchor.y = Math.max(0, Math.min(1, (event.clientY - box.top) / box.height))
}
function endPlace() {
  dragging.value = false
}

function onLogo(event: Event) {
  releaseCleaned()
  logo.value = (event.target as HTMLInputElement).files?.[0]
  void refresh()
}

async function download() {
  if (!items.value.length) return
  if (tab.value === 'sign' && signMode.value === 'type' && !typed.value.trim()) {
    message.value = 'Type a signature first.'
    return
  }
  if (tab.value === 'sign' && signMode.value === 'draw' && !strokes.value.length) {
    message.value = 'Draw a signature first.'
    return
  }
  if (tab.value === 'sign' && signMode.value === 'upload' && !logo.value) {
    message.value = 'Choose a signature image first.'
    return
  }
  if (results.value.length && !downloadBusy.value && state.value === 'results') {
    try {
      if (results.value.length > 1) message.value = 'Preparing download…'
      const exported = await downloadOutputs(
        results.value.map((row) => ({ blob: row.blob, name: outputName(row.name) })),
        ARCHIVE_NAMES.watermarked,
      )
      if (exported) message.value = exported.count + (exported.count === 1 ? ' file' : ' files') + ' downloaded'
    } catch {
      message.value = downloadError.value || 'Could not prepare the download. Try again.'
    }
    return
  }
  await run(async ({ id, signal }) => {
    const rows: { id: string; name: string; blob: Blob; format: StillFormat }[] = []
    for (const item of items.value) {
      if (item.error) continue
      if (!stillCurrent(id)) return
      const canvas = canvas2d(item.width || 1, item.height || 1)
      await paint(canvas, item.file, true)
      const blob = await encodeRaster(canvas, format.value, 0.92)
      canvas.width = 0
      rows.push({ id: item.id, name: item.file.name, blob, format: format.value })
      signal.throwIfAborted()
    }
    if (!stillCurrent(id)) return
    results.value = rows
    if (!rows.length) throw new ImageError('Could not prepare these images.')
    if (rows.length > 1) message.value = 'Preparing download…'
    const exported = await downloadOutputs(
      rows.map((row) => ({ blob: row.blob, name: outputName(row.name) })),
      ARCHIVE_NAMES.watermarked,
    )
    if (!exported) return
    message.value = rows.length + ' ready · ' + format.value.toUpperCase()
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
watch(
  [tab, markMode, signMode, caption, typed, ink, opacity, scale, margin, thickness, cleanup, paperTol, selectedId, () => anchor.x, () => anchor.y, format],
  () => {
    releaseCleaned()
    results.value = []
    if (loaded.value) void refresh()
    if (signMode.value === 'draw') void nextTick(redrawPad)
  },
)
watch(logo, () => {
  releaseCleaned()
  if (loaded.value) void refresh()
})
onBeforeUnmount(reset)
</script>
<template>
  <EditorChrome
    multiple
    :loaded="loaded"
    :summary="summary"
    :status="message"
    :status-error="state === 'error' || Boolean(downloadError)"
    :busy="state === 'processing' || downloadBusy"
    :primary-label="primaryLabel"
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
        @pointerdown="place"
        @pointermove="movePlace"
        @pointerup="endPlace"
        @pointercancel="endPlace"
        @keydown.left.prevent="anchor.x = Math.max(0, anchor.x - 0.05)"
        @keydown.right.prevent="anchor.x = Math.min(1, anchor.x + 0.05)"
        @keydown.up.prevent="anchor.y = Math.max(0, anchor.y - 0.05)"
        @keydown.down.prevent="anchor.y = Math.min(1, anchor.y + 0.05)"
      />
    </template>
    <template #queue>
      <ImageList
        :items="listItems"
        :active-id="selectedId"
        :disabled="state === 'processing' || downloadBusy"
        numbered
        item-noun="image"
        :name-in-label="false"
        @select="selectedId = $event"
      >
        <template #result="{ item }">
          <div v-if="results.find((row) => row.id === item.id)" class="result">
            <div class="result-actions">
              <button
                type="button"
                class="text-btn"
                :aria-label="'Download ' + outputName(results.find((row) => row.id === item.id)!.name)"
                @click="downloadOutputs([{ blob: results.find((row) => row.id === item.id)!.blob, name: outputName(results.find((row) => row.id === item.id)!.name) }], ARCHIVE_NAMES.watermarked)"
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
    <div class="field-row">
      <button type="button" class="secondary" :aria-pressed="tab === 'watermark'" @click="tab = 'watermark'">Watermark</button>
      <button type="button" class="secondary" :aria-pressed="tab === 'sign'" @click="tab = 'sign'">Sign</button>
    </div>
    <template v-if="tab === 'watermark'">
      <label>Add
        <select v-model="markMode" name="mode">
          <option value="text">Text watermark</option>
          <option value="logo">Logo file</option>
        </select>
      </label>
      <label v-if="markMode === 'text'">Text<input v-model="caption" name="caption" maxlength="120"></label>
      <label v-else>Logo<input type="file" accept="image/png,image/jpeg,image/webp" @change="onLogo"></label>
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
      <canvas
        v-if="signMode === 'draw'"
        id="pad"
        ref="pad"
        width="760"
        height="260"
        aria-label="Draw your signature here"
        @pointerdown="startDraw"
        @pointermove="moveDraw"
        @pointerup="endDraw"
        @pointercancel="endDraw"
      />
      <label v-if="signMode === 'draw'">Stroke size<input v-model.number="thickness" type="number" min="1" max="24" name="thickness"></label>
      <button v-if="signMode === 'draw'" type="button" class="text-btn" @click="strokes = strokes.slice(0, -1); redrawPad(); refresh()">Undo stroke</button>
      <button v-if="signMode === 'draw'" type="button" class="text-btn" @click="strokes = []; redrawPad(); refresh()">Clear pad</button>
      <label v-if="signMode === 'type'">Typed signature<input v-model="typed" name="typed" maxlength="80"></label>
      <label v-if="signMode === 'upload'">Signature<input type="file" accept="image/png,image/jpeg,image/webp" @change="onLogo"></label>
      <CheckInput v-if="signMode === 'upload'" v-model="cleanup" name="cleanup">Remove paper background</CheckInput>
      <label v-if="signMode === 'upload' && cleanup">Paper tolerance <output>{{ paperTol }}%</output><input v-model.number="paperTol" type="range" min="0" max="60" aria-label="Paper tolerance"></label>
    </template>
    <label>Color<input v-model="ink" type="color" name="ink"></label>
    <label>Size <output>{{ scale }}%</output><input v-model.number="scale" type="range" min="5" max="90" aria-label="Size"></label>
    <label>Opacity <output>{{ opacity }}%</output><input v-model.number="opacity" type="range" min="0" max="100" aria-label="Opacity"></label>
    <label>Margin <output>{{ margin }}%</output><input v-model.number="margin" type="range" min="0" max="20" aria-label="Margin"></label>
    <div class="field-row">
      <button v-for="preset in presets" :key="preset.name" type="button" class="secondary" @click="anchor.x = preset.x; anchor.y = preset.y">
        {{ preset.name }}
      </button>
    </div>
    <label>Horizontal position <input v-model.number="anchor.x" type="range" min="0" max="1" step="0.05" aria-label="Horizontal position"></label>
    <label>Vertical position <input v-model.number="anchor.y" type="range" min="0" max="1" step="0.05" aria-label="Vertical position"></label>
    <label>Save as
      <select v-model="format" name="fmt">
        <option value="png">PNG</option>
        <option value="jpeg">JPG</option>
        <option value="webp">WebP</option>
      </select>
    </label>
  </EditorChrome>
</template>
