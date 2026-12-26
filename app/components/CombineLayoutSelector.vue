<script setup lang="ts">
import type { CombineLayoutMode } from '~/lib/combineGeometry'

const layout = defineModel<CombineLayoutMode>({ required: true })

const options: Array<{ id: CombineLayoutMode; label: string; icon: string }> = [
  { id: 'horizontal', label: 'Horizontal', icon: 'columns' },
  { id: 'vertical', label: 'Vertical', icon: 'stack' },
  { id: 'grid', label: 'Grid', icon: 'tiles' },
  { id: 'collage', label: 'Collage', icon: 'layers' },
]
</script>
<template>
  <fieldset class="combine-layouts">
    <legend>Layout</legend>
    <div class="combine-layout-grid" role="radiogroup" aria-label="Layout">
      <label
        v-for="option in options"
        :key="option.id"
        class="combine-layout"
        :class="{ selected: layout === option.id }"
      >
        <input
          class="choice-native"
          type="radio"
          name="layout"
          :value="option.id"
          :checked="layout === option.id"
          @change="layout = option.id"
        >
        <SiteIcon :name="option.icon" />
        <span>{{ option.label }}</span>
      </label>
    </div>
  </fieldset>
</template>
