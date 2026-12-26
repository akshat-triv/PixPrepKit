<script setup lang="ts">
import { combine } from '~/lib/image-math'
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
import { formatByteSize } from '~/lib/byte-format'
import { queueItemToListItem } from '~/lib/image-list'

const props = defineProps<{ incoming: File[] }>()
const emit = defineEmits<{ consumed: [] }>()
const warn = inject<(message: string) => void>('toolWarn', () => {})
const { job, state, message, clear, selected, run, stillCurrent } = useJob()
const { items, replace, remove, clear: clearQueue } = useImageQueue(20)
const preview = ref<HTMLCanvasElement>()
const vertical = ref(false)
const gap = ref(0)
const padding = ref(0)
const align = ref<0 | 0.5 | 1>(0.5)
const format = ref<StillFormat>('png')
const quality = ref(92)
const background = ref('#ffffff')
const transparent = ref(true)
const loaded = computed(() => items.value.length > 0 && state.value !== 'idle')
const valid = computed(() => items.value.filter((item) => !item.error && item.width && item.height))
const layout = computed(() => {
  if (valid.value.length < 2) return undefined
  try {
    return combine(
      valid.value.map((item) => ({ w: item.width!, h: item.height! })),
      vertical.value,
      gap.value,
      padding.value,
      align.value,
    )
  } catch {
    return undefined
  }
})
const summary = computed(() =>
  layout.value ? layout.value.w + ' × ' + layout.value.h + ' px' : items.value.length + ' images',
)
const listItems = computed(() =>
  items.value.map((item) =>
    queueItemToListItem(item, {
      sizeLabel: formatByteSize(item.file.size),
    }),
  ),
)

async function drawPreview() {
  if (!layout.value) return
  const canvas = preview.value
  if (!canvas) return
  const scale = Math.min(1, 1400 / Math.max(layout.value.w, layout.value.h))
  canvas.width = Math.max(1, Math.round(layout.value.w * scale))
  canvas.height = Math.max(1, Math.round(layout.value.h * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  if (!transparent.value || format.value === 'jpeg') {
    ctx.fillStyle = background.value
    ctx.fillRect(0, 0, canvas.width, canvas.height)
  } else ctx.clearRect(0, 0, canvas.width, canvas.height)
  for (const [index, item] of valid.value.entries()) {
    const decoded = await decodeImage(item.file, job.signal)
    const box = layout.value.boxes[index]!
    ctx.drawImage(decoded.bitmap, box.x * scale, box.y * scale, box.w * scale, box.h * scale)
    decoded.bitmap.close()
  }
}

async function load(files: File[]) {
  if (!files.length) return
  const id = job.start()
  selected()
  try {
    await replace(files, job.signal)
    if (!stillCurrent(id)) return
    await nextTick()
    await drawPreview()
    selected()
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
  const next = [...items.value]
  if (swap) {
    ;[next[from], next[to]] = [next[to]!, next[from]!]
  } else {
    const [moved] = next.splice(from, 1)
    if (!moved) return
    next.splice(to, 0, moved)
  }
  items.value = next
  void drawPreview()
}

function moveItem(payload: { fromIndex: number; toIndex: number }) {
  applyOrder(payload.fromIndex, payload.toIndex, true)
}

function reorderItems(payload: { fromIndex: number; toIndex: number }) {
  applyOrder(payload.fromIndex, payload.toIndex, false)
}

function removeItem(id: string) {
  remove(id)
  if (!items.value.length) reset()
  else void drawPreview()
}

function reset() {
  clearQueue()
  clear()
}

async function download() {
  if (valid.value.length < 2 || items.value.some((item) => item.error) || !layout.value) {
    message.value = 'Add at least two valid images. Invalid files are not skipped.'
    return
  }
  await run(async ({ signal }) => {
    const box = layout.value!
    const canvas = canvas2d(box.w, box.h)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new ImageError('Could not combine these images.')
    if (!transparent.value || format.value === 'jpeg') {
      ctx.fillStyle = background.value
      ctx.fillRect(0, 0, box.w, box.h)
    }
    for (const [index, item] of valid.value.entries()) {
      const decoded = await decodeImage(item.file, signal)
      const place = box.boxes[index]!
      ctx.drawImage(decoded.bitmap, place.x, place.y, place.w, place.h)
      decoded.bitmap.close()
    }
    const blob = await encodeRaster(canvas, format.value, format.value === 'png' ? 1 : quality.value / 100)
    canvas.width = 0
    downloadBlob(blob, safeDownloadName('combined', '-pixprep', format.value))
    message.value = box.w + ' × ' + box.h + ' px · ' + formatBytes(blob.size)
  })
}

watch(() => props.incoming, (files) => {
  if (files.length) {
    void load(files)
    emit('consumed')
  }
}, { immediate: true })

watch([vertical, gap, padding, align, format, transparent, background], () => {
  if (loaded.value) void drawPreview()
})

onBeforeUnmount(reset)
</script>
<template>
  <EditorChrome
    multiple
    :loaded="loaded"
    :summary="summary"
    :status="message"
    :status-error="state === 'error'"
    :busy="state === 'processing'"
    :download-disabled="valid.length < 2 || items.some(item => item.error)"
    @sample="sample"
    @reset="reset"
    @submit="download"
  >
    <template #preview>
      <canvas id="preview" ref="preview" class="checker" aria-label="Image preview" />
    </template>
    <template #queue>
      <ImageList
        :items="listItems"
        :selectable="false"
        numbered
        reorderable
        removable
        @move="moveItem"
        @reorder="reorderItems"
        @remove="removeItem"
      />
    </template>
    <label>
      Direction
      <select v-model="vertical" name="axis">
        <option :value="false">Side by side</option>
        <option :value="true">Top to bottom</option>
      </select>
    </label>
    <label>Gap (px)<input v-model.number="gap" type="number" name="gap" min="0" max="200"></label>
    <label>Padding (px)<input v-model.number="padding" type="number" name="padding" min="0" max="200"></label>
    <label>
      Alignment
      <select v-model="align" name="align">
        <option :value="0">Start</option>
        <option :value="0.5">Center</option>
        <option :value="1">End</option>
      </select>
    </label>
    <CheckInput v-model="transparent" name="transparent">Transparent background</CheckInput>
    <label>Background<input v-model="background" type="color" name="background"></label>
    <label>
      Save as
      <select v-model="format" name="fmt">
        <option value="png">PNG</option>
        <option value="jpeg">JPG</option>
        <option value="webp">WebP</option>
      </select>
    </label>
  </EditorChrome>
</template>
