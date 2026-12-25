<script setup lang="ts">
import {
  canvas2d,
  decodeImage,
  detectEncoderSupport,
  downloadBlob,
  encodeRaster,
  formatBytes,
  ImageError,
  publicMessage,
  safeDownloadName,
  type StillFormat,
} from '~/lib/image-io'

interface ResultRow {
  id: string
  name: string
  error?: string
  detail?: string
  blob?: Blob
  format?: StillFormat
}

const props = defineProps<{ incoming: File[] }>()
const emit = defineEmits<{ consumed: [] }>()
const warn = inject<(message: string) => void>('toolWarn', () => {})
const { job, state, message, clear, selected, run, stillCurrent } = useJob()
const { items, replace, clear: clearQueue } = useImageQueue(20)
const preview = ref<HTMLCanvasElement>()
const format = ref<StillFormat>('png')
const quality = ref(90)
const background = ref('#ffffff')
const keepOriginal = ref(false)
const support = ref({ jpeg: true, png: true, webp: true })
const hasAlpha = ref(false)
const selectedId = ref('')
const results = ref<ResultRow[]>([])
const loaded = computed(() => items.value.length > 0 && state.value !== 'idle')
const current = computed(() => items.value.find((item) => item.id === selectedId.value) || items.value[0])
const summary = computed(() => {
  const item = current.value
  if (!item) return ''
  return (items.value.length > 1 ? items.value.length + ' images' : formatBytes(item.file.size) + ' original') +
    (item.width ? ' · ' + item.width + ' × ' + item.height + ' px' : '')
})

async function showPreview(item = current.value) {
  if (!item || item.error) return
  const decoded = await decodeImage(item.file, job.signal)
  job.trackBitmap(decoded.bitmap)
  hasAlpha.value = decoded.alpha
  selectedId.value = item.id
  await nextTick()
  const canvas = preview.value
  if (canvas) {
    const ratio = Math.min(1, 1400 / Math.max(decoded.width, decoded.height))
    canvas.width = Math.max(1, Math.round(decoded.width * ratio))
    canvas.height = Math.max(1, Math.round(decoded.height * ratio))
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.drawImage(decoded.bitmap, 0, 0, canvas.width, canvas.height)
    }
  }
  job.releaseBitmap(decoded.bitmap)
}

async function load(files: File[]) {
  if (!files.length) return
  const id = job.start()
  selected()
  results.value = []
  try {
    await replace(files, job.signal)
    if (!stillCurrent(id)) return
    const first = items.value.find((item) => !item.error)
    if (!first) {
      warn(items.value[0]?.error || 'Select a still JPG, PNG or WebP image.')
      reset()
      return
    }
    await showPreview(first)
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
  clearQueue()
  results.value = []
  selectedId.value = ''
  keepOriginal.value = false
  clear()
}

async function download() {
  if (!items.value.length) return
  if (!support.value[format.value]) {
    message.value = 'This browser cannot export that format. Choose another.'
    return
  }
  await run(async ({ id, signal }) => {
    const rows: ResultRow[] = []
    for (const item of items.value) {
      if (!stillCurrent(id)) return
      if (item.error) {
        rows.push({ id: item.id, name: item.file.name, error: item.error })
        continue
      }
      try {
        const decoded = await decodeImage(item.file, signal)
        job.trackBitmap(decoded.bitmap)
        try {
          if (keepOriginal.value && decoded.format === format.value) {
            rows.push({
              id: item.id,
              name: item.file.name,
              blob: item.file,
              format: decoded.format,
              detail:
                decoded.format.toUpperCase() +
                ' · original file, not re-encoded · metadata may remain · ' +
                decoded.width +
                ' × ' +
                decoded.height,
            })
            continue
          }
          const canvas = canvas2d(decoded.width, decoded.height)
          const ctx = canvas.getContext('2d')
          if (!ctx) throw new ImageError('Could not convert this image.')
          if (format.value === 'jpeg') {
            ctx.fillStyle = background.value
            ctx.fillRect(0, 0, canvas.width, canvas.height)
          }
          ctx.drawImage(decoded.bitmap, 0, 0)
          const blob = await encodeRaster(canvas, format.value, format.value === 'png' ? 1 : quality.value / 100)
          canvas.width = 0
          rows.push({
            id: item.id,
            name: item.file.name,
            blob,
            format: format.value,
            detail:
              (format.value === 'jpeg' ? 'JPG' : format.value.toUpperCase()) +
              ' · ' +
              formatBytes(blob.size) +
              ' · ' +
              decoded.width +
              ' × ' +
              decoded.height +
              ' px',
          })
        } finally {
          job.releaseBitmap(decoded.bitmap)
        }
      } catch (error) {
        rows.push({ id: item.id, name: item.file.name, error: publicMessage(error) })
      }
    }
    if (!stillCurrent(id)) return
    results.value = rows
    const ok = rows.filter((row) => row.blob && row.format)
    for (const row of ok) downloadBlob(row.blob!, safeDownloadName(row.name, '-pixprep', row.format!))
    if (!ok.length) throw new ImageError(rows[0]?.error || 'Could not convert these images.')
    message.value = ok.length + ' converted' + (rows.length - ok.length ? ' · ' + (rows.length - ok.length) + ' failed' : '')
  })
}

watch(() => props.incoming, (files) => {
  if (files.length) {
    void load(files)
    emit('consumed')
  }
}, { immediate: true })

onMounted(async () => {
  support.value = await detectEncoderSupport()
  if (!support.value[format.value]) format.value = support.value.png ? 'png' : 'jpeg'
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
    @sample="sample"
    @reset="reset"
    @submit="download"
  >
    <template #preview>
      <canvas id="preview" ref="preview" class="checker" aria-label="Image preview" />
    </template>
    <template #queue>
      <div v-for="item in items" :key="item.id" class="item">
        <img v-if="item.thumbUrl" :src="item.thumbUrl" alt="">
        <span>{{ item.file.name }}</span>
        <span v-if="item.error" class="error">{{ item.error }}</span>
        <button v-else type="button" class="text-btn" @click="showPreview(item)">Preview</button>
      </div>
      <div v-for="row in results" :key="'r-' + row.id" class="result">
        <template v-if="row.error">{{ row.name }} · {{ row.error }}</template>
        <template v-else>{{ row.name }} · {{ row.detail }}</template>
      </div>
    </template>
    <label>
      Convert to
      <select v-model="format" name="fmt">
        <option v-if="support.jpeg" value="jpeg">JPG</option>
        <option v-if="support.png" value="png">PNG</option>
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
    <label class="check">
      <input v-model="keepOriginal" type="checkbox" name="keep">
      Keep the original file when it is already the selected format
    </label>
  </EditorChrome>
</template>
