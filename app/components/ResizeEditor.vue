<script setup lang="ts">
import { defaultFormat } from '~/lib/compress'
import { formatByteSize } from '~/lib/byte-format'
import {
  canvas2d,
  decodeImage,
  detectEncoderSupport,
  encodeRaster,
  ImageError,
  publicMessage,
  safeDownloadName,
  type StillFormat,
} from '~/lib/image-io'
import { IMAGE_COPY, mixedBatchMessage } from '~/lib/image-copy'
import { queueItemToListItem } from '~/lib/image-list'
import {
  AREA_LIMIT,
  canReuseOriginal,
  DEFAULT_QUALITY,
  ENLARGE_WARNING,
  lockedFromSource,
  parsePercentInput,
  parsePixelInput,
  PERCENT_PRESETS,
  planResize,
  type BatchFit,
  type EditedSide,
  type ResizeMode,
} from '~/lib/resize'
import { ARCHIVE_NAMES } from '~/lib/batch-download'

interface ResultRow {
  id: string
  name: string
  error?: string
  before: string
  after?: string
  blob?: Blob
  format?: StillFormat
  width?: number
  height?: number
  unchanged?: boolean
  reused?: boolean
  blocked?: boolean
  note?: string
}

const props = defineProps<{ incoming: File[] }>()
const emit = defineEmits<{ consumed: [] }>()
const warn = inject<(message: string) => void>('toolWarn', () => {})
const { job, state, message, clear, selected, run, stillCurrent } = useJob()
const chrome = ref<{ focusPicker: () => Promise<void> }>()
const { items, replace, remove, clear: clearQueue } = useImageQueue(20)
const { downloadBusy, downloadError, cancelArchive, downloadOutputs } = useBatchDownload()
const preview = ref<HTMLCanvasElement>()
const mode = ref<ResizeMode>('pixels')
const widthText = ref('1')
const heightText = ref('1')
const percentText = ref('100')
const percent = ref(100)
const lock = ref(true)
const batchMode = ref<BatchFit>('fit')
const enlarge = ref(false)
const edited = ref<EditedSide>('width')
const formatChoice = ref<'keep' | StillFormat>('keep')
const quality = ref(DEFAULT_QUALITY)
const background = ref('#ffffff')
const webpOk = ref(true)
const sourceW = ref(0)
const sourceH = ref(0)
const inputFormat = ref<StillFormat>('png')
const selectedId = ref('')
const results = ref<ResultRow[]>([])
const stale = ref(false)
const resetting = ref(false)
const submitAttempted = ref(false)
const touched = reactive({ width: false, height: false, percent: false })
const focused = ref<'width' | 'height' | 'percent' | ''>('')
const lastValid = reactive({ w: 1, h: 1 })
const itemFormats = ref<Record<string, StillFormat>>({})
const itemAlpha = ref<Record<string, boolean | undefined>>({})
const loaded = computed(() => items.value.length > 0 && state.value !== 'idle')
const current = computed(() => items.value.find((item) => item.id === selectedId.value) || items.value[0])
const validItems = computed(() => items.value.filter((item) => !item.error))
const single = computed(() => validItems.value.length === 1)
const outputFormat = computed(() =>
  formatChoice.value === 'keep' ? defaultFormat(inputFormat.value, webpOk.value) : formatChoice.value,
)
const widthParse = computed(() => parsePixelInput(widthText.value, 'width'))
const heightParse = computed(() => parsePixelInput(heightText.value, 'height'))
const percentParse = computed(() => parsePercentInput(percentText.value))
const summary = computed(() => {
  const item = current.value
  if (!item) return ''
  return (items.value.length > 1 ? items.value.length + ' images' : formatByteSize(item.file.size) + ' original') +
    (item.width ? ' · ' + item.width + ' × ' + item.height + ' px' : '')
})
const listItems = computed(() =>
  items.value.map((item) =>
    queueItemToListItem(item, {
      error: item.error,
      sizeLabel: formatByteSize(item.file.size),
    }),
  ),
)
const settingsKey = computed(() =>
  JSON.stringify({
    mode: mode.value,
    widthText: widthText.value,
    heightText: heightText.value,
    percentText: percentText.value,
    lock: lock.value,
    batchMode: batchMode.value,
    enlarge: enlarge.value,
    formatChoice: formatChoice.value,
    quality: quality.value,
    background: background.value,
    edited: edited.value,
  }),
)

function showFieldError(field: 'width' | 'height' | 'percent', parsed: { ok: boolean; empty?: boolean }) {
  if (parsed.ok) return false
  if (submitAttempted.value || touched[field]) return true
  if (focused.value === field && parsed.empty) return false
  return !parsed.empty
}

const widthError = computed(() =>
  mode.value === 'pixels' && showFieldError('width', widthParse.value) && !widthParse.value.ok ? widthParse.value.message : '',
)
const heightError = computed(() =>
  mode.value === 'pixels' && showFieldError('height', heightParse.value) && !heightParse.value.ok ? heightParse.value.message : '',
)
const percentError = computed(() =>
  mode.value === 'percent' && showFieldError('percent', percentParse.value) && !percentParse.value.ok
    ? percentParse.value.message
    : '',
)

function numericOptions() {
  const width = widthParse.value.ok ? widthParse.value.value : NaN
  const height = heightParse.value.ok ? heightParse.value.value : NaN
  const nextPercent = percentParse.value.ok ? percentParse.value.value : NaN
  return { width, height, percent: nextPercent }
}

function planFor(item: (typeof items.value)[number]) {
  if (!item.width || !item.height) {
    return { ok: false, unchanged: false, enlarged: false, blocked: true, message: item.error || IMAGE_COPY.damaged }
  }
  const values = numericOptions()
  if (mode.value === 'percent') {
    if (!percentParse.value.ok) {
      return { ok: false, unchanged: false, enlarged: false, blocked: true, message: percentParse.value.message }
    }
  } else if (!widthParse.value.ok || !heightParse.value.ok) {
    const message = !widthParse.value.ok ? widthParse.value.message : !heightParse.value.ok ? heightParse.value.message : AREA_LIMIT
    return { ok: false, unchanged: false, enlarged: false, blocked: true, message }
  }
  try {
    return planResize(
      { w: item.width, h: item.height },
      {
        mode: mode.value,
        width: values.width,
        height: values.height,
        percent: values.percent,
        lock: lock.value,
        batchMode: batchMode.value,
        enlarge: enlarge.value,
        single: single.value,
        edited: edited.value,
      },
    )
  } catch (error) {
    return {
      ok: false,
      unchanged: false,
      enlarged: false,
      blocked: true,
      message: error instanceof Error ? error.message : AREA_LIMIT,
    }
  }
}

const itemPlans = computed(() => validItems.value.map((item) => ({ item, plan: planFor(item) })))
const configValid = computed(() => {
  if (mode.value === 'percent') return percentParse.value.ok
  return widthParse.value.ok && heightParse.value.ok
})
const areaError = computed(() => {
  if (!configValid.value) return ''
  const failed = itemPlans.value.find((entry) => entry.plan.message === AREA_LIMIT)
  return failed ? AREA_LIMIT : ''
})
const enlargeBlock = computed(() => {
  if (!configValid.value || enlarge.value) return ''
  if (single.value) {
    const plan = itemPlans.value[0]?.plan
    return plan && !plan.ok && plan.enlarged ? plan.message || '' : ''
  }
  return ''
})
const anyEnlarged = computed(() => itemPlans.value.some((entry) => entry.plan.ok && entry.plan.enlarged))
const eligibleCount = computed(() => itemPlans.value.filter((entry) => entry.plan.ok).length)
const hasResults = computed(() => results.value.some((row) => row.blob) && !stale.value)
const downloadable = computed(() => results.value.filter((row) => row.blob && row.format && !row.error && !stale.value))
const distortion = computed(() => {
  if (mode.value !== 'pixels' || !single.value || lock.value || !sourceW.value || !widthParse.value.ok || !heightParse.value.ok) {
    return false
  }
  return Math.abs(widthParse.value.value / heightParse.value.value - sourceW.value / sourceH.value) > 0.01
})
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
const primaryLabel = computed(() => {
  if (downloadBusy.value) return 'Preparing download…'
  if (!hasResults.value) return 'Download'
  if (downloadable.value.length > 1) return 'Download all (' + downloadable.value.length + ')'
  return 'Download'
})
const downloadDisabled = computed(() => {
  if (state.value === 'processing' || downloadBusy.value) return true
  if (hasResults.value) return downloadable.value.length === 0
  if (!configValid.value || Boolean(areaError.value)) return true
  if (single.value && eligibleCount.value === 0) return true
  if (!single.value && eligibleCount.value === 0) return true
  return false
})
const downloadHint = computed(() => {
  if (hasResults.value && !downloadable.value.length) return 'No resized files are ready to download.'
  if (!hasResults.value && !single.value && configValid.value && eligibleCount.value === 0) {
    return 'None of these images can be resized with the current settings.'
  }
  return ''
})

function rowById(id: string) {
  return results.value.find((row) => row.id === id)
}

function queueItem(id: string) {
  return items.value.find((item) => item.id === id)
}

function formatLabel(format?: StillFormat) {
  if (format === 'jpeg') return 'JPG'
  return format ? format.toUpperCase() : ''
}

function plannedLabel(item: (typeof items.value)[number]) {
  const plan = planFor(item)
  if (plan.ok && plan.size) return plan.size.w + ' × ' + plan.size.h + ' px'
  if (item.width && item.height) return lastValid.w + ' × ' + lastValid.h + ' px'
  return ''
}

function rememberValid(planSize?: { w: number; h: number }) {
  if (!planSize) return
  lastValid.w = planSize.w
  lastValid.h = planSize.h
}

function syncLockedField(changed: EditedSide) {
  if (!single.value || !lock.value || mode.value !== 'pixels' || !sourceW.value) return
  const parsed = changed === 'width' ? widthParse.value : heightParse.value
  if (!parsed.ok) return
  const next = lockedFromSource({ w: sourceW.value, h: sourceH.value }, parsed.value, changed)
  if (!next) return
  if (changed === 'width') heightText.value = String(next.h)
  else widthText.value = String(next.w)
}

function onDimInput(changed: EditedSide) {
  edited.value = changed
  syncLockedField(changed)
}

function onPercentSlider() {
  percentText.value = String(percent.value)
}

function applyPercent(value: number) {
  percent.value = value
  percentText.value = String(value)
}

function onPercentText() {
  if (percentParse.value.ok) percent.value = percentParse.value.value
}

async function paintPreview(source: CanvasImageSource, width: number, height: number) {
  await nextTick()
  const canvas = preview.value
  if (!canvas) return
  const ratio = Math.min(1, 1400 / Math.max(width, height, 1))
  canvas.width = Math.max(1, Math.round(width * ratio))
  canvas.height = Math.max(1, Math.round(height * ratio))
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.imageSmoothingQuality = 'high'
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
}

async function showPreview(item = current.value) {
  if (!item || item.error || !item.width || !item.height) return
  const id = job.generation
  try {
    const decoded = await decodeImage(item.file, job.signal)
    job.trackBitmap(decoded.bitmap)
    if (!stillCurrent(id) && state.value !== 'idle') {
      job.releaseBitmap(decoded.bitmap)
      return
    }
    sourceW.value = decoded.width
    sourceH.value = decoded.height
    inputFormat.value = decoded.format
    selectedId.value = item.id
    itemFormats.value = { ...itemFormats.value, [item.id]: decoded.format }
    itemAlpha.value = { ...itemAlpha.value, [item.id]: decoded.alpha }
    const plan = planFor({ ...item, width: decoded.width, height: decoded.height })
    const target = plan.ok && plan.size ? plan.size : { w: lastValid.w || decoded.width, h: lastValid.h || decoded.height }
    if (plan.ok && plan.size) rememberValid(plan.size)
    await paintPreview(decoded.bitmap, target.w, target.h)
    job.releaseBitmap(decoded.bitmap)
  } catch {
    /* keep the editor mounted if a preview decode fails */
  }
}

async function rememberFormats() {
  const nextFormats: Record<string, StillFormat> = {}
  const nextAlpha: Record<string, boolean | undefined> = {}
  for (const item of items.value) {
    if (item.error) continue
    try {
      const decoded = await decodeImage(item.file, job.signal)
      nextFormats[item.id] = decoded.format
      nextAlpha[item.id] = decoded.alpha
      decoded.bitmap.close()
    } catch {
      nextAlpha[item.id] = undefined
    }
  }
  itemFormats.value = nextFormats
  itemAlpha.value = nextAlpha
}

async function load(files: File[]) {
  if (!files.length) return
  const id = job.start()
  // Keep the current images and results until the new files are known to be usable.
  if (state.value === 'processing') selected()
  const startedWidth = widthText.value
  const startedHeight = heightText.value
  try {
    await replace(files, job.signal)
    if (!stillCurrent(id)) return
    selected()
    results.value = []
    stale.value = false
    downloadError.value = ''
    const first = items.value.find((item) => !item.error)
    if (!first) return
    selectedId.value = first.id
    if (widthText.value === startedWidth) widthText.value = String(first.width || 1)
    if (heightText.value === startedHeight) heightText.value = String(first.height || 1)
    lastValid.w = first.width || 1
    lastValid.h = first.height || 1
    edited.value = 'width'
    const notice = mixedBatchMessage(items.value)
    if (notice) warn(notice)
    await rememberFormats()
    if (!stillCurrent(id)) return
    await showPreview(items.value.find((item) => item.id === selectedId.value) || first)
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

function invalidateResults() {
  if (!items.value.length || (!results.value.length && !stale.value && state.value !== 'processing')) return
  results.value = []
  stale.value = true
  downloadError.value = ''
  cancelArchive()
  message.value = 'Settings changed. Resize again to update the result.'
  if (current.value) void showPreview(current.value)
}

function restoreDefaults() {
  mode.value = 'pixels'
  widthText.value = '1'
  heightText.value = '1'
  percentText.value = '100'
  percent.value = 100
  lock.value = true
  batchMode.value = 'fit'
  enlarge.value = false
  edited.value = 'width'
  formatChoice.value = 'keep'
  quality.value = DEFAULT_QUALITY
  background.value = '#ffffff'
  selectedId.value = ''
  submitAttempted.value = false
  touched.width = false
  touched.height = false
  touched.percent = false
  lastValid.w = 1
  lastValid.h = 1
}

function resetWorkspace(restoreSettings = true) {
  resetting.value = true
  cancelArchive()
  job.cancel()
  clearQueue()
  results.value = []
  selectedId.value = ''
  stale.value = false
  itemFormats.value = {}
  itemAlpha.value = {}
  downloadError.value = ''
  if (restoreSettings) restoreDefaults()
  clear()
  void nextTick(() => {
    resetting.value = false
    void chrome.value?.focusPicker()
  })
}

function reset() {
  resetWorkspace(true)
}

function outputName(row: ResultRow) {
  return safeDownloadName(row.name, '', row.format || 'png')
}

async function resizeAll() {
  submitAttempted.value = true
  if (downloadDisabled.value && !hasResults.value) return
  await run(async ({ id, signal }) => {
    const rows: ResultRow[] = []
    for (const item of items.value) {
      if (!stillCurrent(id)) return
      if (item.error) {
        rows.push({ id: item.id, name: item.file.name, error: item.error || IMAGE_COPY.damaged, before: '' })
        continue
      }
      try {
        const decoded = await decodeImage(item.file, signal)
        job.trackBitmap(decoded.bitmap)
        try {
          const plan = planResize(
            { w: decoded.width, h: decoded.height },
            {
              mode: mode.value,
              width: widthParse.value.ok ? widthParse.value.value : 0,
              height: heightParse.value.ok ? heightParse.value.value : 0,
              percent: percentParse.value.ok ? percentParse.value.value : 0,
              lock: lock.value,
              batchMode: batchMode.value,
              enlarge: enlarge.value,
              single: single.value,
              edited: edited.value,
            },
          )
          if (!plan.ok || !plan.size) {
            rows.push({
              id: item.id,
              name: item.file.name,
              error: plan.message || 'This image cannot be resized with the current settings.',
              before: decoded.width + ' × ' + decoded.height,
              blocked: plan.blocked,
            })
            continue
          }
          const format = formatChoice.value === 'keep' ? defaultFormat(decoded.format, webpOk.value) : formatChoice.value
          const reuse = canReuseOriginal({
            sourceFormat: decoded.format,
            outputFormat: format,
            sameSize: plan.unchanged,
            quality: quality.value,
            formatChoice: formatChoice.value,
            orientation: decoded.orientation || 1,
            backgroundChanged: false,
          })
          let blob: Blob
          if (reuse) blob = item.file
          else {
            const canvas = canvas2d(plan.size.w, plan.size.h)
            const ctx = canvas.getContext('2d')
            if (!ctx) throw new ImageError('Could not resize this image.')
            if (format === 'jpeg') {
              ctx.fillStyle = background.value
              ctx.fillRect(0, 0, plan.size.w, plan.size.h)
            }
            ctx.imageSmoothingQuality = 'high'
            ctx.drawImage(decoded.bitmap, 0, 0, plan.size.w, plan.size.h)
            blob = await encodeRaster(canvas, format, format === 'png' ? 1 : quality.value / 100)
            canvas.width = 0
          }
          const keptForEnlarge = plan.unchanged && !enlarge.value && mode.value === 'pixels' && !single.value && batchMode.value === 'fit'
          rows.push({
            id: item.id,
            name: item.file.name,
            before: decoded.width + ' × ' + decoded.height,
            after: plan.size.w + ' × ' + plan.size.h,
            blob,
            format,
            width: plan.size.w,
            height: plan.size.h,
            unchanged: plan.unchanged,
            reused: reuse,
            note: plan.unchanged
              ? keptForEnlarge && (item.width! < (widthParse.value.ok ? widthParse.value.value : 0) || item.height! < (heightParse.value.ok ? heightParse.value.value : 0))
                ? 'Original size retained because enlargement is disabled.'
                : 'Original dimensions retained.'
              : reuse
                ? 'Original metadata may remain.'
                : '',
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
    stale.value = false
    const ok = rows.filter((row) => row.blob && row.format)
    if (!ok.length) throw new ImageError(rows[0]?.error || 'Could not resize these images.')
    const resized = rows.filter((row) => row.blob && !row.unchanged).length
    const unchanged = rows.filter((row) => row.blob && row.unchanged).length
    const failed = rows.filter((row) => row.error).length
    message.value =
      (resized ? resized + ' resized' : '') +
      (unchanged ? (resized ? ' · ' : '') + unchanged + ' unchanged' : '') +
      (failed ? ((resized || unchanged) ? ' · ' : '') + failed + ' failed' : '')
    if (current.value) await showPreview(current.value)
  })
}

async function exportResults() {
  const rows = downloadable.value
  if (!rows.length) return
  try {
    const result = await downloadOutputs(
      rows.map((row) => ({ blob: row.blob!, name: outputName(row) })),
      ARCHIVE_NAMES.resized,
    )
    if (!result) return
    message.value = result.count + (result.count === 1 ? ' file' : ' files') + ' downloaded'
  } catch {
    message.value = downloadError.value
  }
}

function saveRow(row: ResultRow) {
  if (row.blob && row.format) {
    void downloadOutputs([{ blob: row.blob, name: outputName(row) }], ARCHIVE_NAMES.resized)
  }
}

function cancelRun() {
  cancelArchive()
  job.cancel()
  selected()
  message.value = IMAGE_COPY.cancelled
}

async function submit() {
  if (downloadBusy.value) return
  submitAttempted.value = true
  if (!hasResults.value) {
    if (downloadDisabled.value) return
    await resizeAll()
    if (downloadable.value.length) await exportResults()
    return
  }
  await exportResults()
}

async function removeItem(id: string) {
  const remaining = items.value.filter((item) => item.id !== id)
  remove(id)
  results.value = results.value.filter((row) => row.id !== id)
  cancelArchive()
  if (!remaining.length) {
    resetWorkspace(true)
    return
  }
  if (selectedId.value === id) {
    const next = remaining.find((item) => !item.error) || remaining[0]
    if (next) await showPreview(next)
  }
  if (results.value.length) {
    const ok = results.value.filter((row) => row.blob && row.format)
    const resized = results.value.filter((row) => row.blob && !row.unchanged).length
    const unchanged = results.value.filter((row) => row.blob && row.unchanged).length
    const failed = results.value.filter((row) => row.error).length
    if (ok.length) {
      message.value =
        (resized ? resized + ' resized' : '') +
        (unchanged ? (resized ? ' · ' : '') + unchanged + ' unchanged' : '') +
        (failed ? ((resized || unchanged) ? ' · ' : '') + failed + ' failed' : '')
    }
  }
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
  if (state.value === 'processing') {
    job.cancel()
    selected()
  }
  invalidateResults()
})

watch([widthText, heightText, percentText, mode, lock, batchMode, enlarge, edited], () => {
  if (resetting.value) return
  if (current.value && state.value !== 'processing') void showPreview(current.value)
})

onMounted(async () => {
  webpOk.value = (await detectEncoderSupport()).webp
})
onBeforeUnmount(() => {
  cancelArchive()
  resetWorkspace(true)
})
</script>
<template>
  <EditorChrome
    ref="chrome"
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
      <ImageList
        :items="listItems"
        :active-id="selectedId"
        :disabled="state === 'processing' || downloadBusy"
        removable
        @select="(id) => { const item = items.find((entry) => entry.id === id); if (item) void showPreview(item) }"
        @remove="removeItem"
      >
        <template #result="{ item }">
          <p v-if="!item.error && queueItem(item.id)?.width" class="result-line">
            {{ queueItem(item.id)?.width }} × {{ queueItem(item.id)?.height }} → {{ plannedLabel(queueItem(item.id)!) }}
          </p>
          <p v-if="!item.error && queueItem(item.id) && planFor(queueItem(item.id)!).message && !planFor(queueItem(item.id)!).ok" class="soft">
            {{ planFor(queueItem(item.id)!).message }}
          </p>
          <div v-if="!item.error && rowById(item.id)" class="result">
            <template v-if="rowById(item.id)?.error">{{ rowById(item.id)?.error }}</template>
            <template v-else>
              <p class="result-line">
                {{ rowById(item.id)?.before }} → {{ rowById(item.id)?.after }} px
                · {{ formatLabel(rowById(item.id)?.format) }}
                · {{ formatByteSize(rowById(item.id)?.blob?.size || 0) }}
                · {{ rowById(item.id)?.unchanged ? 'Unchanged' : 'Resized' }}
              </p>
              <p v-if="rowById(item.id)?.note" class="soft">{{ rowById(item.id)?.note }}</p>
              <p v-if="rowById(item.id)?.reused" class="soft">Original metadata may remain.</p>
              <div class="result-actions">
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
        </template>
        <template #after>
          <p v-if="downloadHint" class="soft">{{ downloadHint }}</p>
          <p v-if="downloadError" class="error" role="alert">{{ downloadError }}</p>
          <button v-if="downloadError" type="button" class="text-btn" @click="submit">Retry download</button>
        </template>
      </ImageList>
    </template>
    <RadioInput v-model="mode" name="mode" value="pixels">Pixels</RadioInput>
    <RadioInput v-model="mode" name="mode" value="percent">Percentage</RadioInput>
    <div v-if="mode === 'pixels'" class="field-row">
      <label>
        Width (px)
        <input
          v-model="widthText"
          type="text"
          inputmode="numeric"
          name="width"
          autocomplete="off"
          :aria-invalid="Boolean(widthError)"
          :aria-describedby="widthError ? 'width-error' : undefined"
          @focus="focused = 'width'"
          @blur="focused = ''; touched.width = true"
          @input="onDimInput('width')"
        >
      </label>
      <label>
        Height (px)
        <input
          v-model="heightText"
          type="text"
          inputmode="numeric"
          name="height"
          autocomplete="off"
          :aria-invalid="Boolean(heightError)"
          :aria-describedby="heightError ? 'height-error' : undefined"
          @focus="focused = 'height'"
          @blur="focused = ''; touched.height = true"
          @input="onDimInput('height')"
        >
      </label>
    </div>
    <p v-if="widthError" id="width-error" class="error" role="alert">{{ widthError }}</p>
    <p v-if="heightError" id="height-error" class="error" role="alert">{{ heightError }}</p>
    <template v-if="mode === 'percent'">
      <label>
        Percentage
        <output>{{ percent }}%</output>
        <input
          v-model.number="percent"
          type="range"
          name="percent"
          min="1"
          max="400"
          aria-label="Percentage"
          @input="onPercentSlider"
        >
      </label>
      <label>
        Percentage value
        <input
          v-model="percentText"
          type="text"
          inputmode="numeric"
          name="percentValue"
          autocomplete="off"
          :aria-invalid="Boolean(percentError)"
          :aria-describedby="percentError ? 'percent-error' : undefined"
          @focus="focused = 'percent'"
          @blur="focused = ''; touched.percent = true"
          @input="onPercentText"
        >
      </label>
      <div class="preset-row" role="group" aria-label="Percentage presets">
        <button
          v-for="preset in PERCENT_PRESETS"
          :key="preset"
          type="button"
          class="text-btn"
          :aria-pressed="percentParse.ok && percentParse.value === preset"
          @click="applyPercent(preset)"
        >
          {{ preset }}%
        </button>
      </div>
    </template>
    <p v-if="percentError" id="percent-error" class="error" role="alert">{{ percentError }}</p>
    <p v-if="areaError" class="error" role="alert">{{ areaError }}</p>
    <CheckInput v-if="mode === 'pixels' && single" v-model="lock" name="lock">Keep aspect ratio</CheckInput>
    <fieldset v-if="mode === 'pixels' && !single" class="png-options">
      <legend>Batch resize</legend>
      <RadioInput v-model="batchMode" name="batch-mode" value="fit">Fit within dimensions</RadioInput>
      <p class="soft">Preserves proportions and fits each image within the selected size.</p>
      <RadioInput v-model="batchMode" name="batch-mode" value="stretch">Stretch to exact size</RadioInput>
      <p class="soft">Resizes every image to the exact dimensions. This may distort proportions.</p>
    </fieldset>
    <p v-if="distortion" class="soft">This size changes the original proportions.</p>
    <CheckInput v-model="enlarge" name="enlarge">Allow enlargement</CheckInput>
    <p v-if="enlargeBlock" class="error" role="alert">{{ enlargeBlock }}</p>
    <p v-else-if="enlarge && anyEnlarged" class="soft">{{ ENLARGE_WARNING }}</p>
    <p
      v-else-if="!single && mode === 'pixels' && batchMode === 'stretch' && itemPlans.some((entry) => entry.plan.enlarged && !entry.plan.ok)"
      class="error"
      role="alert"
    >
      Some images are smaller than the requested size. Enable enlargement to stretch those files, or continue with the images that already fit.
    </p>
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
    <label v-if="needsJpegBackground">
      JPEG background
      <input v-model="background" type="color" name="background">
    </label>
  </EditorChrome>
</template>
