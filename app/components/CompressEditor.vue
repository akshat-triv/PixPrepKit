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
import { compressOne, type CompressOutcome } from '~/lib/compress-run'
import {
  decodeImage,
  detectEncoderSupport,
  downloadBlob,
  formatBytes,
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
const itemAlpha = ref<Record<string, boolean>>({})
const loaded = computed(() => items.value.length > 0 && state.value !== 'idle')
const current = computed(() => items.value.find((item) => item.id === selectedId.value) || items.value[0])
const summary = computed(() => {
  const item = current.value
  if (!item) return ''
  const count = items.value.length
  const size = item.width && item.height ? item.width + ' × ' + item.height + ' px' : ''
  return (count > 1 ? count + ' images' : formatBytes(item.file.size) + ' original') + (size ? ' · ' + size : '')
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
const primaryLabel = computed(() => {
  if (!hasResults.value) {
    if (stale.value) return items.value.length > 1 ? 'Compress images' : 'Compress again'
    return items.value.length > 1 ? 'Compress images' : 'Compress'
  }
  if (mode.value === 'target' && missedCount.value && !downloadable.value.length) return 'Download anyway'
  return 'Download'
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
  const nextAlpha: Record<string, boolean> = {}
  for (const item of items.value) {
    if (item.error) continue
    try {
      const header = await readHeader(item.file, item.file.type)
      nextFormats[item.id] = header.format
      nextAlpha[item.id] = header.alpha
    } catch {
      /* queue already stored the error */
    }
  }
  itemFormats.value = nextFormats
  itemAlpha.value = nextAlpha
}

async function load(files: File[]) {
  if (!files.length) return
  const id = job.start()
  selected()
  results.value = []
  stale.value = false
  previewKind.value = 'original'
  includeMisses.value = false
  try {
    await replace(files, job.signal)
    if (!stillCurrent(id)) return
    await rememberFormats()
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

function invalidateResults() {
  if (!items.value.length || (!results.value.length && !stale.value && state.value !== 'processing')) return
  results.value = []
  stale.value = true
  previewKind.value = 'original'
  includeMisses.value = false
  message.value = 'Settings changed. Compress again to update the result.'
  void stopPngWork()
  if (current.value) void showPreview(current.value)
}

async function stopPngWork() {
  if (!pngTouched.value) return
  const png = await import('~/lib/png-client')
  png.stopPngWorker()
}

function reset() {
  void stopPngWork()
  clearQueue()
  results.value = []
  selectedId.value = ''
  stale.value = false
  previewKind.value = 'original'
  includeMisses.value = false
  pngTouched.value = false
  allowSmaller.value = false
  itemFormats.value = {}
  itemAlpha.value = {}
  clear()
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

async function compressItem(item: (typeof items.value)[number], signal: AbortSignal): Promise<ResultRow> {
  if (item.error) return { id: item.id, name: item.file.name, file: item.file, error: item.error }
  try {
    const outcome = await compressOne(item.file, settingsForRun(), signal)
    return { id: item.id, name: item.file.name, file: item.file, ...outcome }
  } catch (error) {
    return { id: item.id, name: item.file.name, file: item.file, error: publicMessage(error) }
  }
}

async function compressAll() {
  await run(async ({ id, signal }) => {
    const rows: ResultRow[] = []
    if (anyPng.value) pngTouched.value = true
    for (const [index, item] of items.value.entries()) {
      if (!stillCurrent(id)) return
      message.value = 'Compressing ' + (index + 1) + ' of ' + items.value.length + '…'
      rows.push(await compressItem(item, signal))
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

function downloadRows(rows: ResultRow[]) {
  const used = new Set<string>()
  for (const row of rows) {
    if (!row.blob || !row.format) continue
    const suffix = row.usedOriginal ? '-original' : '-pixprep'
    const name = uniqueDownloadName(safeDownloadName(row.name, suffix, row.format), used)
    downloadBlob(row.blob, name)
  }
}

function saveRow(row: ResultRow, original = false) {
  if (original) {
    const source = itemFormats.value[row.id] || row.format || 'png'
    downloadBlob(row.file, safeDownloadName(row.name, '-original', source))
    return
  }
  if (row.blob && row.format) downloadBlob(row.blob, safeDownloadName(row.name, row.usedOriginal ? '-original' : '-pixprep', row.format))
}

function submit() {
  if (!hasResults.value) {
    void compressAll()
    return
  }
  if (mode.value === 'target' && missedCount.value && !includeMisses.value && !downloadable.value.length) {
    includeMisses.value = true
  }
  const rows = downloadable.value.length ? downloadable.value : results.value.filter((row) => row.blob && row.met === false)
  downloadRows(rows)
}

function cancelRun() {
  void stopPngWork()
  job.cancel()
  selected()
  message.value = 'Cancelled.'
}

function statusText(row: ResultRow) {
  if (row.error) return row.error
  if (stale.value) return 'Settings changed. Compress again to update the result.'
  if (row.usedOriginal && mode.value === 'target' && row.met === false) {
    return 'Original kept · Above ' + formatBytes(target.value || 0)
  }
  if (row.usedOriginal) return 'Original kept. No smaller file with these settings.'
  if (mode.value === 'target' && row.met && target.value) {
    return formatBytes(row.blob?.size || 0) + ' of ' + formatBytes(target.value) + ' · Target met'
  }
  if (mode.value === 'target' && row.met === false && target.value) {
    return 'Target missed. Best result ' + formatBytes(row.blob?.size || 0) + ' · Limit ' + formatBytes(target.value)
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
  if (!prev || next === prev) return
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
  void stopPngWork()
  reset()
})
</script>
<template>
  <EditorChrome
    multiple
    cancelable
    :loaded="loaded"
    :summary="summary"
    :status="message"
    :status-error="state === 'error'"
    :busy="state === 'processing'"
    :download-disabled="Boolean(targetError) || (hasResults && !downloadable.length && !(mode === 'target' && missedCount))"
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
      <div v-if="hasResults" class="preview-toggle" role="group" aria-label="Preview source">
        <button type="button" class="text-btn" :aria-pressed="previewKind === 'original'" @click="previewKind = 'original'">
          Original
        </button>
        <button type="button" class="text-btn" :aria-pressed="previewKind === 'result'" @click="previewKind = 'result'">
          Result
        </button>
      </div>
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
          <p class="result-line">
            {{ formatBytes(row.file.size) }} → {{ formatBytes(row.blob?.size || 0) }}
            · {{ formatLabel(row.format) }}
            · {{ row.width }} × {{ row.height }} px
            · {{ sizeChangeLabel(row.file.size, row.blob?.size || 0) }}
          </p>
          <p class="result-line">{{ statusText(row) }}</p>
          <p v-if="row.limitation" class="soft">{{ row.limitation }}</p>
          <p v-if="row.usedOriginal" class="soft">Original metadata may remain.</p>
          <p v-if="nextHint(row)" class="soft">{{ nextHint(row) }}</p>
          <div class="result-actions">
            <button
              type="button"
              class="text-btn"
              :aria-label="(row.met === false ? 'Download anyway ' : 'Download ') + row.name"
              @click="saveRow(row)"
            >
              {{ row.met === false ? 'Download anyway' : 'Download' }}
            </button>
            <button
              v-if="!row.usedOriginal && ((row.blob?.size || 0) >= row.file.size || row.met === false || row.format !== itemFormats[row.id])"
              type="button"
              class="text-btn"
              :aria-label="'Download original ' + row.name"
              @click="saveRow(row, true)"
            >
              Download original
            </button>
          </div>
        </template>
      </div>
      <p v-if="hasResults && mode === 'target'" class="soft">
        {{ metCount }} met · {{ missedCount }} missed · {{ failedCount }} failed
      </p>
      <CheckInput v-if="hasResults && mode === 'target' && missedCount" v-model="includeMisses" name="include-misses">
        Include files that missed the target
      </CheckInput>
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
      <p class="soft">100 KB means at most 100,000 bytes. Dimensions stay the same unless you allow a smaller size.</p>
      <CheckInput v-model="allowSmaller" name="smaller" :disabled="allLosslessPng">
        Allow smaller dimensions if the target is not met
      </CheckInput>
      <p v-if="allLosslessPng" class="soft">Lossless PNG keeps the original dimensions. Switch to Smart if you need a smaller size.</p>
      <p v-else-if="allowSmaller" class="soft">Smaller dimensions can affect readability. The longest side will not go below 128 px unless the original is already smaller.</p>
    </template>
    <label v-if="plannedFormats.includes('jpeg') && Object.values(itemAlpha).some(Boolean)">
      JPEG background
      <input v-model="background" type="color" name="background">
    </label>
    <p class="soft">Keep original format is the default. Lossy output is not identical to the source.</p>
  </EditorChrome>
</template>
