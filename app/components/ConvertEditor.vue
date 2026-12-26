<script setup lang="ts">
import { ARCHIVE_NAMES } from '~/lib/batch-download'
import { formatByteSize } from '~/lib/byte-format'
import {
  CONVERT_COPY,
  CONVERT_DEFAULTS,
  convertActionLabel,
  convertControlState,
  convertDownloadNames,
  convertFormatLabel,
  convertFriendlyProcessError,
  convertFriendlyUploadError,
  convertNeedsReencode,
} from '~/lib/convert'
import {
  canvas2d,
  decodeImage,
  detectEncoderSupport,
  encodeRaster,
  ImageError,
  publicMessage,
  readHeader,
  sniffFormat,
  type StillFormat,
} from '~/lib/image-io'

interface ResultRow {
  id: string
  name: string
  error?: string
  blob?: Blob
  format?: StillFormat
  width?: number
  height?: number
  kept?: boolean
}

const props = defineProps<{ incoming: File[] }>()
const emit = defineEmits<{ consumed: [] }>()
const warn = inject<(message: string) => void>('toolWarn', () => {})
const { job, state, message, clear, selected, run, stillCurrent } = useJob()
const { items, replace, remove, clear: clearQueue } = useImageQueue(20)
const { downloadBusy, downloadError, cancelArchive, downloadOutputs } = useBatchDownload()
const preview = ref<HTMLCanvasElement>()
const format = ref<StillFormat>(CONVERT_DEFAULTS.format)
const quality = ref(CONVERT_DEFAULTS.quality)
const background = ref(CONVERT_DEFAULTS.background)
const keepOriginal = ref(CONVERT_DEFAULTS.keepOriginal)
const support = ref({ jpeg: true, png: true, webp: true })
const selectedId = ref('')
const results = ref<ResultRow[]>([])
const stale = ref(false)
const resetting = ref(false)
const processingId = ref('')
const itemFormats = ref<Record<string, StillFormat>>({})
const itemErrors = ref<Record<string, string>>({})
const loaded = computed(() => items.value.length > 0 && state.value !== 'idle')
const current = computed(() => items.value.find((item) => item.id === selectedId.value) || items.value[0])
const validItems = computed(() => items.value.filter((item) => !item.error))
const validFormats = computed(() => validItems.value.map((item) => itemFormats.value[item.id]))
const controls = computed(() => convertControlState(validFormats.value, format.value, keepOriginal.value))
const hasResults = computed(() => results.value.some((row) => row.blob) && !stale.value)
const downloadable = computed(() => results.value.filter((row) => row.blob && row.format && !row.error && !stale.value))
const downloadNames = computed(() => {
  const rows = downloadable.value.map((row) => ({ name: row.name, format: row.format! }))
  const names = convertDownloadNames(rows)
  const map: Record<string, string> = {}
  downloadable.value.forEach((row, index) => {
    map[row.id] = names[index]!
  })
  return map
})
const singleDownload = computed(() => downloadable.value.length <= 1)
const primaryLabel = computed(() => {
  if (downloadBusy.value) return 'Preparing download…'
  if (downloadable.value.length > 1) return 'Download all (' + downloadable.value.length + ')'
  return 'Download'
})
const downloadDisabled = computed(() => {
  if (state.value === 'processing' || downloadBusy.value) return true
  if (!validItems.value.length) return true
  if (hasResults.value) return downloadable.value.length === 0
  return false
})
const busy = computed(() => state.value === 'processing' || downloadBusy.value)
const summary = computed(() => {
  const item = current.value
  if (!item) return ''
  return (items.value.length > 1 ? items.value.length + ' images' : formatByteSize(item.file.size) + ' original') +
    (item.width ? ' · ' + item.width + ' × ' + item.height + ' px' : '')
})
const settingsKey = computed(() =>
  JSON.stringify({
    format: format.value,
    quality: quality.value,
    background: background.value,
    keepOriginal: keepOriginal.value,
  }),
)
const duplicateNames = computed(() => {
  const counts: Record<string, number> = {}
  for (const item of items.value) counts[item.file.name] = (counts[item.file.name] || 0) + 1
  return counts
})

function nameOccurrence(item: (typeof items.value)[number]) {
  return items.value.filter((entry) => entry.file.name === item.file.name).findIndex((entry) => entry.id === item.id) + 1
}

function isDuplicateName(item: (typeof items.value)[number]) {
  return (duplicateNames.value[item.file.name] || 0) > 1
}

function rowById(id: string) {
  return results.value.find((row) => row.id === id)
}

function itemError(item: (typeof items.value)[number]) {
  return itemErrors.value[item.id] || item.error || ''
}

function outputName(row: ResultRow) {
  return downloadNames.value[row.id] || ''
}

function sourceLine(item: (typeof items.value)[number]) {
  if (item.error) return ''
  const size = formatByteSize(item.file.size)
  return item.width && item.height ? size + ' · ' + item.width + ' × ' + item.height + ' px' : size
}

function resultLine(row: ResultRow) {
  if (row.error) return row.error
  if (row.kept) {
    return (
      'Original kept · ' +
      convertFormatLabel(row.format) +
      ' · ' +
      formatByteSize(row.blob?.size || 0) +
      (row.width && row.height ? ' · ' + row.width + ' × ' + row.height + ' px' : '')
    )
  }
  return (
    convertFormatLabel(row.format) +
    ' · ' +
    formatByteSize(row.blob?.size || 0) +
    (row.width && row.height ? ' · ' + row.width + ' × ' + row.height + ' px' : '')
  )
}

function statusFor(item: (typeof items.value)[number]) {
  if (item.error) return 'Failed'
  if (processingId.value === item.id) return 'Processing'
  const row = rowById(item.id)
  if (!row) return 'Ready'
  if (row.error) return 'Failed'
  if (row.kept) return 'Original kept'
  return 'Converted'
}

async function sniffFile(file: File) {
  if (file.size < 12) return undefined
  try {
    return sniffFormat(new Uint8Array(await file.slice(0, 16).arrayBuffer()))
  } catch {
    return undefined
  }
}

async function classifyErrors() {
  const next: Record<string, string> = {}
  for (const item of items.value) {
    if (!item.error) continue
    next[item.id] = convertFriendlyUploadError(item.file.size, item.error, await sniffFile(item.file))
  }
  itemErrors.value = next
}

async function rememberFormats() {
  const next: Record<string, StillFormat> = {}
  for (const item of items.value) {
    if (item.error) continue
    try {
      const header = await readHeader(item.file, item.file.type)
      next[item.id] = header.format
    } catch {
      /* invalid files stay out of control calculations */
    }
  }
  itemFormats.value = next
}

function clearPreview() {
  const canvas = preview.value
  if (!canvas) return
  canvas.width = 320
  canvas.height = 200
  const ctx = canvas.getContext('2d')
  ctx?.clearRect(0, 0, canvas.width, canvas.height)
}

async function showPreview(item = current.value) {
  if (!item || item.error) {
    if (!validItems.value.length) clearPreview()
    return
  }
  const id = job.generation
  try {
    const decoded = await decodeImage(item.file, job.signal)
    job.trackBitmap(decoded.bitmap)
    if (!stillCurrent(id) && state.value !== 'idle') {
      job.releaseBitmap(decoded.bitmap)
      return
    }
    selectedId.value = item.id
    itemFormats.value = { ...itemFormats.value, [item.id]: decoded.format }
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
  } catch {
    /* keep the editor mounted if a preview decode fails */
  }
}

async function load(files: File[]) {
  if (!files.length) return
  const id = job.start()
  selected()
  results.value = []
  stale.value = false
  processingId.value = ''
  downloadError.value = ''
  itemErrors.value = {}
  itemFormats.value = {}
  try {
    await replace(files, job.signal)
    if (!stillCurrent(id)) {
      clearQueue()
      return
    }
    await classifyErrors()
    await rememberFormats()
    if (!stillCurrent(id)) {
      clearQueue()
      return
    }
    const first = items.value.find((item) => !item.error)
    if (first) await showPreview(first)
    else {
      selectedId.value = items.value[0]?.id || ''
      clearPreview()
    }
    if (!stillCurrent(id)) {
      clearQueue()
      return
    }
    selected()
  } catch (error) {
    if (!stillCurrent(id)) return
    resetWorkspace(false)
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

function restoreDefaults() {
  format.value = support.value[CONVERT_DEFAULTS.format] ? CONVERT_DEFAULTS.format : support.value.jpeg ? 'jpeg' : 'webp'
  quality.value = CONVERT_DEFAULTS.quality
  background.value = CONVERT_DEFAULTS.background
  keepOriginal.value = CONVERT_DEFAULTS.keepOriginal
  selectedId.value = ''
}

function resetWorkspace(restoreSettings = true) {
  resetting.value = true
  cancelArchive()
  job.cancel()
  clearQueue()
  results.value = []
  selectedId.value = ''
  stale.value = false
  processingId.value = ''
  itemFormats.value = {}
  itemErrors.value = {}
  downloadError.value = ''
  if (restoreSettings) restoreDefaults()
  clear()
  void nextTick(() => {
    resetting.value = false
    document.querySelector<HTMLButtonElement>('[data-pick="tool"]')?.focus()
  })
}

function reset() {
  resetWorkspace(true)
}

function invalidateResults() {
  if (!items.value.length || (!results.value.length && !stale.value && state.value !== 'processing')) return
  results.value = []
  stale.value = true
  downloadError.value = ''
  cancelArchive()
  message.value = 'Settings changed. Convert again to update the result.'
}

function refreshSummary() {
  const ok = results.value.filter((row) => row.blob && row.format)
  const failed = results.value.filter((row) => row.error).length + items.value.filter((item) => item.error && !rowById(item.id)).length
  if (!ok.length && !results.value.length) return
  message.value =
    (ok.length ? ok.length + ' converted' : '') +
    (failed ? (ok.length ? ' · ' : '') + failed + ' failed' : '')
}

async function exportRows(rows: ResultRow[]) {
  const outputs = rows
    .filter((row) => row.blob && row.format && downloadNames.value[row.id])
    .map((row) => ({ blob: row.blob!, name: downloadNames.value[row.id]! }))
  if (!outputs.length) return
  if (outputs.length > 1) message.value = 'Preparing download…'
  const result = await downloadOutputs(outputs, ARCHIVE_NAMES.converted)
  if (!result) return
  message.value = result.count + (result.count === 1 ? ' file' : ' files') + ' downloaded'
}

async function convertAll() {
  if (!support.value[format.value]) {
    message.value = CONVERT_COPY.browserFormat
    return
  }
  await run(async ({ id, signal }) => {
    const rows: ResultRow[] = []
    const queue = items.value
    for (const [index, item] of queue.entries()) {
      if (!stillCurrent(id)) {
        processingId.value = ''
        return
      }
      processingId.value = item.id
      message.value = queue.length > 1 ? 'Converting image ' + (index + 1) + ' of ' + queue.length + '…' : 'Converting…'
      if (item.error) {
        rows.push({ id: item.id, name: item.file.name, error: itemError(item) })
        continue
      }
      try {
        const decoded = await decodeImage(item.file, signal)
        job.trackBitmap(decoded.bitmap)
        try {
          if (!convertNeedsReencode(decoded.format, format.value, keepOriginal.value)) {
            rows.push({
              id: item.id,
              name: item.file.name,
              blob: item.file,
              format: decoded.format,
              width: decoded.width,
              height: decoded.height,
              kept: true,
            })
            continue
          }
          const canvas = canvas2d(decoded.width, decoded.height)
          const ctx = canvas.getContext('2d')
          if (!ctx) throw new ImageError(CONVERT_COPY.convertFailed)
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
            width: decoded.width,
            height: decoded.height,
          })
        } finally {
          job.releaseBitmap(decoded.bitmap)
        }
      } catch (error) {
        rows.push({
          id: item.id,
          name: item.file.name,
          error: convertFriendlyProcessError(publicMessage(error)),
        })
      }
    }
    if (!stillCurrent(id)) return
    processingId.value = ''
    results.value = rows
    stale.value = false
    const ok = rows.filter((row) => row.blob && row.format)
    if (!ok.length) throw new ImageError(rows[0]?.error || CONVERT_COPY.convertFailed)
    const failed = rows.filter((row) => row.error).length
    message.value = ok.length + ' converted' + (failed ? ' · ' + failed + ' failed' : '')
    await exportRows(ok)
    if (failed) refreshSummary()
  })
}

async function download() {
  if (!items.value.length || downloadBusy.value || downloadDisabled.value) return
  if (downloadable.value.length && !stale.value) {
    try {
      await exportRows(downloadable.value)
    } catch {
      message.value = downloadError.value || 'Could not prepare the download. Try again.'
    }
    return
  }
  await convertAll()
}

function saveRow(row: ResultRow) {
  if (!row.blob || !row.format || stale.value) return
  const name = outputName(row)
  if (!name) return
  void downloadOutputs([{ blob: row.blob, name }], ARCHIVE_NAMES.converted)
}

async function removeItem(id: string) {
  if (busy.value) return
  const index = items.value.findIndex((item) => item.id === id)
  const remaining = items.value.filter((item) => item.id !== id)
  remove(id)
  results.value = results.value.filter((row) => row.id !== id)
  itemErrors.value = Object.fromEntries(Object.entries(itemErrors.value).filter(([key]) => key !== id))
  itemFormats.value = Object.fromEntries(Object.entries(itemFormats.value).filter(([key]) => key !== id))
  cancelArchive()
  if (!remaining.length) {
    resetWorkspace(true)
    return
  }
  if (selectedId.value === id) {
    const next =
      remaining.slice(index).find((item) => !item.error) ||
      [...remaining.slice(0, index)].reverse().find((item) => !item.error)
    if (next) await showPreview(next)
    else {
      selectedId.value = remaining[0]?.id || ''
      clearPreview()
    }
  }
  if (results.value.length) refreshSummary()
  await nextTick()
  const focusTarget =
    document.querySelector<HTMLButtonElement>('[data-remove="' + (remaining[index]?.id || remaining[index - 1]?.id || '') + '"]') ||
    document.querySelector<HTMLButtonElement>('[data-pick="tool"]')
  focusTarget?.focus()
}

watch(() => props.incoming, (files) => {
  if (files.length) {
    void load(files)
    emit('consumed')
  }
}, { immediate: true })

watch(settingsKey, (next, prev) => {
  if (resetting.value || !prev || next === prev) return
  if (state.value === 'processing') {
    job.cancel()
    selected()
    processingId.value = ''
  }
  invalidateResults()
})

onMounted(async () => {
  support.value = await detectEncoderSupport()
  if (!support.value[format.value]) format.value = support.value.png ? 'png' : 'jpeg'
})
onBeforeUnmount(() => {
  cancelArchive()
  resetWorkspace(true)
})
</script>
<template>
  <EditorChrome
    multiple
    :loaded="loaded"
    :summary="summary"
    :status="message"
    :status-error="state === 'error' || Boolean(downloadError)"
    :busy="busy"
    :download-disabled="downloadDisabled"
    :primary-label="primaryLabel"
    @sample="sample"
    @reset="reset"
    @submit="download"
  >
    <template #preview>
      <canvas id="preview" ref="preview" class="checker" aria-label="Image preview" />
    </template>
    <template #queue>
      <div
        v-for="item in items"
        :key="item.id"
        class="item convert-card"
        :class="{ selected: item.id === selectedId }"
        :aria-current="item.id === selectedId ? 'true' : undefined"
      >
        <div class="convert-card-head">
          <img v-if="item.thumbUrl" :src="item.thumbUrl" alt="">
          <span :title="item.file.name">{{ item.file.name }}</span>
          <button
            v-if="!item.error"
            type="button"
            class="text-btn"
            :disabled="busy"
            :aria-label="convertActionLabel('Preview', item.file.name, nameOccurrence(item), isDuplicateName(item))"
            @click="showPreview(item)"
          >
            Preview
          </button>
          <button
            type="button"
            class="convert-remove"
            :data-remove="item.id"
            :disabled="busy"
            :aria-label="convertActionLabel('Remove', item.file.name, nameOccurrence(item), isDuplicateName(item))"
            @click="removeItem(item.id)"
          >
            <SiteIcon name="x" />
          </button>
        </div>
        <p v-if="!item.error" class="convert-meta">{{ sourceLine(item) }}</p>
        <p v-if="item.error" :id="'convert-error-' + item.id" class="error">{{ itemError(item) }}</p>
        <p v-else-if="processingId === item.id" class="convert-meta" role="status">Processing</p>
        <div v-else-if="rowById(item.id)" class="result">
          <p v-if="rowById(item.id)?.error" :id="'convert-error-' + item.id" class="error">{{ rowById(item.id)?.error }}</p>
          <template v-else>
            <p class="result-line">{{ statusFor(item) === 'Original kept' ? 'Original kept' : resultLine(rowById(item.id)!) }}</p>
            <p v-if="rowById(item.id)?.kept" class="soft">Original metadata may remain.</p>
            <p v-if="outputName(rowById(item.id)!)" class="convert-meta">{{ outputName(rowById(item.id)!) }}</p>
            <div v-if="!singleDownload" class="result-actions">
              <button
                type="button"
                class="text-btn"
                :aria-label="'Download ' + outputName(rowById(item.id)!)"
                @click="saveRow(rowById(item.id)!)"
              >
                Download
              </button>
            </div>
          </template>
        </div>
        <p v-else-if="!item.error" class="convert-meta">{{ statusFor(item) }}</p>
      </div>
      <p v-if="downloadError" class="error" role="alert">{{ downloadError }}</p>
    </template>
    <label>
      Convert to
      <select v-model="format" name="fmt">
        <option v-if="support.jpeg" value="jpeg">JPG</option>
        <option v-if="support.png" value="png">PNG</option>
        <option v-if="support.webp" value="webp">WebP</option>
      </select>
    </label>
    <label v-if="controls.qualityVisible">
      Quality
      <output>{{ quality }}%</output>
      <input
        v-model.number="quality"
        type="range"
        name="quality"
        min="10"
        max="100"
        aria-label="Quality"
        :disabled="!controls.qualityEnabled"
      >
    </label>
    <p v-else class="soft">PNG is lossless. Quality does not apply.</p>
    <label v-if="controls.backgroundVisible" class="check">
      JPEG background
      <input v-model="background" type="color" name="background" :disabled="!controls.backgroundEnabled">
    </label>
    <p v-if="controls.backgroundVisible" class="soft">Transparent pixels are filled with the JPEG background. White is the default.</p>
    <CheckInput v-model="keepOriginal" name="keep">Keep the original file when it is already the selected format</CheckInput>
    <p v-if="controls.helper" class="soft">{{ controls.helper }}</p>
  </EditorChrome>
</template>
