<script setup lang="ts">
import { decodeImage, downloadBlob, formatBytes, ImageError, publicMessage, safeDownloadName } from '~/lib/image-io'
import { pageBox } from '~/lib/image-math'

const props = defineProps<{ incoming: File[] }>()
const emit = defineEmits<{ consumed: [] }>()
const warn = inject<(message: string) => void>('toolWarn', () => {})
const { job, state, message, clear, selected, run, stillCurrent } = useJob()
const { items, replace, add, clear: clearQueue } = useImageQueue(20)
const preview = ref<HTMLCanvasElement>()
const paper = ref<'a4' | 'letter' | 'fit'>('a4')
const orientation = ref<'auto' | 'portrait' | 'landscape'>('auto')
const margin = ref(10)
const selectedId = ref('')
const loaded = computed(() => items.value.length > 0 && state.value !== 'idle')
const current = computed(() => items.value.find((item) => item.id === selectedId.value) || items.value[0])
const blocked = computed(() => items.value.some((item) => item.error) || !items.value.length)
const summary = computed(() => (items.value.length ? items.value.length + ' page' + (items.value.length === 1 ? '' : 's') : ''))

async function showPreview(item = current.value) {
  if (!item || item.error || !item.width || !item.height) return
  selectedId.value = item.id
  const layout = pageBox({ w: item.width, h: item.height }, paper.value, orientation.value, margin.value)
  const decoded = await decodeImage(item.file, job.signal)
  job.trackBitmap(decoded.bitmap)
  await nextTick()
  const canvas = preview.value
  if (canvas) {
    const scale = Math.min(1, 900 / Math.max(layout.w, layout.h))
    canvas.width = Math.max(1, Math.round(layout.w * scale))
    canvas.height = Math.max(1, Math.round(layout.h * scale))
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.fillStyle = '#fff'
      ctx.fillRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(
        decoded.bitmap,
        layout.photo.x * scale,
        layout.photo.y * scale,
        layout.photo.w * scale,
        layout.photo.h * scale,
      )
    }
  }
  job.releaseBitmap(decoded.bitmap)
}

async function load(files: File[], append = false) {
  if (!files.length) return
  const id = job.start()
  selected()
  try {
    if (append) await add(files, job.signal)
    else await replace(files, job.signal)
    if (!stillCurrent(id)) return
    const first = items.value.find((item) => !item.error)
    if (first) await showPreview(first)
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

function move(index: number, delta: number) {
  const next = [...items.value]
  const swap = index + delta
  if (swap < 0 || swap >= next.length) return
  ;[next[index], next[swap]] = [next[swap]!, next[index]!]
  items.value = next
  void showPreview(next[swap])
}

function remove(id: string) {
  items.value = items.value.filter((item) => item.id !== id)
  if (!items.value.length) reset()
  else void showPreview(items.value[0])
}

function reset() {
  clearQueue()
  selectedId.value = ''
  clear()
}

async function download() {
  if (blocked.value) {
    message.value = 'Remove or replace every invalid image before export.'
    return
  }
  try {
    const sample = current.value
    if (sample?.width && sample.height) pageBox({ w: sample.width, h: sample.height }, paper.value, orientation.value, margin.value)
  } catch (error) {
    message.value = publicMessage(error)
    state.value = 'error'
    return
  }
  await run(async ({ id, signal }) => {
    const decoded = []
    try {
      for (const item of items.value) {
        if (!stillCurrent(id)) return
        decoded.push(await decodeImage(item.file, signal))
      }
      const { buildPdf } = await import('~/lib/pdf-export')
      const blob = await buildPdf(decoded, { paper: paper.value, orientation: orientation.value, marginMm: margin.value })
      if (blob.size > 50_000_000) throw new ImageError('The PDF is too large. Use fewer or smaller images.')
      downloadBlob(blob, safeDownloadName('images', '-pixprep', 'pdf'))
      message.value = 'PDF · ' + decoded.length + ' pages · ' + formatBytes(blob.size)
    } finally {
      decoded.forEach((image) => image.bitmap.close())
    }
  })
}

watch(() => props.incoming, (files) => {
  if (files.length) {
    void load(files)
    emit('consumed')
  }
}, { immediate: true })

watch([paper, orientation, margin], () => {
  if (current.value) void showPreview(current.value)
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
    :download-disabled="blocked"
    @sample="sample"
    @reset="reset"
    @submit="download"
  >
    <template #preview>
      <canvas id="preview" ref="preview" class="checker" aria-label="Image preview" />
    </template>
    <template #queue>
      <div v-for="(item, index) in items" :key="item.id" class="item">
        <button type="button" :aria-label="'Preview page ' + (index + 1)" @click="showPreview(item)">
          <img v-if="item.thumbUrl" :src="item.thumbUrl" alt="">
        </button>
        <span>{{ item.file.name }}</span>
        <span v-if="item.error" class="error">{{ item.error }}</span>
        <button v-if="index > 0" type="button" :aria-label="'Move ' + item.file.name + ' up'" @click="move(index, -1)">Move up</button>
        <button v-if="index < items.length - 1" type="button" @click="move(index, 1)">Move down</button>
        <button type="button" :aria-label="'Remove ' + item.file.name" @click="remove(item.id)">Remove</button>
      </div>
    </template>
    <label>
      Page size
      <select v-model="paper" name="paper">
        <option value="a4">A4</option>
        <option value="letter">US Letter</option>
        <option value="fit">Fit image at 96 ppi</option>
      </select>
    </label>
    <label>
      Orientation
      <select v-model="orientation" name="orientation">
        <option value="auto">Auto</option>
        <option value="portrait">Portrait</option>
        <option value="landscape">Landscape</option>
      </select>
    </label>
    <label>
      Margin (mm)
      <input v-model.number="margin" type="number" name="margin" min="0" step="1">
    </label>
    <p class="soft">Pages use a white background. Fit image uses 96 CSS pixels per inch. Invalid files block export.</p>
  </EditorChrome>
</template>
