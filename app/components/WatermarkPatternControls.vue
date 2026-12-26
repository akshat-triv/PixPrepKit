<script setup lang="ts">
import type { PatternMode } from '~/lib/watermark'

const pattern = defineModel<PatternMode>('pattern', { required: true })
const gapX = defineModel<number>('gapX', { required: true })
const gapY = defineModel<number>('gapY', { required: true })
const stagger = defineModel<boolean>('stagger', { required: true })
const rotation = defineModel<number>('rotation', { required: true })
</script>
<template>
  <div class="overlay-segment" role="group" aria-label="Watermark layout">
    <button type="button" class="secondary" :aria-pressed="pattern === 'single'" @click="pattern = 'single'">Single</button>
    <button type="button" class="secondary" :aria-pressed="pattern === 'repeated'" @click="pattern = 'repeated'">Repeated</button>
  </div>
  <template v-if="pattern === 'repeated'">
    <label>Rotation <output>{{ rotation }}°</output>
      <input v-model.number="rotation" type="range" min="-180" max="180" aria-label="Pattern rotation">
    </label>
    <label>Horizontal spacing <output>{{ gapX }}%</output>
      <input v-model.number="gapX" type="range" min="4" max="60" aria-label="Horizontal spacing">
    </label>
    <label>Vertical spacing <output>{{ gapY }}%</output>
      <input v-model.number="gapY" type="range" min="4" max="60" aria-label="Vertical spacing">
    </label>
    <CheckInput v-model="stagger" name="stagger">Stagger alternate rows</CheckInput>
  </template>
</template>
