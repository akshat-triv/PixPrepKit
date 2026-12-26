<script setup lang="ts">
import type { CombineFit, CombineInteractionMode } from '~/lib/combineGeometry'

defineProps<{
  selectedName: string
  fit: CombineFit
  zoom: number
  mode: CombineInteractionMode
  canReset: boolean
}>()
const emit = defineEmits<{
  fit: [value: CombineFit]
  zoom: [value: number]
  mode: [value: CombineInteractionMode]
  rotate: [delta: number]
  reset: []
  applyFit: []
}>()
</script>
<template>
  <fieldset class="combine-image-controls">
    <legend>Selected image</legend>
    <p class="soft">{{ selectedName }}</p>
    <div class="combine-mode-row" role="radiogroup" aria-label="Canvas interaction">
      <RadioInput :model-value="mode" name="combine-mode" value="arrange" @update:model-value="emit('mode', 'arrange')">Arrange</RadioInput>
      <RadioInput :model-value="mode" name="combine-mode" value="adjust" @update:model-value="emit('mode', 'adjust')">Adjust</RadioInput>
    </div>
    <p class="soft">
      {{ mode === 'arrange' ? 'Drag a photo onto another to swap them.' : 'Drag a photo inside its frame to reposition it.' }}
    </p>
    <div class="combine-mode-row" role="radiogroup" aria-label="Image fit">
      <RadioInput :model-value="fit" name="combine-fit" value="contain" @update:model-value="emit('fit', 'contain')">Fit</RadioInput>
      <RadioInput :model-value="fit" name="combine-fit" value="cover" @update:model-value="emit('fit', 'cover')">Fill</RadioInput>
    </div>
    <label>
      Zoom
      <output>{{ Math.round(zoom * 100) }}%</output>
      <input
        :value="zoom"
        type="range"
        name="combine-zoom"
        min="1"
        max="4"
        step="0.05"
        aria-label="Zoom"
        @input="emit('zoom', Number(($event.target as HTMLInputElement).value))"
      >
    </label>
    <div class="crop-toolbar" role="toolbar" aria-label="Selected image tools">
      <button type="button" class="crop-tool" aria-label="Rotate left" title="Rotate left" @click="emit('rotate', -90)">
        <SiteIcon name="rotate-ccw" />
      </button>
      <button type="button" class="crop-tool" aria-label="Rotate right" title="Rotate right" @click="emit('rotate', 90)">
        <SiteIcon name="rotate-cw" />
      </button>
      <button type="button" class="crop-tool" aria-label="Reset image" title="Reset image" :disabled="!canReset" @click="emit('reset')">
        <SiteIcon name="refresh" />
      </button>
    </div>
    <button type="button" class="text-btn" @click="emit('applyFit')">Apply fit to all</button>
  </fieldset>
</template>
