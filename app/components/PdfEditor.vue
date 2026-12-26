<script setup lang="ts">
import {
  createPreviewUrl,
  decodeImage,
  downloadBlob,
  formatBytes,
  ImageError,
  publicMessage,
  revokePreviewUrl,
  safeDownloadName,
  sniffFormat,
} from '~/lib/image-io'
import {
  PDF_COPY,
  PDF_DEFAULTS,
  PDF_MAX_PAGES,
  countLabel,
  invalidPagesMessage,
  marginFieldError,
  parseMarginInput,
  pdfCapacityMessage,
  pdfFriendlyUploadError,
  pdfPageCaption,
  pdfPageLayout,
  validatePdfMargin,
  type PdfOrientation,
  type PdfPaper,
} from '~/lib/pdf-layout'

const props = defineProps<{ incoming: File[] }>()
const emit = defineEmits<{ consumed: [] }>()
const warn = inject<(message: string) => void>('toolWarn', () => {})
const { job, state, message, clear, selected, run, stillCurrent } = useJob()
const { items, replace, add, remove, clear: clearQueue } = useImageQueue(PDF_MAX_PAGES)
const stage = ref<HTMLElement>()
const paper = ref<PdfPaper>(PDF_DEFAULTS.paper)
const orientation = ref<PdfOrientation>(PDF_DEFAULTS.orientation)
const standardOrientation = ref<PdfOrientation>(PDF_DEFAULTS.orientation)
const marginText = ref(PDF_DEFAULTS.marginText)
const lastValidMargin = ref<number>(PDF_DEFAULTS.marginMm)
const marginTouched = ref(false)
const selectedId = ref('')
const resetting = ref(false)
const hasResult = ref(false)
const itemErrors = ref<Record<string, string>>({})
const pageUrls = ref<Record<string, string>>({})
const liveMessage = ref('')
const stageSize = reactive({ w: 0, h: 0 })
const dragId = ref('')
const dragFrom = ref(-1)
const insertIndex = ref(-1)
const dragMoved = ref(false)
let observer: ResizeObserver | undefined
let dragPointer = -1

const loaded = computed(() => items.value.length > 0 && state.value !== 'idle')
const current = computed(() => items.value.find((item) => item.id === selectedId.value) || items.value[0])
const currentIndex = computed(() => Math.max(0, items.value.findIndex((item) => item.id === current.value?.id)))
const validItems = computed(() => items.value.filter((item) => !item.error))
const invalidCount = computed(() => items.value.filter((item) => item.error).length)
const atMax = computed(() => items.value.length >= PDF_MAX_PAGES)
const parsedMargin = computed(() => parseMarginInput(marginText.value))
const validSizes = computed(() =>
  validItems.value
    .filter((item) => item.width && item.height)
    .map((item) => ({ w: item.width!, h: item.height! })),
)
const marginError = computed(() =>
  marginFieldError(marginText.value, paper.value, orientation.value, validSizes.value, {
    showEmpty: marginTouched.value,
  }),
)
const marginReady = computed(() => parsedMargin.value.ok && !validatePdfMargin(parsedMargin.value.value, paper.value, orientation.value, validSizes.value))
const exportMargin = computed(() => (parsedMargin.value.ok ? parsedMargin.value.value : lastValidMargin.value))
const previewMargin = computed(() => (marginReady.value ? exportMargin.value : lastValidMargin.value))
const downloadDisabled = computed(
  () => !items.value.length || invalidCount.value > 0 || !marginReady.value || state.value === 'processing',
)
const summary = computed(() => (items.value.length ? countLabel(items.value.length, 'page') : ''))
const blockMessage = computed(() => (invalidCount.value ? invalidPagesMessage(invalidCount.value) : ''))
const currentLayout = computed(() => {
  const item = current.value
  if (!item || item.error || !item.width || !item.height) return undefined
  try {
    return pdfPageLayout({ w: item.width, h: item.height }, paper.value, orientation.value, previewMargin.value)
  } catch {
    return undefined
  }
})
const pageStyle = computed(() => {
  const layout = currentLayout.value
  if (!layout || !stageSize.w || !stageSize.h) return { width: '0px', height: '0px' }
  const scale = Math.min(stageSize.w / layout.pageWidth, stageSize.h / layout.pageHeight)
  return {
    width: Math.max(1, layout.pageWidth * scale) + 'px',
    height: Math.max(1, layout.pageHeight * scale) + 'px',
  }
})
const imageStyle = computed(() => {
  const layout = currentLayout.value
  if (!layout) return {}
  return {
    left: (layout.imageX / layout.pageWidth) * 100 + '%',
    top: (layout.imageY / layout.pageHeight) * 100 + '%',
    width: (layout.imageWidth / layout.pageWidth) * 100 + '%',
    height: (layout.imageHeight / layout.pageHeight) * 100 + '%',
  }
})
const caption = computed(() => {
  const item = current.value
  const size = item?.width && item.height ? { w: item.width, h: item.height } : undefined
  return pdfPageCaption(currentIndex.value + 1, items.value.length, size, paper.value, orientation.value)
})
const settingsKey = computed(() =>
  JSON.stringify({
    paper: paper.value,
    orientation: orientation.value,
    margin: marginReady.value ? exportMargin.value : marginText.value,
    pages: items.value.map((item) => item.id).join(','),
  }),
)

function itemError(item: (typeof items.value)[number]) {
  return itemErrors.value[item.id] || item.error || ''
}

function actionName(verb: string, index: number, name: string) {
  return verb + ' page ' + (index + 1) + ', ' + name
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
    next[item.id] = pdfFriendlyUploadError(item.file.size, item.error, await sniffFile(item.file))
  }
  itemErrors.value = next
}

function revokePageUrls(ids?: string[]) {
  const keep = new Set(ids || [])
  const next: Record<string, string> = {}
  for (const [id, url] of Object.entries(pageUrls.value)) {
    if (ids && keep.has(id)) next[id] = url
    else revokePreviewUrl(url)
  }
  pageUrls.value = next
}

function syncPageUrls() {
  const live = new Set(items.value.map((item) => item.id))
  const next: Record<string, string> = {}
  for (const [id, url] of Object.entries(pageUrls.value)) {
    if (live.has(id)) next[id] = url
    else revokePreviewUrl(url)
  }
  for (const item of items.value) {
    if (item.error || next[item.id]) continue
    next[item.id] = createPreviewUrl(item.file)
  }
  pageUrls.value = next
}

function measureStage() {
  const el = stage.value
  if (!el) return
  const w = el.clientWidth
  const h = el.clientHeight
  if (w === stageSize.w && h === stageSize.h) return
  stageSize.w = w
  stageSize.h = h
}

function bindStage() {
  observer?.disconnect()
  if (!stage.value) return
  observer = new ResizeObserver(() => measureStage())
  observer.observe(stage.value)
  measureStage()
}

function selectPage(id: string) {
  selectedId.value = id
}

function rememberValidMargin() {
  if (!parsedMargin.value.ok) return
  if (validatePdfMargin(parsedMargin.value.value, paper.value, orientation.value, validSizes.value)) return
  lastValidMargin.value = parsedMargin.value.value
}

function commitMargin() {
  marginTouched.value = true
  rememberValidMargin()
}

function restoreDefaults() {
  paper.value = PDF_DEFAULTS.paper
  orientation.value = PDF_DEFAULTS.orientation
  standardOrientation.value = PDF_DEFAULTS.orientation
  marginText.value = PDF_DEFAULTS.marginText
  lastValidMargin.value = PDF_DEFAULTS.marginMm
  marginTouched.value = false
}

function invalidateResult() {
  if (!hasResult.value && state.value !== 'processing' && state.value !== 'results' && state.value !== 'error') return
  hasResult.value = false
  if (state.value === 'processing') {
    job.cancel()
  }
  if (items.value.length) selected()
  else message.value = ''
}

function resetWorkspace(restoreSettings = true) {
  resetting.value = true
  job.cancel()
  cancelDrag()
  revokePageUrls()
  clearQueue()
  selectedId.value = ''
  itemErrors.value = {}
  hasResult.value = false
  liveMessage.value = ''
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

async function load(files: File[], append = false) {
  if (!files.length) return
  if (append) {
    const capacity = pdfCapacityMessage(items.value.length, files.length)
    if (capacity) {
      warn(capacity)
      return
    }
  }
  const keepId = selectedId.value
  const id = job.start()
  selected()
  invalidateResult()
  try {
    if (append) await add(files, job.signal)
    else await replace(files, job.signal)
    if (!stillCurrent(id)) return
    await classifyErrors()
    syncPageUrls()
    if (!stillCurrent(id)) return
    const kept = items.value.find((item) => item.id === keepId)
    const first = kept || items.value.find((item) => !item.error) || items.value[0]
    selectedId.value = first?.id || ''
    selected()
    await nextTick()
    bindStage()
  } catch (error) {
    if (!stillCurrent(id)) return
    if (!append) resetWorkspace(false)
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
    restoreDefaults()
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
  invalidateResult()
  liveMessage.value = 'Moved page ' + (index + 1) + ' to position ' + (swap + 1) + '.'
}

function reorder(from: number, to: number) {
  if (from === to || from < 0 || to < 0 || from >= items.value.length || to >= items.value.length) return
  const next = [...items.value]
  const [moved] = next.splice(from, 1)
  if (!moved) return
  next.splice(to, 0, moved)
  items.value = next
  invalidateResult()
  liveMessage.value = 'Moved page ' + (from + 1) + ' to position ' + (to + 1) + '.'
}

async function removeItem(id: string) {
  const index = items.value.findIndex((item) => item.id === id)
  const remaining = items.value.filter((item) => item.id !== id)
  const wasSelected = selectedId.value === id
  remove(id)
  itemErrors.value = Object.fromEntries(Object.entries(itemErrors.value).filter(([key]) => key !== id))
  revokePageUrls(remaining.map((item) => item.id))
  invalidateResult()
  liveMessage.value = 'Removed page ' + (index + 1) + '.'
  if (!remaining.length) {
    resetWorkspace(true)
    return
  }
  if (wasSelected) {
    const next =
      remaining.slice(index).find((item) => !item.error) ||
      [...remaining.slice(0, index)].reverse().find((item) => !item.error) ||
      remaining[Math.min(index, remaining.length - 1)] ||
      remaining[0]
    selectedId.value = next?.id || ''
  }
  await nextTick()
  const focusTarget =
    document.querySelector<HTMLButtonElement>('[data-remove="' + (remaining[index]?.id || remaining[index - 1]?.id || '') + '"]') ||
    document.querySelector<HTMLButtonElement>('[data-pick="tool"]')
  focusTarget?.focus()
}

function rowFromPoint(y: number) {
  const rows = [...document.querySelectorAll<HTMLElement>('.pdf-page-row')]
  for (const [index, row] of rows.entries()) {
    const box = row.getBoundingClientRect()
    if (y >= box.top && y <= box.bottom) return index
    if (y < box.top) return index
  }
  return Math.max(0, rows.length - 1)
}

function cancelDrag() {
  dragId.value = ''
  dragFrom.value = -1
  insertIndex.value = -1
  dragMoved.value = false
  dragPointer = -1
  document.body.classList.remove('pdf-reordering')
}

function onHandleDown(event: PointerEvent, id: string, index: number) {
  if (event.button !== 0 && event.pointerType === 'mouse') return
  const target = event.currentTarget as HTMLElement
  target.setPointerCapture(event.pointerId)
  dragPointer = event.pointerId
  dragId.value = id
  dragFrom.value = index
  insertIndex.value = index
  dragMoved.value = false
  document.body.classList.add('pdf-reordering')
}

function autoScrollDrag(y: number) {
  const queue = document.getElementById('queue')
  if (queue && queue.scrollHeight > queue.clientHeight + 1) {
    const box = queue.getBoundingClientRect()
    if (y < box.top + 40) queue.scrollTop -= 18
    else if (y > box.bottom - 40) queue.scrollTop += 18
  }
  if (y < 56) window.scrollBy(0, -16)
  else if (y > window.innerHeight - 56) window.scrollBy(0, 16)
}

function onHandleMove(event: PointerEvent) {
  if (dragPointer !== event.pointerId || dragFrom.value < 0) return
  const next = rowFromPoint(event.clientY)
  if (next !== insertIndex.value) dragMoved.value = true
  insertIndex.value = next
  autoScrollDrag(event.clientY)
}

function onHandleUp(event: PointerEvent) {
  if (dragPointer !== event.pointerId) return
  const from = dragFrom.value
  const to = insertIndex.value
  const moved = dragMoved.value
  cancelDrag()
  if (moved) reorder(from, to)
}

function onHandleCancel() {
  cancelDrag()
}

function onHandleKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && dragFrom.value >= 0) {
    event.preventDefault()
    cancelDrag()
  }
}

async function download() {
  if (invalidCount.value) {
    message.value = invalidPagesMessage(invalidCount.value)
    state.value = 'error'
    return
  }
  commitMargin()
  if (!marginReady.value || !parsedMargin.value.ok) {
    message.value = marginError.value || PDF_COPY.marginInvalid
    state.value = 'error'
    return
  }
  const marginMm = parsedMargin.value.value
  await run(async ({ id, signal }) => {
    const decoded = []
    try {
      for (const item of items.value) {
        if (!stillCurrent(id)) return
        decoded.push(await decodeImage(item.file, signal))
      }
      const { buildPdf } = await import('~/lib/pdf-export')
      const blob = await buildPdf(decoded, {
        paper: paper.value,
        orientation: paper.value === 'fit' ? 'auto' : orientation.value,
        marginMm,
      })
      if (!stillCurrent(id)) return
      if (blob.size > 50_000_000) throw new ImageError('The PDF is too large. Use fewer or smaller images.')
      downloadBlob(blob, safeDownloadName('images', '-pixprep', 'pdf'))
      hasResult.value = true
      message.value = 'PDF · ' + countLabel(decoded.length, 'page') + ' · ' + formatBytes(blob.size)
    } finally {
      decoded.forEach((image) => image.bitmap.close())
    }
  })
}

watch(
  () => props.incoming,
  (files) => {
    if (files.length) {
      void load(files, items.value.length > 0)
      emit('consumed')
    }
  },
  { immediate: true },
)

watch(paper, (next, prev) => {
  if (resetting.value) return
  if (next === 'fit') {
    if (prev !== 'fit') standardOrientation.value = orientation.value
    orientation.value = 'auto'
  } else if (prev === 'fit') {
    orientation.value = standardOrientation.value
  }
  rememberValidMargin()
})

watch(orientation, (next) => {
  if (resetting.value) return
  if (paper.value !== 'fit') standardOrientation.value = next
  rememberValidMargin()
})

watch(marginText, () => {
  rememberValidMargin()
})

watch(settingsKey, (next, prev) => {
  if (resetting.value || !prev || next === prev) return
  invalidateResult()
})

watch(loaded, async (value) => {
  if (!value) return
  await nextTick()
  bindStage()
})

watch(selectedId, async (id) => {
  if (!id) return
  await nextTick()
  document.querySelector<HTMLElement>('.pdf-page-row.selected')?.scrollIntoView({
    block: 'nearest',
    inline: 'nearest',
  })
})

onMounted(() => {
  window.addEventListener('keydown', onHandleKey)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onHandleKey)
  observer?.disconnect()
  resetWorkspace(true)
})
</script>
<template>
  <EditorChrome
    multiple
    :loaded="loaded"
    :summary="summary"
    :status="message"
    :status-error="state === 'error'"
    :busy="state === 'processing'"
    :download-disabled="downloadDisabled"
    empty-hint="Or drop images here. Choose up to 20 still JPG, PNG or WebP files, each up to 25 MB."
    @sample="sample"
    @reset="reset"
    @submit="download"
  >
    <template #preview>
      <div id="preview" class="pdf-preview">
        <div ref="stage" class="pdf-preview-stage">
          <div
            v-if="currentLayout"
            class="pdf-page"
            :style="pageStyle"
            role="img"
            :aria-label="caption"
          >
            <img
              v-if="current && pageUrls[current.id]"
              :src="pageUrls[current.id]"
              alt=""
              :style="imageStyle"
            >
          </div>
          <p v-else-if="current?.error" class="error">{{ itemError(current) }}</p>
        </div>
        <p class="pdf-preview-caption">{{ caption }}</p>
      </div>
    </template>
    <template #queue-actions>
      <button
        v-if="!atMax"
        class="pdf-add-btn"
        type="button"
        data-pick="tool"
      >
        <SiteIcon name="plus" />
        Add images
      </button>
      <span v-else class="soft">{{ PDF_COPY.maxPages }}</span>
    </template>
    <template #queue>
      <p class="visually-hidden" aria-live="polite">{{ liveMessage }}</p>
      <div
        v-for="(item, index) in items"
        :key="item.id"
        class="item pdf-page-row"
        :class="{
          selected: item.id === selectedId,
          dragging: item.id === dragId,
          'drop-before': dragMoved && insertIndex === index && dragFrom !== index,
          'is-solo': items.length === 1,
        }"
        :aria-current="item.id === selectedId ? 'true' : undefined"
      >
        <button
          v-if="items.length > 1"
          type="button"
          class="pdf-drag"
          :aria-label="actionName('Reorder', index, item.file.name)"
          @pointerdown="onHandleDown($event, item.id, index)"
          @pointermove="onHandleMove"
          @pointerup="onHandleUp"
          @pointercancel="onHandleCancel"
        >
          <SiteIcon name="grip" />
        </button>
        <button
          type="button"
          class="pdf-page-select"
          :aria-label="actionName('Preview', index, item.file.name)"
          :aria-pressed="item.id === selectedId"
          @click="selectPage(item.id)"
        >
          <span class="pdf-page-num">{{ index + 1 }}</span>
          <span class="pdf-page-thumb">
            <img v-if="item.thumbUrl && !item.error" :src="item.thumbUrl" alt="">
          </span>
          <span class="pdf-page-copy">
            <span class="pdf-page-name" :title="item.file.name">{{ item.file.name }}</span>
            <span v-if="item.width && item.height && !item.error" class="pdf-page-dims">{{ item.width }} × {{ item.height }} px</span>
          </span>
        </button>
        <div class="pdf-page-actions">
          <template v-if="items.length > 1">
            <button
              type="button"
              class="pdf-icon-btn pdf-move"
              :disabled="index === 0"
              :aria-label="'Move page ' + (index + 1) + ' up, ' + item.file.name"
              title="Move up"
              @click.stop="move(index, -1)"
            >
              <SiteIcon name="up" />
            </button>
            <button
              type="button"
              class="pdf-icon-btn pdf-move"
              :disabled="index === items.length - 1"
              :aria-label="'Move page ' + (index + 1) + ' down, ' + item.file.name"
              title="Move down"
              @click.stop="move(index, 1)"
            >
              <SiteIcon name="down" />
            </button>
          </template>
          <button
            type="button"
            class="pdf-icon-btn pdf-remove"
            :data-remove="item.id"
            :aria-label="actionName('Remove', index, item.file.name)"
            title="Remove"
            @click.stop="removeItem(item.id)"
          >
            <SiteIcon name="x" />
          </button>
        </div>
        <p v-if="item.error" class="error">{{ itemError(item) }}</p>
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
    <label v-if="paper !== 'fit'">
      Orientation
      <select v-model="orientation" name="orientation">
        <option value="auto">Auto</option>
        <option value="portrait">Portrait</option>
        <option value="landscape">Landscape</option>
      </select>
    </label>
    <p v-if="paper === 'fit'" class="soft">{{ PDF_COPY.fitHelper }}</p>
    <label>
      Margin (mm)
      <input
        v-model="marginText"
        type="text"
        inputmode="decimal"
        name="margin"
        autocomplete="off"
        :aria-invalid="marginError ? 'true' : undefined"
        :aria-describedby="marginError ? 'pdf-margin-error' : undefined"
        @blur="commitMargin"
        @keydown.enter.prevent="commitMargin"
      >
    </label>
    <p v-if="marginError" id="pdf-margin-error" class="error" role="alert">{{ marginError }}</p>
    <p v-else class="soft">{{ PDF_COPY.whitePage }}</p>
    <p v-if="blockMessage" class="error">{{ blockMessage }}</p>
  </EditorChrome>
</template>
