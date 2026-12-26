<script setup lang="ts">
import type { StrokePoint } from '~/lib/overlay-render'

const strokes = defineModel<StrokePoint[][]>({ required: true })
const props = defineProps<{
  ink: string
  thickness: number
}>()
const emit = defineEmits<{ change: [] }>()

const canvas = ref<HTMLCanvasElement>()
const expandCanvas = ref<HTMLCanvasElement>()
const expanded = ref(false)
const dialog = ref<HTMLDialogElement>()
const expandButton = ref<HTMLButtonElement>()
const drawing = ref(false)
const future = ref<StrokePoint[][]>([])
const limitReached = ref(false)
const MAX_STROKES = 200
const MAX_POINTS = 20000
let pointCount = 0
let pointerId: number | undefined

const canUndo = computed(() => strokes.value.length > 0)
const canRedo = computed(() => future.value.length > 0)
const padInk = computed(() => (props.ink === '#ffffff' ? '#141414' : props.ink))

function paint(node: HTMLCanvasElement | undefined) {
  if (!node) return
  const box = node.getBoundingClientRect()
  const dpr = Math.max(1, window.devicePixelRatio || 1)
  const width = Math.max(1, Math.round(Math.max(box.width, 1) * dpr))
  const height = Math.max(1, Math.round(Math.max(box.height, 1) * dpr))
  if (node.width !== width || node.height !== height) {
    node.width = width
    node.height = height
  }
  const ctx = node.getContext('2d')
  if (!ctx) return
  ctx.setTransform(1, 0, 0, 1, 0, 0)
  ctx.clearRect(0, 0, node.width, node.height)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = padInk.value
  ctx.fillStyle = padInk.value
  ctx.lineWidth = props.thickness * node.width / 300
  for (const stroke of strokes.value) {
    if (!stroke.length) continue
    if (stroke.length === 1) {
      ctx.beginPath()
      ctx.arc(stroke[0]!.x * node.width, stroke[0]!.y * node.height, (props.thickness * dpr) / 2, 0, Math.PI * 2)
      ctx.fill()
      continue
    }
    ctx.beginPath()
    stroke.forEach((entry, index) => {
      const x = entry.x * node.width
      const y = entry.y * node.height
      if (index) ctx.lineTo(x, y)
      else ctx.moveTo(x, y)
    })
    ctx.stroke()
  }
}

function redraw() {
  paint(canvas.value)
  paint(expandCanvas.value)
}

function point(event: PointerEvent) {
  const node = event.currentTarget as HTMLCanvasElement
  const box = node.getBoundingClientRect()
  return {
    x: Math.min(1, Math.max(0, (event.clientX - box.left) / Math.max(1, box.width))),
    y: Math.min(1, Math.max(0, (event.clientY - box.top) / Math.max(1, box.height))),
  }
}

function start(event: PointerEvent) {
  if (drawing.value || event.button !== 0) return
  pointCount = strokes.value.reduce((total, stroke) => total + stroke.length, 0)
  if (strokes.value.length >= MAX_STROKES || pointCount >= MAX_POINTS) {
    limitReached.value = true
    return
  }
  const node = event.currentTarget as HTMLCanvasElement
  event.preventDefault()
  node.setPointerCapture(event.pointerId)
  pointerId = event.pointerId
  drawing.value = true
  future.value = []
  pointCount++
  strokes.value = [...strokes.value, [point(event)]]
}

function move(event: PointerEvent) {
  if (!drawing.value || event.pointerId !== pointerId) return
  if (pointCount >= MAX_POINTS) {
    limitReached.value = true
    return
  }
  const next = strokes.value.slice()
  const current = next[next.length - 1]
  if (!current) return
  pointCount++
  next[next.length - 1] = [...current, point(event)]
  strokes.value = next
}

function end(event: PointerEvent) {
  if (event.pointerId !== pointerId) return
  drawing.value = false
  pointerId = undefined
  emit('change')
}

function undo() {
  if (!strokes.value.length) return
  limitReached.value = false
  const next = strokes.value.slice()
  const last = next.pop()
  if (last) future.value = [...future.value, last]
  strokes.value = next
  emit('change')
}

function redo() {
  const last = future.value.at(-1)
  if (!last) return
  future.value = future.value.slice(0, -1)
  strokes.value = [...strokes.value, last]
  emit('change')
}

function clearPad() {
  if (!strokes.value.length) return
  limitReached.value = false
  future.value = []
  strokes.value = []
  emit('change')
}

function openExpand() {
  expanded.value = true
  nextTick(() => {
    dialog.value?.showModal()
    redraw()
  })
}

function closeExpand() {
  dialog.value?.close()
}

function onClosed() {
  if (expandCanvas.value) expandCanvas.value.width = 0
  expanded.value = false
  expandButton.value?.focus()
}

onMounted(() => {
  redraw()
  window.addEventListener('resize', redraw)
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', redraw)
  if (canvas.value) canvas.value.width = 0
  if (expandCanvas.value) expandCanvas.value.width = 0
})
watch([() => strokes.value, () => props.ink, () => props.thickness], redraw, { flush: 'post' })

defineExpose({ redraw, canvas })
</script>
<template>
  <div class="signature-pad">
    <canvas
      id="pad"
      ref="canvas"
      class="signature-pad-canvas"
      aria-label="Draw your signature here"
      @pointerdown="start"
      @pointermove="move"
      @pointerup="end"
      @pointercancel="end"
      @lostpointercapture="end"
    />
    <p v-if="limitReached" class="soft" role="status">Drawing limit reached. Undo a stroke or clear the pad to continue.</p>
    <div class="overlay-toolbar">
      <button type="button" class="text-btn" :disabled="!canUndo" @click="undo">Undo stroke</button>
      <button type="button" class="text-btn" :disabled="!canRedo" @click="redo">Redo stroke</button>
      <button type="button" class="text-btn" :disabled="!canUndo" @click="clearPad">Clear</button>
      <button ref="expandButton" type="button" class="text-btn" @click="openExpand">Expand</button>
    </div>
    <dialog
      ref="dialog"
      class="pix-dialog signature-dialog"
      aria-labelledby="signature-expand-title"
      @close="onClosed"
      @click.self="closeExpand"
    >
      <div class="dialog-body">
        <h2 id="signature-expand-title">Draw your signature</h2>
        <p class="soft">Use a mouse, touch or stylus. Strokes stay on this device.</p>
        <canvas
          v-if="expanded"
          ref="expandCanvas"
          class="signature-pad-canvas expanded"
          aria-label="Expanded signature pad"
          @pointerdown="start"
          @pointermove="move"
          @pointerup="end"
          @pointercancel="end"
          @lostpointercapture="end"
        />
        <p v-if="limitReached" class="soft" role="status">Drawing limit reached. Undo a stroke or clear the pad to continue.</p>
        <div class="overlay-toolbar">
          <button type="button" class="text-btn" :disabled="!canUndo" @click="undo">Undo stroke</button>
          <button type="button" class="text-btn" :disabled="!canRedo" @click="redo">Redo stroke</button>
          <button type="button" class="text-btn" :disabled="!canUndo" @click="clearPad">Clear</button>
        </div>
        <button type="button" class="primary" @click="closeExpand">Done</button>
      </div>
    </dialog>
  </div>
</template>
