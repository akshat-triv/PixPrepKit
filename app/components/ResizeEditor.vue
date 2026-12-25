<script setup lang="ts">
import { defaultFormat } from '~/lib/compress'
import { canvas2d, decodeImage, detectEncoderSupport, downloadBlob, encodeRaster, formatBytes, ImageError, publicMessage, safeDownloadName, type StillFormat } from '~/lib/image-io'
import { outputSize } from '~/lib/resize'

interface ResultRow {
  id: string
  name: string
  error?: string
  before: string
  after?: string
  blob?: Blob
  format?: StillFormat
}

const props = defineProps<{ incoming: File[] }>()
const emit = defineEmits<{ consumed: [] }>()
const warn = inject<(message: string) => void>('toolWarn', () => {})
const { job, state, message, clear, selected, run, stillCurrent } = useJob()
const { items, replace, clear: clearQueue } = useImageQueue(20)
const preview = ref<HTMLCanvasElement>()
const mode = ref<'pixels' | 'percent'>('pixels')
const width = ref(1)
const height = ref(1)
const percent = ref(100)
const lock = ref(true)
const stretch = ref(false)
const enlarge = ref(false)
const formatChoice = ref<'keep' | StillFormat>('keep')
const quality = ref(90)
const background = ref('#ffffff')
const webpOk = ref(true)
const sourceW = ref(0)
const sourceH = ref(0)
const inputFormat = ref<StillFormat>('png')
const hasAlpha = ref(false)
const selectedId = ref('')
const results = ref<ResultRow[]>([])
const loaded = computed(() => items.value.length > 0 && state.value !== 'idle')
const current = computed(() => items.value.find((item) => item.id === selectedId.value) || items.value[0])
const single = computed(() => items.value.filter((item) => !item.error).length === 1)
const outputFormat = computed(() =>
  formatChoice.value === 'keep' ? defaultFormat(inputFormat.value, webpOk.value) : formatChoice.value,
)
const summary = computed(() => {
  const item = current.value
  if (!item) return ''
  return (items.value.length > 1 ? items.value.length + ' images' : formatBytes(item.file.size) + ' original') +
    (item.width ? ' · ' + item.width + ' × ' + item.height + ' px' : '')
})

function planned(item: (typeof items.value)[number]) {
  if (!item.width || !item.height) return
  return outputSize(
    { w: item.width, h: item.height },
    {
      mode: mode.value,
      width: width.value,
      height: height.value,
      percent: percent.value,
      lock: lock.value,
      stretch: stretch.value,
      enlarge: enlarge.value,
      single: single.value,
    },
  )
}

async function showPreview(item = current.value) {
  if (!item || item.error || !item.width || !item.height) return
  const decoded = await decodeImage(item.file, job.signal)
  job.trackBitmap(decoded.bitmap)
  sourceW.value = decoded.width
  sourceH.value = decoded.height
  inputFormat.value = decoded.format
  hasAlpha.value = decoded.alpha
  selectedId.value = item.id
  await nextTick()
  const canvas = preview.value
  const target = planned(item) || { w: decoded.width, h: decoded.height }
  if (canvas) {
    const ratio = Math.min(1, 1400 / Math.max(target.w, target.h))
    canvas.width = Math.max(1, Math.round(target.w * ratio))
    canvas.height = Math.max(1, Math.round(target.h * ratio))
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.imageSmoothingQuality = 'high'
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
    width.value = first.width || 1
    height.value = first.height || 1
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
  stretch.value = false
  enlarge.value = false
  lock.value = true
  percent.value = 100
  mode.value = 'pixels'
  clear()
}

function syncLock(changed: 'width' | 'height') {
  if (!single.value || !lock.value || stretch.value || mode.value !== 'pixels' || !sourceW.value) return
  if (changed === 'width') height.value = Math.max(1, Math.round((width.value * sourceH.value) / sourceW.value))
  else width.value = Math.max(1, Math.round((height.value * sourceW.value) / sourceH.value))
}

async function download() {
  if (!items.value.length) return
  await run(async ({ id, signal }) => {
    const rows: ResultRow[] = []
    for (const item of items.value) {
      if (!stillCurrent(id)) return
      if (item.error) {
        rows.push({ id: item.id, name: item.file.name, error: item.error, before: '' })
        continue
      }
      try {
        const decoded = await decodeImage(item.file, signal)
        job.trackBitmap(decoded.bitmap)
        try {
          const target = outputSize(
            { w: decoded.width, h: decoded.height },
            {
              mode: mode.value,
              width: width.value,
              height: height.value,
              percent: percent.value,
              lock: lock.value,
              stretch: stretch.value,
              enlarge: enlarge.value,
              single: single.value,
            },
          )
          const format = formatChoice.value === 'keep' ? defaultFormat(decoded.format, webpOk.value) : formatChoice.value
          const canvas = canvas2d(target.w, target.h)
          const ctx = canvas.getContext('2d')
          if (!ctx) throw new ImageError('Could not resize this image.')
          if (format === 'jpeg') {
            ctx.fillStyle = background.value
            ctx.fillRect(0, 0, target.w, target.h)
          }
          ctx.imageSmoothingQuality = 'high'
          ctx.drawImage(decoded.bitmap, 0, 0, target.w, target.h)
          const blob = await encodeRaster(canvas, format, format === 'png' ? 1 : quality.value / 100)
          canvas.width = 0
          rows.push({
            id: item.id,
            name: item.file.name,
            before: decoded.width + ' × ' + decoded.height,
            after: target.w + ' × ' + target.h + ' · ' + formatBytes(blob.size),
            blob,
            format,
          })
        } finally {
          job.releaseBitmap(decoded.bitmap)
        }
      } catch (error) {
        rows.push({ id: item.id, name: item.file.name, error: publicMessage(error), before: '' })
      }
    }
    if (!stillCurrent(id)) return
    results.value = rows
    const ok = rows.filter((row) => row.blob && row.format)
    for (const row of ok) downloadBlob(row.blob!, safeDownloadName(row.name, '-pixprep', row.format!))
    if (!ok.length) throw new ImageError(rows[0]?.error || 'Could not resize these images.')
    message.value = ok.length + ' resized' + (rows.length - ok.length ? ' · ' + (rows.length - ok.length) + ' failed' : '')
  })
}

watch(() => props.incoming, (files) => {
  if (files.length) {
    void load(files)
    emit('consumed')
  }
}, { immediate: true })

watch([width, height, percent, mode, lock, stretch, enlarge], () => {
  if (current.value && state.value !== 'processing') void showPreview(current.value)
})

onMounted(async () => {
  webpOk.value = (await detectEncoderSupport()).webp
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
        <span v-else-if="planned(item)">{{ planned(item)!.w }} × {{ planned(item)!.h }} px</span>
      </div>
      <div v-for="row in results" :key="'r-' + row.id" class="result">
        <template v-if="row.error">{{ row.name }} · {{ row.error }}</template>
        <template v-else>{{ row.name }} · {{ row.before }} → {{ row.after }}</template>
      </div>
    </template>
    <label class="check"><input v-model="mode" type="radio" name="mode" value="pixels"> Pixels</label>
    <label class="check"><input v-model="mode" type="radio" name="mode" value="percent"> Percentage</label>
    <div v-if="mode === 'pixels'" class="field-row">
      <label>Width (px)<input v-model.number="width" type="number" name="width" min="1" max="8192" @input="syncLock('width')"></label>
      <label>Height (px)<input v-model.number="height" type="number" name="height" min="1" max="8192" @input="syncLock('height')"></label>
    </div>
    <label v-else>
      Percentage
      <output>{{ percent }}%</output>
      <input v-model.number="percent" type="range" name="percent" min="1" max="400" aria-label="Percentage">
    </label>
    <label v-if="mode === 'pixels'" class="check"><input v-model="lock" type="checkbox" name="lock"> Keep aspect ratio</label>
    <label v-if="mode === 'pixels' && !single" class="check"><input v-model="stretch" type="checkbox" name="stretch"> Stretch to exact size</label>
    <p v-if="stretch" class="soft">Stretch changes each image to the exact width and height and can distort proportions.</p>
    <label v-if="mode === 'pixels'" class="check"><input v-model="enlarge" type="checkbox" name="enlarge"> Allow enlargement</label>
    <label>
      Save as
      <select v-model="formatChoice" name="fmt">
        <option value="keep">Keep original format</option>
        <option value="jpeg">JPG</option>
        <option value="png">PNG</option>
        <option v-if="webpOk" value="webp">WebP</option>
      </select>
    </label>
    <label v-if="outputFormat !== 'png'">
      Quality
      <output>{{ quality }}%</output>
      <input v-model.number="quality" type="range" name="quality" min="10" max="100" aria-label="Quality">
    </label>
    <label v-if="outputFormat === 'jpeg' && hasAlpha">
      JPEG background
      <input v-model="background" type="color" name="background">
    </label>
  </EditorChrome>
</template>
