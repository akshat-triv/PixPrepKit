<script setup lang="ts">
import { POSITION_PRESETS, type PositionPreset } from '~/lib/watermark'

defineProps<{ modelValue: PositionPreset; disabled?: boolean }>()
const emit = defineEmits<{ pick: [id: Exclude<PositionPreset, 'custom'>] }>()

function choose(id: Exclude<PositionPreset, 'custom'>) {
  emit('pick', id)
}

function onKey(event: KeyboardEvent, index: number) {
  const cols = 3
  let next = index
  if (event.key === 'ArrowRight') next = Math.min(POSITION_PRESETS.length - 1, index + 1)
  else if (event.key === 'ArrowLeft') next = Math.max(0, index - 1)
  else if (event.key === 'ArrowDown') next = Math.min(POSITION_PRESETS.length - 1, index + cols)
  else if (event.key === 'ArrowUp') next = Math.max(0, index - cols)
  else if (event.key === 'Home') next = 0
  else if (event.key === 'End') next = POSITION_PRESETS.length - 1
  else return
  event.preventDefault()
  const preset = POSITION_PRESETS[next]
  if (!preset) return
  choose(preset.id)
  const root = (event.currentTarget as HTMLElement).parentElement
  root?.querySelectorAll<HTMLButtonElement>('button')[next]?.focus()
}
</script>
<template>
  <fieldset class="overlay-position" :disabled="disabled">
    <legend>Position</legend>
    <div class="overlay-position-grid" role="radiogroup" aria-label="Overlay position">
      <button
        v-for="(preset, index) in POSITION_PRESETS"
        :key="preset.id"
        type="button"
        class="overlay-position-cell"
        role="radio"
        :aria-checked="modelValue === preset.id"
        :aria-label="preset.name"
        :title="preset.name"
        :tabindex="modelValue === preset.id || (modelValue === 'custom' && index === 0) ? 0 : -1"
        @click="choose(preset.id)"
        @keydown="onKey($event, index)"
      >
        <span class="overlay-position-dot" aria-hidden="true" />
      </button>
    </div>
    <p v-if="modelValue === 'custom'" class="soft">Custom position</p>
  </fieldset>
</template>
