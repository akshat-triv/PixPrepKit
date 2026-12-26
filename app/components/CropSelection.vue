<script setup lang="ts">
import { imageToDisplay, type CropRect, type ImageSize } from '~/lib/crop-geometry'

const props = defineProps<{
  rect: CropRect
  image: ImageSize
  display: ImageSize
  active: boolean
}>()

const box = computed(() => imageToDisplay(props.rect, props.image, props.display))
const badge = computed(() => props.rect.width + ' × ' + props.rect.height + ' px')
const badgeStyle = computed(() => {
  const top = box.value.y < 28
  const left = Math.min(Math.max(8, box.value.x + 8), Math.max(8, props.display.width - 118))
  return {
    left: left + 'px',
    top: (top ? box.value.y + box.value.height + 8 : box.value.y + 8) + 'px',
  }
})
</script>
<template>
  <div class="crop-overlay" aria-hidden="true">
    <div
      class="crop-shade"
      :style="{ left: 0, top: 0, width: display.width + 'px', height: box.y + 'px' }"
    />
    <div
      class="crop-shade"
      :style="{ left: 0, top: box.y + box.height + 'px', width: display.width + 'px', height: Math.max(0, display.height - box.y - box.height) + 'px' }"
    />
    <div
      class="crop-shade"
      :style="{ left: 0, top: box.y + 'px', width: box.x + 'px', height: box.height + 'px' }"
    />
    <div
      class="crop-shade"
      :style="{ left: box.x + box.width + 'px', top: box.y + 'px', width: Math.max(0, display.width - box.x - box.width) + 'px', height: box.height + 'px' }"
    />
    <div
      class="crop-box"
      :class="{ active }"
      :style="{ left: box.x + 'px', top: box.y + 'px', width: box.width + 'px', height: box.height + 'px' }"
    >
      <span class="crop-grid" />
      <span class="crop-handle corner nw" />
      <span class="crop-handle corner ne" />
      <span class="crop-handle corner sw" />
      <span class="crop-handle corner se" />
      <span class="crop-handle edge n" />
      <span class="crop-handle edge e" />
      <span class="crop-handle edge s" />
      <span class="crop-handle edge w" />
    </div>
    <div class="crop-badge" :class="{ active }" :style="badgeStyle">{{ badge }}</div>
  </div>
</template>
