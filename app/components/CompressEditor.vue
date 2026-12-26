<script setup lang="ts">
import {
  defaultFormat,
  parseTargetBytes,
  PNG_STRENGTH_COLORS,
  sizeChangeLabel,
  TARGET_PRESETS,
  uniqueDownloadName,
  type CompressMode,
  type PngMode,
  type PngStrength,
  type SizeUnit,
} from '~/lib/compress'
import { compressOne, type CompressOutcome, type CompressStage } from '~/lib/compress-run'
import { formatBytePair, formatByteSize, formatTargetHelp, overLimitLabel } from '~/lib/byte-format'
import {
  decodeImage,
  detectEncoderSupport,
  downloadBlob,
  ImageError,
  publicMessage,
  readHeader,
  safeDownloadName,
  type StillFormat,
} from '~/lib/image-io'

interface ResultRow extends Partial<CompressOutcome> {
  id: string
  name: string
  file: File
  error?: string
  sourceFormat?: StillFormat
}

interface SkippedFile {
  name: string
  reason: string
}

const STAGE_LABEL: Record<CompressStage, string> = {
  analysing: 'Analysing image…',
  'optimizing-png': 'Optimizing PNG…',
  'reducing-colours': 'Reducing colours…',
  'finding-size': 'Finding the best size…',
  finalizing: 'Finalizing image…',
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
const pngMode = ref<PngMode>('smart')
const pngStrength = ref<PngStrength>('balanced')
const preset = ref('100 KB')
const customValue = ref('100')
const customUnit = ref<SizeUnit>('KB')
const useCustom = ref(false)
const allowSmaller = ref(false)
const background = ref('#ffffff')
const webpOk = ref(true)
const selectedId = ref('')
const results = ref<ResultRow[]>([])
const stale = ref(false)
const previewKind = ref<'original' | 'result'>('original')
const includeMisses = ref(false)
const pngTouched = ref(false)
const itemFormats = ref<Record<string, StillFormat>>({})
const itemAlpha = ref<Record<string, boolean | undefined>>({})
const skipped = ref<SkippedFile[]>([])
const skipNotice = ref('')
const downloadBusy = ref(false)
const downloadError = ref('')
const resetting = ref(false)
let zipAbort: AbortController | undefined
const loaded = computed(() => items.value.length > 0 && state.value !== 'idle')
const current = computed(() => items.value.find((item) => item.id === selectedId.value) || items.value[0])
const validItems = computed(() => items.value.filter((item) => !item.error))
const singleImage = computed(() => validItems.value.length <= 1)
const summary = computed(() => {
  const item = current.value
  if (!item) return ''
  const count = validItems.value.length || items.value.length
  const size = item.width && item.height ? item.width + ' × ' + item.height + ' px' : ''
  return (count > 1 ? count + ' images' : formatByteSize(item.file.size) + ' original') + (size ? ' · ' + size : '')
})
const targetError = computed(() => {
  if (mode.value !== 'target' || !useCustom.value) return ''
  try {
    parseTargetBytes(customValue.value, customUnit.value)
    return ''
  } catch (error) {
    return error instanceof Error ? error.message : 'Enter a positive target size.'
  }
})
const target = computed(() => {
  if (mode.value !== 'target' || targetError.value) return
  if (useCustom.value) return parseTargetBytes(customValue.value, customUnit.value)
  const found = TARGET_PRESETS.find((item) => item.label === preset.value) || TARGET_PRESETS[2]!
  return parseTargetBytes(found.value, found.unit)
})
const plannedFormats = computed(() =>
  items.value
    .filter((item) => !item.error)
    .map((item) => {
      const source = itemFormats.value[item.id] || 'jpeg'
      return formatChoice.value === 'keep' ? defaultFormat(source, webpOk.value) : formatChoice.value
    }),
)
const anyPng = computed(() => plannedFormats.value.includes('png'))
const anyLossy = computed(() => plannedFormats.value.some((format) => format !== 'png'))
const mixedOutputs = computed(() => anyPng.value && anyLossy.value)
const allLosslessPng = computed(() => anyPng.value && !anyLossy.value && pngMode.value === 'lossless')
const needsJpegBackground = computed(() =>
  items.value.some((item) => {
    if (item.error) return false
    const source = itemFormats.value[item.id]
    const output = formatChoice.value === 'keep' ? defaultFormat(source || 'jpeg', webpOk.value) : formatChoice.value
    if (output !== 'jpeg' || source === 'jpeg') return false
    const alpha = itemAlpha.value[item.id]
    if (alpha === true) return true
    if (alpha === false && source) return false
    return source === 'png' || source === 'webp' || !source
  }),
)
const hasResults = computed(() => results.value.some((row) => row.blob) && !stale.value)
const downloadable = computed(() =>
  results.value.filter((row) => {
    if (!row.blob || row.error || stale.value) return false
    if (mode.value === 'target' && row.met === false && !includeMisses.value) return false
    return true
  }),
)
const missedCount = computed(() => results.value.filter((row) => row.blob && row.met === false).length)
const failedCount = computed(() => results.value.filter((row) => row.error).length)
const metCount = computed(() => results.value.filter((row) => row.blob && row.met !== false).length)
const primaryRows = computed(() => {
  if (singleImage.value) {
    const row = results.value.find((entry) => entry.blob && !entry.error)
    return row ? [row] : []
  }
  return downloadable.value
})
const primaryLabel = computed(() => {
  if (downloadBusy.value) return 'Preparing download…'
  if (!hasResults.value) {
    if (stale.value) return items.value.length > 1 ? 'Compress images' : 'Compress again'
    return items.value.length > 1 ? 'Compress images' : 'Compress'
  }
  if (singleImage.value) {
    const row = primaryRows.value[0]
    if (row?.met === false) return 'Download anyway'
    return 'Download'
  }
  return 'Download all (' + downloadable.value.length + ')'
})
const downloadDisabled = computed(() => {
  if (Boolean(targetError.value) || downloadBusy.value) return true
  if (!hasResults.value) return false
  if (singleImage.value) return !primaryRows.value.length
  return downloadable.value.length === 0
})
const downloadHint = computed(() => {
  if (!hasResults.value || singleImage.value || downloadable.value.length) return ''
  if (mode.value === 'target' && missedCount.value && !includeMisses.value) {
    return 'No files met the target. Include files that missed the target to download them.'
  }
  return 'No compressed files are ready to download.'
})
const targetHelp = computed(() => {
  if (mode.value !== 'target' || !target.value) return ''
  return formatTargetHelp(target.value) + ' Dimensions stay the same unless you allow a smaller size.'
})
const settingsKey = computed(() =>
  JSON.stringify({
    mode: mode.value,
    formatChoice: formatChoice.value,
    quality: quality.value,
    pngMode: pngMode.value,
    pngStrength: pngStrength.value,
    preset: preset.value,
    customValue: customValue.value,
    customUnit: customUnit.value,
    useCustom: useCustom.value,
    allowSmaller: allowSmaller.value,
    background: background.value,
  }),
)

function formatLabel(format?: StillFormat) {
  if (format === 'jpeg') return 'JPG'
  return format ? format.toUpperCase() : ''
}

function friendlyReason(reason: string) {
  if (/could not read this image|JPG, PNG or WebP/i.test(reason)) {
    return 'This image is damaged or cannot be opened.'
  }
  return reason
}

function outputName(row: ResultRow, original = false) {
  if (original) {
    const source = itemFormats.value[row.id] || row.sourceFormat || row.format || 'png'
    return safeDownloadName(row.name, '', source)
  }
  return safeDownloadName(row.name, '', row.format || 'png')
}

function rowById(id: string) {
  return results.value.find((row) => row.id === id)
}

function stageMessage(stage: CompressStage, index: number, total: number) {
  const label = STAGE_LABEL[stage]
  return total > 1 ? label.replace('…', '') + ' · Image ' + (index + 1) + ' of ' + total : label
}

async function paintPreview(source: CanvasImageSource, width: number, height: number) {
  await nextTick()
  const canvas = preview.value
  if (!canvas) return
  const ratio = Math.min(1, 1400 / Math.max(width, height))
  canvas.width = Math.max(1, Math.round(width * ratio))
  canvas.height = Math.max(1, Math.round(height * ratio))
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
}

async function showPreview(item = current.value) {
  if (!item || item.error) return
  const id = job.generation
  const decoded = await decodeImage(item.file, job.signal)
  job.trackBitmap(decoded.bitmap)
  if (!stillCurrent(id) && state.value !== 'idle') {
    job.releaseBitmap(decoded.bitmap)
    return
  }
  selectedId.value = item.id
  itemFormats.value = { ...itemFormats.value, [item.id]: decoded.format }
  itemAlpha.value = { ...itemAlpha.value, [item.id]: decoded.alpha }
  const row = results.value.find((entry) => entry.id === item.id)
  if (previewKind.value === 'result' && row?.blob && !stale.value) {
    const bitmap = await createImageBitmap(row.blob)
    await paintPreview(bitmap, bitmap.width, bitmap.height)
    bitmap.close()
  } else {
    previewKind.value = row?.blob && !stale.value ? previewKind.value : 'original'
    await paintPreview(decoded.bitmap, decoded.width, decoded.height)
  }
  job.releaseBitmap(decoded.bitmap)
}

async function rememberFormats() {
  const nextFormats: Record<string, StillFormat> = {}
  const nextAlpha: Record<string, boolean | undefined> = {}
  for (const item of items.value) {
    if (item.error) continue
    try {
      const header = await readHeader(item.file, item.file.type)
      nextFormats[item.id] = header.format
      nextAlpha[item.id] = header.alpha
    } catch {
      nextAlpha[item.id] = undefined
    }
  }
  itemFormats.value = nextFormats
  itemAlpha.value = nextAlpha
}

function collectSkipped() {
  skipped.value = items.value
    .filter((item) => item.error)
    .map((item) => ({ name: item.file.name, reason: friendlyReason(item.error || '') }))
  const accepted = items.value.filter((item) => !item.error).length
  const rejected = skipped.value.length
  skipNotice.value = rejected
    ? accepted +
      (accepted === 1 ? ' image added' : ' images added') +
      ' · ' +
      rejected +
      (rejected === 1 ? ' file skipped' : ' files skipped')
    : ''
}

async function load(files: File[]) {
  if (!files.length) return
  const id = job.start()
  selected()
  results.value = []
  stale.value = false
  previewKind.value = 'original'
  includeMisses.value = false
  downloadError.value = ''
  skipped.value = []
  skipNotice.value = ''
  try {
    await replace(files, job.signal)
    if (!stillCurrent(id)) return
    await rememberFormats()
    collectSkipped()
    const first = items.value.find((item) => !item.error) || items.value[0]
    if (first && !first.error) await showPreview(first)
    else if (items.value.every((item) => item.error)) {
      const detail = skipped.value
        .map((file) => file.name + ' — ' + file.reason)
        .slice(0, 3)
        .join(' ')
      warn(detail || items.value[0]?.error || 'Select a still JPG, PNG or WebP image.')
      resetWorkspace(false)
      return
    }
    if (!stillCurrent(id)) return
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

function invalidateResults() {
  if (!items.value.length || (!results.value.length && !stale.value && state.value !== 'processing')) return
  results.value = []
  stale.value = true
  previewKind.value = 'original'
  includeMisses.value = false
  downloadError.value = ''
  message.value = 'Settings changed. Compress again to update the result.'
  void stopPngWork()
  if (current.value) void showPreview(current.value)
}

async function stopPngWork() {
  if (!pngTouched.value) return
  const png = await import('~/lib/png-client')
  png.stopPngWorker()
}

function restoreDefaults() {
  mode.value = 'quality'
  formatChoice.value = 'keep'
  quality.value = 80
  pngMode.value = 'smart'
  pngStrength.value = 'balanced'
  preset.value = '100 KB'
  customValue.value = '100'
  customUnit.value = 'KB'
  useCustom.value = false
  allowSmaller.value = false
  background.value = '#ffffff'
  includeMisses.value = false
  previewKind.value = 'original'
  selectedId.value = ''
}

function cancelArchive() {
  zipAbort?.abort()
  zipAbort = undefined
  downloadBusy.value = false
}

function resetWorkspace(restoreSettings = true) {
  resetting.value = true
  cancelArchive()
  void stopPngWork()
  job.cancel()
  clearQueue()
  results.value = []
  selectedId.value = ''
  stale.value = false
  previewKind.value = 'original'
  includeMisses.value = false
  pngTouched.value = false
  itemFormats.value = {}
  itemAlpha.value = {}
  skipped.value = []
  skipNotice.value = ''
  downloadError.value = ''
  if (restoreSettings) restoreDefaults()
  else allowSmaller.value = false
  clear()
  void nextTick(() => {
    resetting.value = false
    document.querySelector<HTMLButtonElement>('[data-pick="tool"]')?.focus()
  })
}

function reset() {
  resetWorkspace(true)
}

function settingsForRun() {
  if (mode.value === 'target') {
    if (targetError.value) throw new RangeError(targetError.value)
    if (!target.value) throw new RangeError('Enter a positive target size.')
  }
  return {
    mode: mode.value,
    formatChoice: formatChoice.value,
    quality: quality.value,
    pngMode: pngMode.value,
    pngStrength: pngStrength.value,
    target: target.value,
    allowSmaller: allowSmaller.value && !allLosslessPng.value,
    background: background.value,
    webpOk: webpOk.value,
  }
}

async function compressItem(
  item: (typeof items.value)[number],
  signal: AbortSignal,
  index: number,
  total: number,
): Promise<ResultRow> {
  if (item.error) return { id: item.id, name: item.file.name, file: item.file, error: friendlyReason(item.error) }
  try {
    const outcome = await compressOne(item.file, settingsForRun(), signal, (stage) => {
      if (stillCurrent(job.generation)) message.value = stageMessage(stage, index, total)
    })
    return { id: item.id, name: item.file.name, file: item.file, sourceFormat: itemFormats.value[item.id], ...outcome }
  } catch (error) {
    return { id: item.id, name: item.file.name, file: item.file, error: publicMessage(error) }
  }
}

async function compressAll() {
  await run(async ({ id, signal }) => {
    const rows: ResultRow[] = []
    if (anyPng.value) pngTouched.value = true
    const queue = items.value
    for (const [index, item] of queue.entries()) {
      if (!stillCurrent(id)) return
      message.value = stageMessage('analysing', index, queue.length)
      rows.push(await compressItem(item, signal, index, queue.length))
    }
    if (!stillCurrent(id)) return
    results.value = rows
    stale.value = false
    previewKind.value = 'result'
    const successful = rows.filter((row) => row.blob && row.format)
    if (!successful.length) throw new ImageError(rows[0]?.error || 'Could not compress these images.')
    const failed = rows.filter((row) => row.error).length
    const unmet = rows.filter((row) => row.blob && row.met === false).length
    const met = rows.filter((row) => row.blob && row.met !== false).length
    message.value =
      (mode.value === 'target' ? met + ' met' : successful.length + ' ready') +
      (failed ? ' · ' + failed + ' failed' : '') +
      (unmet ? ' · ' + unmet + ' missed' : '')
    if (current.value) await showPreview(current.value)
  })
}

async function downloadZip(rows: ResultRow[]) {
  cancelArchive()
  zipAbort = new AbortController()
  const signal = zipAbort.signal
  downloadBusy.value = true
  downloadError.value = ''
  message.value = 'Preparing download…'
  try {
    const { buildStoredZip, COMPRESSED_ZIP_NAME } = await import('~/lib/zip-export')
    const used = new Set<string>()
    const entries = []
    for (const row of rows) {
      signal.throwIfAborted()
      if (!row.blob || !row.format) continue
      const name = uniqueDownloadName(outputName(row), used)
      entries.push({ name, bytes: new Uint8Array(await row.blob.arrayBuffer()) })
    }
    if (!entries.length) throw new Error('empty')
    const zipped = await buildStoredZip(entries, signal)
    signal.throwIfAborted()
    downloadBlob(new Blob([zipped], { type: 'application/zip' }), COMPRESSED_ZIP_NAME)
    message.value = entries.length + (entries.length === 1 ? ' file' : ' files') + ' downloaded'
  } catch (error) {
    if (signal.aborted || (error instanceof DOMException && error.name === 'AbortError')) return
    downloadError.value = 'Could not prepare the ZIP download. Try again.'
    message.value = downloadError.value
  } finally {
    if (zipAbort?.signal === signal) {
      downloadBusy.value = false
      zipAbort = undefined
    }
  }
}

function downloadRows(rows: ResultRow[]) {
  if (rows.length === 1) {
    const row = rows[0]!
    if (row.blob && row.format) downloadBlob(row.blob, outputName(row))
    return
  }
  void downloadZip(rows)
}

function saveRow(row: ResultRow, original = false) {
  if (original) {
    downloadBlob(row.file, outputName(row, true))
    return
  }
  if (row.blob && row.format) downloadBlob(row.blob, outputName(row))
}

function submit() {
  if (downloadBusy.value) return
  if (!hasResults.value) {
    void compressAll()
    return
  }
  const rows = primaryRows.value
  if (!rows.length) return
  downloadRows(rows)
}

function cancelRun() {
  cancelArchive()
  void stopPngWork()
  job.cancel()
  selected()
  message.value = 'Cancelled.'
}

function statusText(row: ResultRow) {
  if (row.error) return row.error
  if (stale.value) return 'Settings changed. Compress again to update the result.'
  const output = row.blob?.size || 0
  const limit = target.value || 0
  if (row.usedOriginal && mode.value === 'target' && row.met === false) {
    const pair = formatBytePair(output, limit)
    return 'Original kept · ' + pair.left + ' · Limit ' + pair.right + (overLimitLabel(output, limit) ? ' · ' + overLimitLabel(output, limit) : '')
  }
  if (row.usedOriginal) return 'Original kept. No smaller file with these settings.'
  if (mode.value === 'target' && row.met && target.value) {
    const pair = formatBytePair(output, target.value)
    return pair.left + ' of ' + pair.right + ' · Target met'
  }
  if (mode.value === 'target' && row.met === false && target.value) {
    const pair = formatBytePair(output, target.value)
    const over = overLimitLabel(output, target.value)
    return 'Target missed. Best result ' + pair.left + ' · Limit ' + pair.right + (over ? ' · ' + over : '')
  }
  return 'Ready'
}

function nextHint(row: ResultRow) {
  if (!row.blob || row.met !== false || mode.value !== 'target') return ''
  const hints = []
  if (pngMode.value === 'lossless' && row.format === 'png') hints.push('Switch to Smart')
  if (!allowSmaller.value && !(pngMode.value === 'lossless' && row.format === 'png')) hints.push('allow smaller dimensions')
  if (row.format === 'png') hints.push('choose WebP')
  hints.push('raise the limit')
  return 'You can ' + hints.join(', ') + '.'
}

function sizeLine(row: ResultRow) {
  const pair = formatBytePair(row.file.size, row.blob?.size || 0)
  return (
    pair.left +
    ' → ' +
    pair.right +
    ' · ' +
    formatLabel(row.format) +
    ' · ' +
    row.width +
    ' × ' +
    row.height +
    ' px · ' +
    sizeChangeLabel(row.file.size, row.blob?.size || 0)
  )
}

function showOriginalAction(row: ResultRow) {
  if (row.usedOriginal) return false
  return (row.blob?.size || 0) >= row.file.size || row.met === false || row.format !== itemFormats.value[row.id]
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

watch(settingsKey, (next, prev) => {
  if (resetting.value || !prev || next === prev) return
  if (state.value === 'processing') cancelRun()
  invalidateResults()
})

watch(previewKind, () => {
  if (current.value) void showPreview(current.value)
})

onMounted(async () => {
  const support = await detectEncoderSupport()
  webpOk.value = support.webp
})

onBeforeUnmount(() => {
  cancelArchive()
  void stopPngWork()
  resetWorkspace(true)
})
</script>
<template>
  <EditorChrome
    multiple
    cancelable
    :loaded="loaded"
    :summary="summary"
    :status="message"
    :status-error="state === 'error' || Boolean(downloadError)"
    :busy="state === 'processing' || downloadBusy"
    :download-disabled="downloadDisabled"
    :primary-label="primaryLabel"
    @sample="sample"
    @reset="reset"
    @submit="submit"
    @cancel="cancelRun"
  >
    <template #preview>
      <canvas id="preview" ref="preview" class="checker" aria-label="Image preview" />
    </template>
    <template #queue>
      <div v-if="skipNotice" class="skip-summary" role="status">
        <p>{{ skipNotice }}</p>
        <ul>
          <li v-for="file in skipped" :key="file.name + file.reason">{{ file.name }} — {{ file.reason }}</li>
        </ul>
        <button type="button" class="text-btn" @click="skipNotice = ''; skipped = []">Dismiss</button>
      </div>
      <div v-if="hasResults" class="preview-toggle" role="group" aria-label="Preview source">
        <button type="button" class="text-btn" :aria-pressed="previewKind === 'original'" @click="previewKind = 'original'">
          Original
        </button>
        <button type="button" class="text-btn" :aria-pressed="previewKind === 'result'" @click="previewKind = 'result'">
          Result
        </button>
      </div>
      <div
        v-for="item in items"
        :key="item.id"
        class="item compress-card"
        :class="{ selected: item.id === selectedId }"
        :aria-current="item.id === selectedId ? 'true' : undefined"
      >
        <div class="compress-card-head">
          <img v-if="item.thumbUrl" :src="item.thumbUrl" alt="">
          <span :title="item.file.name">{{ item.file.name }}</span>
          <span v-if="item.error" class="error">{{ friendlyReason(item.error) }}</span>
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
        <div v-if="rowById(item.id)" class="result">
          <template v-if="rowById(item.id)?.error">{{ rowById(item.id)?.error }}</template>
          <template v-else>
            <p class="result-line">{{ sizeLine(rowById(item.id)!) }}</p>
            <p class="result-line">{{ statusText(rowById(item.id)!) }}</p>
            <p v-if="rowById(item.id)?.limitation" class="soft">{{ rowById(item.id)?.limitation }}</p>
            <p v-if="rowById(item.id)?.usedOriginal" class="soft">Original metadata may remain.</p>
            <p v-if="nextHint(rowById(item.id)!)" class="soft">{{ nextHint(rowById(item.id)!) }}</p>
            <div v-if="!singleImage || showOriginalAction(rowById(item.id)!)" class="result-actions">
              <button
                v-if="!singleImage"
                type="button"
                class="text-btn"
                :aria-label="(rowById(item.id)?.met === false ? 'Download anyway ' : 'Download ') + outputName(rowById(item.id)!)"
                @click="saveRow(rowById(item.id)!)"
              >
                {{ rowById(item.id)?.met === false ? 'Download anyway' : 'Download' }}
              </button>
              <button
                v-if="showOriginalAction(rowById(item.id)!)"
                type="button"
                class="text-btn"
                :aria-label="'Download original ' + outputName(rowById(item.id)!, true)"
                @click="saveRow(rowById(item.id)!, true)"
              >
                Download original
              </button>
            </div>
          </template>
        </div>
      </div>
      <p v-if="hasResults && mode === 'target' && !singleImage" class="soft">
        {{ metCount }} met · {{ missedCount }} missed · {{ failedCount }} failed
      </p>
      <CheckInput
        v-if="hasResults && mode === 'target' && missedCount && !singleImage"
        v-model="includeMisses"
        name="include-misses"
      >
        Include files that missed the target
      </CheckInput>
      <p v-if="downloadHint" class="soft">{{ downloadHint }}</p>
      <p v-if="downloadError" class="error" role="alert">{{ downloadError }}</p>
      <button v-if="downloadError" type="button" class="text-btn" @click="submit">Retry download</button>
    </template>
    <RadioInput v-model="mode" name="mode" value="quality">Quality</RadioInput>
    <RadioInput v-model="mode" name="mode" value="target">Maximum size</RadioInput>
    <label>
      Save as
      <select v-model="formatChoice" name="fmt">
        <option value="keep">Keep original format</option>
        <option value="jpeg">JPG</option>
        <option value="png">PNG</option>
        <option v-if="webpOk" value="webp">WebP</option>
      </select>
    </label>
    <label v-if="mode === 'quality' && anyLossy">
      {{ mixedOutputs ? 'JPG and WebP quality' : 'Quality' }}
      <output>{{ quality }}%</output>
      <input v-model.number="quality" type="range" name="quality" min="10" max="100" :aria-label="mixedOutputs ? 'JPG and WebP quality' : 'Quality'">
    </label>
    <fieldset v-if="anyPng" class="png-options">
      <legend>{{ mixedOutputs ? 'PNG compression' : 'PNG compression' }}</legend>
      <RadioInput v-model="pngMode" name="png-mode" value="smart">Smart</RadioInput>
      <RadioInput v-model="pngMode" name="png-mode" value="lossless">Lossless</RadioInput>
      <p v-if="pngMode === 'smart'" class="soft">
        Similar colours may be combined. Transparency is supported. Check gradients and fine detail in the preview.
      </p>
      <p v-else class="soft">Keeps every pixel unchanged. Some PNGs are already optimized.</p>
      <p v-if="formatChoice === 'png' && plannedFormats.length && items.some((item) => itemFormats[item.id] && itemFormats[item.id] !== 'png')" class="soft">
        Lossless conversion keeps the decoded image as displayed. It cannot restore detail already lost in JPG or WebP.
      </p>
      <template v-if="pngMode === 'smart' && mode === 'quality'">
        <RadioInput v-model="pngStrength" name="png-strength" value="gentle">Gentle</RadioInput>
        <RadioInput v-model="pngStrength" name="png-strength" value="balanced">Balanced</RadioInput>
        <RadioInput v-model="pngStrength" name="png-strength" value="strong">Strong</RadioInput>
        <p class="soft">
          {{ pngStrength === 'gentle' ? 'Gentle' : pngStrength === 'strong' ? 'Strong' : 'Balanced' }}
          uses up to {{ PNG_STRENGTH_COLORS[pngStrength] }} colours.
        </p>
      </template>
      <p v-else-if="pngMode === 'smart'" class="soft">Smart chooses colour reduction automatically to approach the size limit.</p>
    </fieldset>
    <template v-if="mode === 'target'">
      <label>
        Target preset
        <select v-model="preset" name="preset" :disabled="useCustom">
          <option v-for="item in TARGET_PRESETS" :key="item.label" :value="item.label">{{ item.label }}</option>
        </select>
      </label>
      <CheckInput v-model="useCustom" name="custom">Custom size</CheckInput>
      <div v-if="useCustom" class="field-row">
        <label>
          Size
          <input v-model="customValue" type="text" inputmode="decimal" name="target" aria-label="Size">
        </label>
        <label>
          Unit
          <select v-model="customUnit" name="unit">
            <option value="KB">KB</option>
            <option value="MB">MB</option>
          </select>
        </label>
      </div>
      <p v-if="targetError" class="error" role="alert">{{ targetError }}</p>
      <p v-if="targetHelp" class="soft">{{ targetHelp }}</p>
      <CheckInput v-model="allowSmaller" name="smaller" :disabled="allLosslessPng">
        Allow smaller dimensions if the target is not met
      </CheckInput>
      <p v-if="allLosslessPng" class="soft">Lossless PNG keeps the original dimensions. Switch to Smart if you need a smaller size.</p>
      <p v-else-if="allowSmaller" class="soft">Smaller dimensions can affect readability. The longest side will not go below 128 px unless the original is already smaller.</p>
    </template>
    <label v-if="needsJpegBackground">
      JPEG background
      <input v-model="background" type="color" name="background">
    </label>
    <p class="soft">Keep original format is the default. Lossy output is not identical to the source.</p>
  </EditorChrome>
</template>
