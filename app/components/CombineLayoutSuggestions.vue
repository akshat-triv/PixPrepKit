<script setup lang="ts">
import type { CollageSuggestion } from '~/lib/combineGeometry'

defineProps<{
  suggestions: CollageSuggestion[]
  selectedId: string
}>()
const emit = defineEmits<{ select: [id: string] }>()
</script>
<template>
  <fieldset v-if="suggestions.length" class="combine-suggestions">
    <legend>Layout suggestions</legend>
    <div class="combine-suggestion-grid">
      <button
        v-for="suggestion in suggestions"
        :key="suggestion.id"
        type="button"
        class="combine-suggestion"
        :class="{ selected: selectedId === suggestion.id }"
        :aria-pressed="selectedId === suggestion.id"
        :aria-label="suggestion.label"
        @click="emit('select', suggestion.id)"
      >
        <span
          class="combine-suggestion-canvas"
          :style="{ aspectRatio: suggestion.composition.w + ' / ' + suggestion.composition.h }"
        >
          <span
            v-for="region in suggestion.composition.regions"
            :key="region.id"
            class="combine-suggestion-cell"
            :style="{
              left: (region.x / suggestion.composition.w) * 100 + '%',
              top: (region.y / suggestion.composition.h) * 100 + '%',
              width: (region.width / suggestion.composition.w) * 100 + '%',
              height: (region.height / suggestion.composition.h) * 100 + '%',
            }"
          />
        </span>
        <span>{{ suggestion.label }}</span>
      </button>
    </div>
  </fieldset>
</template>
