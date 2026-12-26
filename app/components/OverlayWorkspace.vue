<script setup lang="ts">
import type { OverlayBox, OverlayHandle, Size } from '~/lib/overlay-geometry'
import { useOverlayInteraction } from '~/composables/useOverlayInteraction'

const props = defineProps<{
  image: Size
  box: OverlayBox | null
  selected: boolean
  interactive: boolean
  repeated: boolean
  margin: number
  padding: number
}>()
const emit = defineEmits<{
  change: [box: OverlayBox, handle: OverlayHandle, start: OverlayBox]
  commit: [box: OverlayBox]
  cancel: []
  select: [value: boolean]
  nudge: [dx: number, dy: number]
}>()

const frame = ref<HTMLElement>()
const canvas = ref<HTMLCanvasElement>()
const display = ref<Size>({ w: 1, h: 1 })
const cursor = ref('default')
const interaction = useOverlayInteraction()
let observer: ResizeObserver | undefined
let drag:
  | {
      pointerId: number
      handle: OverlayHandle
      start: OverlayBox
      origin: PointLike
      startRotation: number
      box: DOMRect
    }
  | undefined

interface PointLike {
  x: number
  y: number
}

function measure() {
  const node = canvas.value
  if (!node) return
  const box = node.getBoundingClientRect()
  const w = box.width || node.clientWidth
  const h = box.height || node.clientHeight
  if (w < 2 || h < 2 || (display.value.w === w && display.value.h === h)) return
  display.value = { w, h }
}

function currentHit(event: PointerEvent) {
  if (!props.box || !props.interactive || props.repeated) return null
  const handle = (event.target as HTMLElement).dataset.handle as OverlayHandle | undefined
  if (handle) return handle
  const node = canvas.value
  if (!node) return null
  const box = node.getBoundingClientRect()
  return interaction.hit(interaction.imagePoint(event, props.image, box), props.box, event, display.value.w, props.image.w)
}

function onPointerMoveHover(event: PointerEvent) {
  if (drag) return
  cursor.value = interaction.cursorFor(currentHit(event))
}

function onPointerDown(event: PointerEvent) {
  if (drag || (event.button !== 0 && event.pointerType === 'mouse')) return
  const node = canvas.value
  if (!node) return
  const box = node.getBoundingClientRect()
  const point = interaction.imagePoint(event, props.image, box)
  const handle = currentHit(event)
  if (!handle) {
    emit('select', false)
    return
  }
  event.preventDefault()
  frame.value?.focus({ preventScroll: true })
  node.setPointerCapture(event.pointerId)
  emit('select', true)
  drag = {
    pointerId: event.pointerId,
    handle,
    start: { ...props.box! },
    origin: point,
    startRotation: props.box!.rotation,
    box,
  }
}

function onPointerMove(event: PointerEvent) {
  onPointerMoveHover(event)
  if (!drag || event.pointerId !== drag.pointerId || !props.box) return
  const point = interaction.imagePoint(event, props.image, drag.box)
  const { handle, start, origin } = drag
  let next: OverlayBox
  if (handle === 'move') {
    next = interaction.applyMove(props.image, start, origin, point, props.margin, props.padding)
  } else if (handle === 'rotate') {
    const rotation = interaction.applyRotate(start, point, origin, drag.startRotation, event.shiftKey)
    next = interaction.withRotation(props.image, start, rotation, props.margin, props.padding)
  } else {
    next = interaction.applyResize(props.image, start, handle, point, props.margin, props.padding)
  }
  emit('change', next, handle, start)
}

function finish(event: PointerEvent | null, commit: boolean) {
  if (!drag || (event && event.pointerId !== drag.pointerId)) return
  const { pointerId } = drag
  drag = undefined
  if (canvas.value?.hasPointerCapture(pointerId)) canvas.value.releasePointerCapture(pointerId)
  if (!commit) {
    emit('cancel')
    return
  }
  if (props.box) emit('commit', props.box)
}

function onKey(event: KeyboardEvent) {
  if (!props.selected || !props.interactive || props.repeated) return
  const step = event.shiftKey ? 10 : 1
  if (event.key === 'ArrowLeft') emit('nudge', -step, 0)
  else if (event.key === 'ArrowRight') emit('nudge', step, 0)
  else if (event.key === 'ArrowUp') emit('nudge', 0, -step)
  else if (event.key === 'ArrowDown') emit('nudge', 0, step)
  else if (event.key === 'Escape') {
    if (drag) finish(null, false)
    else emit('select', false)
  }
  else return
  event.preventDefault()
}

onMounted(() => {
  measure()
  observer = new ResizeObserver(measure)
  if (canvas.value) observer.observe(canvas.value)
})
onBeforeUnmount(() => {
  observer?.disconnect()
})
defineExpose({ canvas, measure })
</script>
<template>
  <div class="crop-stage overlay-stage">
    <div
      ref="frame"
      class="overlay-frame"
      :style="{ cursor }"
      tabindex="0"
      role="application"
      aria-label="Watermark preview. Drag the overlay to move, use a corner to resize, or the top handle to rotate."
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="finish($event, true)"
      @pointercancel="finish($event, false)"
      @lostpointercapture="finish($event, false)"
      @keydown="onKey"
    >
      <canvas id="preview" ref="canvas" class="checker" aria-label="Image preview" />
      <div v-if="selected && box && interactive && !repeated" class="overlay-selection" aria-hidden="true">
        <div
          class="overlay-box"
          :style="{
            left: ((box.cx - box.drawW / 2) / image.w) * display.w + 'px',
            top: ((box.cy - box.drawH / 2) / image.h) * display.h + 'px',
            width: (box.drawW / image.w) * display.w + 'px',
            height: (box.drawH / image.h) * display.h + 'px',
            transform: 'rotate(' + box.rotation + 'deg)',
          }"
        >
          <span v-for="handle in ['nw', 'ne', 'sw', 'se', 'rotate']" :key="handle" class="overlay-handle" :class="handle" :data-handle="handle" />
        </div>
      </div>
    </div>
  </div>
</template>
