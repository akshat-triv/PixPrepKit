<script setup lang="ts">
import {
  canSwapRatio,
  parseCustomRatio,
  ratioLabel,
  swapRatioPreset,
  type RatioPreset,
} from '~/lib/crop-geometry'

const ratio = defineModel<RatioPreset>('ratio', { required: true })
const customWidth = defineModel<string>('customWidth', { required: true })
const customHeight = defineModel<string>('customHeight', { required: true })
const emit = defineEmits<{ change: [preset: RatioPreset]; swap: []; custom: [] }>()

const presets: Array<{ id: RatioPreset; label: string; w: number; h: number }> = [
  { id: 'free', label: 'Freeform', w: 18, h: 14 },
  { id: 'original', label: 'Original', w: 18, h: 12 },
  { id: '1:1', label: '1:1', w: 14, h: 14 },
  { id: '4:3', label: '4:3', w: 18, h: 13.5 },
  { id: '3:2', label: '3:2', w: 18, h: 12 },
  { id: '16:9', label: '16:9', w: 20, h: 11 },
  { id: '9:16', label: '9:16', w: 11, h: 20 },
  { id: '4:5', label: '4:5', w: 12, h: 15 },
  { id: 'custom', label: 'Custom', w: 16, h: 12 },
]

const customError = computed(() => {
  if (ratio.value !== 'custom') return ''
  const parsed = parseCustomRatio(customWidth.value, customHeight.value)
  return parsed.ok ? '' : parsed.message
})
const swapVisible = computed(() => canSwapRatio(ratio.value))
const selectedLabel = computed(() => ratioLabel(ratio.value, Number(customWidth.value) || 1, Number(customHeight.value) || 1))

function choose(preset: RatioPreset) {
  ratio.value = preset
  emit('change', preset)
}

function swap() {
  if (ratio.value === 'custom') {
    const width = customWidth.value
    customWidth.value = customHeight.value
    customHeight.value = width
  } else {
    ratio.value = swapRatioPreset(ratio.value)
  }
  emit('swap')
}
</script>
<template>
  <fieldset class="crop-ratios">
    <legend>Aspect ratio</legend>
    <div class="crop-ratio-grid" role="radiogroup" aria-label="Aspect ratio">
      <label v-for="preset in presets" :key="preset.id" class="crop-ratio" :class="{ selected: ratio === preset.id }">
        <input
          class="choice-native"
          type="radio"
          name="ratio"
          :value="preset.id"
          :checked="ratio === preset.id"
          @change="choose(preset.id)"
        >
        <span class="crop-ratio-shape" :style="{ width: preset.w + 'px', height: preset.h + 'px' }" />
        <span>{{ preset.label }}</span>
      </label>
    </div>
    <p class="soft crop-ratio-current">Selected: {{ selectedLabel }}</p>
    <div v-if="ratio === 'custom'" class="field-row">
      <label>
        Ratio width
        <input v-model="customWidth" type="text" name="ratio-width" inputmode="decimal" :aria-invalid="Boolean(customError)" aria-describedby="custom-ratio-error" @blur="emit('custom')" @keydown.enter.prevent="emit('custom')">
      </label>
      <label>
        Ratio height
        <input v-model="customHeight" type="text" name="ratio-height" inputmode="decimal" :aria-invalid="Boolean(customError)" aria-describedby="custom-ratio-error" @blur="emit('custom')" @keydown.enter.prevent="emit('custom')">
      </label>
    </div>
    <p v-if="customError" id="custom-ratio-error" class="error">{{ customError }}</p>
    <button v-if="swapVisible" type="button" class="text-btn crop-swap" @click="swap">
      <SiteIcon name="swap" />
      Swap orientation
    </button>
  </fieldset>
</template>
