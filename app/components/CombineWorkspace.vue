<script setup lang="ts">
import {
  displayToOutput,
  hitDivider,
  placeImage,
  type CombineComposition,
  type CombineInteractionMode,
} from '~/lib/combineGeometry'

const props = defineProps<{
  composition?: CombineComposition
  selectedId: string
  dropId: string
  hoverId: string
  hoverDivider: string
  mode: CombineInteractionMode
  alpha: boolean
  sources: Record<string, { width: number; height: number }>
}>()
const emit = defineEmits<{
  pointerdown: [event: PointerEvent]
  pointermove: [event: PointerEvent]
  pointerup: [event: PointerEvent]
  pointercancel: [event: PointerEvent]
  keydown: [event: KeyboardEvent]
}>()

const stage = ref<HTMLElement>()
const canvas = ref<HTMLCanvasElement>()
const display = ref({ width: 1, height: 1 })
let observer: ResizeObserver | undefined

function measure() {
  const node = canvas.value
  if (!node) return
  const box = node.getBoundingClientRect()
  display.value = { width: Math.max(1, box.width), height: Math.max(1, box.height) }
}

const overlay = computed(() => {
  const composition = props.composition
  if (!composition) return []
  return composition.regions.map((region) => {
    const source = props.sources[region.imageId]
    const placed = source ? placeImage(region, source.width, source.height) : null
    return {
      region,
      placed,
      style: {
        left: (region.x / composition.w) * 100 + '%',
        top: (region.y / composition.h) * 100 + '%',
        width: (region.width / composition.w) * 100 + '%',
        height: (region.height / composition.h) * 100 + '%',
      },
    }
  })
})

const dividerStyles = computed(() => {
  const composition = props.composition
  if (!composition) return []
  return composition.dividers.map((divider) => ({
    id: divider.id,
    className: [
      'combine-divider',
      divider.axis === 'x' ? 'is-x' : 'is-y',
      props.hoverDivider === divider.id ? 'active' : '',
    ],
    style:
      divider.axis === 'x'
        ? {
            left: (divider.x / composition.w) * 100 + '%',
            top: (divider.y / composition.h) * 100 + '%',
            height: (divider.length / composition.h) * 100 + '%',
          }
        : {
            left: (divider.x / composition.w) * 100 + '%',
            top: (divider.y / composition.h) * 100 + '%',
            width: (divider.length / composition.w) * 100 + '%',
          },
  }))
})

function cursor(event: PointerEvent) {
  const composition = props.composition
  const node = canvas.value
  if (!composition || !node) return 'default'
  const box = node.getBoundingClientRect()
  const point = displayToOutput(composition, box, event.clientX, event.clientY)
  const divider = hitDivider(composition, point.x, point.y, 12 * (composition.w / Math.max(1, box.width)))
  if (divider) return divider.axis === 'x' ? 'ew-resize' : 'ns-resize'
  return props.mode === 'adjust' ? 'move' : 'grab'
}

onMounted(() => {
  measure()
  observer = new ResizeObserver(() => measure())
  if (stage.value) observer.observe(stage.value)
  if (canvas.value) observer.observe(canvas.value)
})
onBeforeUnmount(() => observer?.disconnect())
watch(() => [props.composition?.w, props.composition?.h], () => nextTick(measure))

defineExpose({ canvas, measure })
</script>
<template>
  <div ref="stage" class="combine-stage">
    <div
      class="combine-frame"
      :class="{ alpha, interacting: Boolean(dropId) }"
      tabindex="0"
      role="application"
      :aria-label="mode === 'arrange' ? 'Composition preview. Select a photo, or drag one photo onto another to swap them.' : 'Composition preview. Drag a selected photo to reposition it.'"
      @pointerdown="emit('pointerdown', $event)"
      @pointermove="emit('pointermove', $event); ($event.currentTarget as HTMLElement).style.cursor = cursor($event)"
      @pointerup="emit('pointerup', $event)"
      @pointercancel="emit('pointercancel', $event)"
      @keydown="emit('keydown', $event)"
    >
      <canvas
        id="preview"
        ref="canvas"
        :class="{ checker: alpha }"
        aria-label="Image preview"
      />
      <div class="combine-overlay" aria-hidden="true">
        <div
          v-for="item in overlay"
          :key="item.region.id"
          class="combine-region"
          :class="{
            selected: item.region.imageId === selectedId,
            hover: item.region.imageId === hoverId,
            drop: item.region.imageId === dropId && dropId !== selectedId,
          }"
          :style="item.style"
        />
        <span
          v-for="divider in dividerStyles"
          :key="divider.id"
          :class="divider.className"
          :style="divider.style"
        />
      </div>
    </div>
    <p v-if="composition" class="soft combine-size">{{ composition.w }} × {{ composition.h }} px</p>
  </div>
</template>
