<script setup lang="ts">
import {
  DRAW_THRESHOLD_CSS,
  clampRect,
  displayToImage,
  hitTest,
  imageToDisplay,
  moveRect,
  rectFromDrag,
  resizeFromHandle,
  type CropHit,
  type CropRect,
  type ImageSize,
  type Point,
} from '~/lib/crop-geometry'

const props = defineProps<{
  image: ImageSize
  rect: CropRect
  ratio: number | null
}>()
const emit = defineEmits<{
  change: [rect: CropRect]
  commit: [rect: CropRect]
  cancel: []
  active: [value: boolean]
  nudge: [dx: number, dy: number]
}>()

const stage = ref<HTMLElement>()
const canvas = ref<HTMLCanvasElement>()
const display = ref<ImageSize>({ width: 1, height: 1 })
const active = ref(false)
const cursor = ref('crosshair')
let observer: ResizeObserver | undefined
let lastRect = props.rect
let drag:
  | {
      pointerId: number
      hit: CropHit
      start: CropRect
      origin: Point
      startClient: Point
      box: DOMRect
      moved: boolean
    }
  | undefined

function measure() {
  const node = canvas.value
  if (!node) return
  const box = node.getBoundingClientRect()
  display.value = { width: Math.max(1, box.width), height: Math.max(1, box.height) }
}

function imagePoint(event: PointerEvent, box = canvas.value?.getBoundingClientRect()): Point {
  if (!box) return { x: 0, y: 0 }
  return displayToImage(props.image, box, event.clientX, event.clientY)
}

function displayPoint(event: PointerEvent, box: DOMRect): Point {
  return { x: event.clientX - box.left, y: event.clientY - box.top }
}

function handleSize(event: PointerEvent) {
  return event.pointerType === 'touch' ? 22 : 16
}

function cursorFor(hit: CropHit) {
  if (hit === 'nw' || hit === 'se') return 'nwse-resize'
  if (hit === 'ne' || hit === 'sw') return 'nesw-resize'
  if (hit === 'n' || hit === 's') return 'ns-resize'
  if (hit === 'e' || hit === 'w') return 'ew-resize'
  if (hit === 'move') return 'move'
  return 'crosshair'
}

function currentHit(event: PointerEvent) {
  const box = canvas.value?.getBoundingClientRect()
  if (!box) return 'create' as CropHit
  const shown = imageToDisplay(props.rect, props.image, { width: box.width, height: box.height })
  return hitTest(shown, displayPoint(event, box), handleSize(event))
}

function onPointerMoveHover(event: PointerEvent) {
  if (drag) return
  cursor.value = cursorFor(currentHit(event))
}

function applyDrag(event: PointerEvent) {
  if (!drag) return
  const point = imagePoint(event, drag.box)
  if (drag.hit === 'move') {
    const dx = point.x - drag.origin.x
    const dy = point.y - drag.origin.y
    lastRect = moveRect(props.image, drag.start, dx, dy)
    emit('change', lastRect)
    return
  }
  if (drag.hit === 'create') {
    const dist = Math.hypot(event.clientX - drag.startClient.x, event.clientY - drag.startClient.y)
    if (!drag.moved && dist < DRAW_THRESHOLD_CSS) return
    drag.moved = true
    lastRect = clampRect(props.image, rectFromDrag(props.image, drag.origin, point, props.ratio))
    emit('change', lastRect)
    return
  }
  lastRect = resizeFromHandle(props.image, drag.start, drag.hit, point, props.ratio)
  emit('change', lastRect)
}

function endDrag(commit: boolean) {
  const session = drag
  drag = undefined
  active.value = false
  emit('active', false)
  if (!session) return
  if (!commit || (session.hit === 'create' && !session.moved)) {
    emit('cancel')
    return
  }
  emit('commit', clampRect(props.image, lastRect))
}

function onPointerDown(event: PointerEvent) {
  if (event.button !== 0 && event.pointerType === 'mouse') return
  if (drag) return
  const node = canvas.value
  const box = node?.getBoundingClientRect()
  if (!node || !box) return
  event.preventDefault()
  node.setPointerCapture(event.pointerId)
  const hit = currentHit(event)
  lastRect = { ...props.rect }
  drag = {
    pointerId: event.pointerId,
    hit,
    start: { ...props.rect },
    origin: imagePoint(event, box),
    startClient: { x: event.clientX, y: event.clientY },
    box,
    moved: hit !== 'create',
  }
  active.value = true
  emit('active', true)
  cursor.value = cursorFor(hit)
}

function onPointerMove(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.pointerId) {
    onPointerMoveHover(event)
    return
  }
  event.preventDefault()
  applyDrag(event)
}

function onPointerUp(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.pointerId) return
  if (canvas.value?.hasPointerCapture(event.pointerId)) canvas.value.releasePointerCapture(event.pointerId)
  endDrag(true)
}

function onPointerCancel(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.pointerId) return
  endDrag(false)
}

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape' && drag) {
    event.preventDefault()
    endDrag(false)
    return
  }
  const step = event.shiftKey ? 10 : 1
  if (event.key === 'ArrowLeft') emit('nudge', -step, 0)
  else if (event.key === 'ArrowRight') emit('nudge', step, 0)
  else if (event.key === 'ArrowUp') emit('nudge', 0, -step)
  else if (event.key === 'ArrowDown') emit('nudge', 0, step)
  else return
  event.preventDefault()
}

onMounted(() => {
  measure()
  observer = new ResizeObserver(() => measure())
  if (stage.value) observer.observe(stage.value)
  if (canvas.value) observer.observe(canvas.value)
  window.addEventListener('resize', measure)
})
onBeforeUnmount(() => {
  observer?.disconnect()
  window.removeEventListener('resize', measure)
  if (drag && canvas.value?.hasPointerCapture(drag.pointerId)) canvas.value.releasePointerCapture(drag.pointerId)
  drag = undefined
  if (canvas.value) canvas.value.width = 0
})
watch(() => [props.image.width, props.image.height], () => nextTick(measure))

defineExpose({ canvas, measure })
</script>
<template>
  <div ref="stage" class="crop-stage">
    <div
      class="crop-frame"
      :style="{ cursor }"
      tabindex="0"
      role="application"
      aria-label="Crop selection. Drag inside to move, drag a handle to resize, or drag outside to draw a new crop."
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="onPointerCancel"
      @lostpointercapture="onPointerCancel"
      @keydown="onKey"
    >
      <canvas id="preview" ref="canvas" class="checker" aria-label="Image preview" />
      <CropSelection :rect="rect" :image="image" :display="display" :active="active" />
    </div>
  </div>
</template>
