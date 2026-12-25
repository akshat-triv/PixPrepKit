<script setup lang="ts">
import {
  defaultFormat,
  encodeCompressed,
  reducedSize,
  savingsPercent,
  TARGET_PRESETS,
  targetBytes,
  type CompressMode,
  type SizeUnit,
} from '~/lib/compress'
import {
  decodeImage,
  detectEncoderSupport,
  downloadBlob,
  formatBytes,
  ImageError,
  publicMessage,
  safeDownloadName,
  type StillFormat,
} from '~/lib/image-io'

interface ResultRow {
  id: string
  name: string
  file: File
  error?: string
  blob?: Blob
  format?: StillFormat
  width?: number
  height?: number
  met?: boolean
  usedOriginal?: boolean
  quality?: number | null
}

const props = defineProps<{ incoming: File[] }>()
const emit = defineEmits<{ consumed: [] }>()
const warn = inject<(message: string) => void>('toolWarn', () => {})
const { job, state, message, clear, selected, run, stillCurrent } = useJob()
const { items, replace, clear: clearQueue } = useImageQueue(20)
const preview = ref<HTMLCanvasElement>()
const mode = ref<CompressMode>('quality')
const formatChoice = ref<'keep' | StillFormat>('keep')
const quality = ref(80)
const preset = ref('100 KB')
const customValue = ref(100)
const customUnit = ref<SizeUnit>('KB')
const useCustom = ref(false)
const allowSmaller = ref(false)
const background = ref('#ffffff')
const webpOk = ref(true)
const inputFormat = ref<StillFormat>('jpeg')
const hasAlpha = ref(false)
const width = ref(0)
const height = ref(0)
const originalBytes = ref(0)
const selectedId = ref('')
const results = ref<ResultRow[]>([])
const loaded = computed(() => items.value.length > 0 && state.value !== 'idle')
const current = computed(() => items.value.find((item) => item.id === selectedId.value) || items.value[0])
const outputFormat = computed<StillFormat>(() =>
  formatChoice.value === 'keep' ? defaultFormat(inputFormat.value, webpOk.value) : formatChoice.value,
)
const summary = computed(() => {
  const item = current.value
  if (!item) return ''
  const count = items.value.length
  const size = item.width && item.height ? item.width + ' × ' + item.height + ' px' : ''
  return (count > 1 ? count + ' images' : formatBytes(item.file.size) + ' original') + (size ? ' · ' + size : '')
})
const target = computed(() => {
  if (mode.value !== 'target') return
  if (useCustom.value) return targetBytes(customValue.value, customUnit.value)
  const found = TARGET_PRESETS.find((item) => item.label === preset.value) || TARGET_PRESETS[2]!
  return targetBytes(found.value, found.unit)
})

async function showPreview(item = current.value) {
  if (!item || item.error) return
  const id = job.generation
  const decoded = await decodeImage(item.file, job.signal)
  job.trackBitmap(decoded.bitmap)
  if (!stillCurrent(id) && state.value !== 'idle') {
    job.releaseBitmap(decoded.bitmap)
    return
  }
  inputFormat.value = decoded.format
  hasAlpha.value = decoded.alpha
  width.value = decoded.width
  height.value = decoded.height
  originalBytes.value = decoded.bytes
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
    const first = items.value.find((item) => !item.error) || items.value[0]
    if (first && !first.error) await showPreview(first)
    else if (items.value.every((item) => item.error)) {
      warn(items.value[0]?.error || 'Select a still JPG, PNG or WebP image.')
      reset()
      return
    }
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
  originalBytes.value = 0
  width.value = 0
  height.value = 0
  allowSmaller.value = false
  clear()
}

async function compressItem(item: (typeof items.value)[number], signal: AbortSignal): Promise<ResultRow> {
  if (item.error) return { id: item.id, name: item.file.name, file: item.file, error: item.error }
  const decoded = await decodeImage(item.file, signal)
  job.trackBitmap(decoded.bitmap)
  try {
    const format = formatChoice.value === 'keep' ? defaultFormat(decoded.format, webpOk.value) : formatChoice.value
    const budget = mode.value === 'target' ? target.value : undefined
    if (
      mode.value === 'target' &&
      budget &&
      format === decoded.format &&
      item.file.size <= budget &&
      !allowSmaller.value
    ) {
      return {
        id: item.id,
        name: item.file.name,
        file: item.file,
        blob: item.file,
        format: decoded.format,
        width: decoded.width,
        height: decoded.height,
        met: true,
        usedOriginal: true,
        quality: null,
      }
    }
    let output = { w: decoded.width, h: decoded.height }
    let encoded = await encodeCompressed(decoded.bitmap, {
      format,
      quality: quality.value,
      mode: mode.value,
      target: budget,
      output,
      background: background.value,
      signal,
    })
    if (mode.value === 'target' && budget && !encoded.met && allowSmaller.value) {
      for (const percent of [90, 80, 70, 60, 50, 40]) {
        signal.throwIfAborted()
        output = reducedSize({ w: decoded.width, h: decoded.height }, percent)
        encoded = await encodeCompressed(decoded.bitmap, {
          format,
          quality: quality.value,
          mode: mode.value,
          target: budget,
          output,
          background: background.value,
          signal,
        })
        if (encoded.met) break
      }
    }
    return {
      id: item.id,
      name: item.file.name,
      file: item.file,
      blob: encoded.blob,
      format,
      width: output.w,
      height: output.h,
      met: encoded.met,
      usedOriginal: false,
      quality: encoded.quality,
    }
  } catch (error) {
    return { id: item.id, name: item.file.name, file: item.file, error: publicMessage(error) }
  } finally {
    job.releaseBitmap(decoded.bitmap)
  }
}

async function download() {
  if (!items.value.length) return
  await run(async ({ id, signal }) => {
    const rows: ResultRow[] = []
    for (const [index, item] of items.value.entries()) {
      if (!stillCurrent(id)) return
      message.value = 'Compressing ' + (index + 1) + ' of ' + items.value.length + '…'
      rows.push(await compressItem(item, signal))
    }
    if (!stillCurrent(id)) return
    results.value = rows
    const successful = rows.filter((row) => row.blob && row.format)
    for (const row of successful) {
      downloadBlob(row.blob!, safeDownloadName(row.name, row.usedOriginal ? '-original' : '-pixprep', row.format!))
    }
    const failed = rows.filter((row) => row.error).length
    const unmet = rows.filter((row) => row.blob && row.met === false).length
    if (!successful.length) throw new ImageError(rows[0]?.error || 'Could not compress these images.')
    message.value =
      successful.length +
      ' ready' +
      (failed ? ' · ' + failed + ' failed' : '') +
      (unmet ? ' · ' + unmet + ' missed the target' : '')
  })
}

function saveRow(row: ResultRow, original = false) {
  if (original) {
    downloadBlob(row.file, safeDownloadName(row.name, '-original', inputFormat.value))
    return
  }
  if (row.blob && row.format) downloadBlob(row.blob, safeDownloadName(row.name, '-pixprep', row.format))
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

onMounted(async () => {
  const support = await detectEncoderSupport()
  webpOk.value = support.webp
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
        <button
          v-else
          type="button"
          class="text-btn"
          :aria-label="'Preview ' + item.file.name"
          @click="showPreview(item)"
        >
          Preview
        </button>
      </div>
      <div v-for="row in results" :key="'r-' + row.id" class="result">
        <template v-if="row.error">{{ row.name }} · {{ row.error }}</template>
        <template v-else>
          {{ row.format === 'jpeg' ? 'JPG' : row.format?.toUpperCase() }}
          · {{ formatBytes(row.blob?.size || 0) }}
          · {{ row.width }} × {{ row.height }} px
          <template v-if="savingsPercent(row.file.size, row.blob?.size || 0) != null">
            · {{ savingsPercent(row.file.size, row.blob?.size || 0)!.toFixed(1) }}% saved
          </template>
          <template v-if="mode === 'target'">
            · {{ row.met ? 'Target met' : 'Target not met' }}
          </template>
          <template v-if="row.usedOriginal"> · Original file, not re-encoded. Metadata may remain.</template>
          <button type="button" class="text-btn" @click="saveRow(row)">Download {{ row.name }}</button>
          <button
            v-if="(row.blob?.size || 0) >= row.file.size || row.met === false"
            type="button"
            class="text-btn"
            @click="saveRow(row, true)"
          >
            Download original
          </button>
        </template>
      </div>
    </template>
    <label class="check">
      <input v-model="mode" type="radio" name="mode" value="quality">
      Quality
    </label>
    <label class="check">
      <input v-model="mode" type="radio" name="mode" value="target">
      Maximum size
    </label>
    <label>
      Save as
      <select v-model="formatChoice" name="fmt">
        <option value="keep">Keep original format</option>
        <option value="jpeg">JPG</option>
        <option value="png">PNG</option>
        <option v-if="webpOk" value="webp">WebP</option>
      </select>
    </label>
    <label v-if="mode === 'quality' && outputFormat !== 'png'">
      Quality
      <output>{{ quality }}%</output>
      <input v-model.number="quality" type="range" name="quality" min="10" max="100" aria-label="Quality">
    </label>
    <p v-if="outputFormat === 'png'" class="soft">
      PNG is lossless. The quality slider does not change PNG size. Choose JPG or WebP for a smaller lossy file.
    </p>
    <template v-if="mode === 'target'">
      <label>
        Target preset
        <select v-model="preset" name="preset" :disabled="useCustom">
          <option v-for="item in TARGET_PRESETS" :key="item.label" :value="item.label">{{ item.label }}</option>
        </select>
      </label>
      <label class="check">
        <input v-model="useCustom" type="checkbox" name="custom">
        Custom size
      </label>
      <div v-if="useCustom" class="field-row">
        <label>
          Size
          <input v-model.number="customValue" type="number" name="target" min="1" step="1">
        </label>
        <label>
          Unit
          <select v-model="customUnit" name="unit">
            <option value="KB">KB</option>
            <option value="MB">MB</option>
          </select>
        </label>
      </div>
      <p class="soft">100 KB means at most 100,000 bytes. Dimensions stay the same unless you allow a smaller size.</p>
      <label class="check">
        <input v-model="allowSmaller" type="checkbox" name="smaller">
        Allow smaller dimensions if the target is not met
      </label>
    </template>
    <label v-if="outputFormat === 'jpeg' && hasAlpha">
      JPEG background
      <input v-model="background" type="color" name="background">
    </label>
    <p class="soft">Keep original format is the default. Lossy output is not identical to the source.</p>
  </EditorChrome>
</template>
