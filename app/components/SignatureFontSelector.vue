<script setup lang="ts">
import { SIGNATURE_FONTS, type SignatureFontId } from '~/lib/watermark'

const selected = defineModel<SignatureFontId>({ required: true })
const props = defineProps<{ text: string; ink: string }>()
const sample = computed(() => props.text.trim() || 'Signature')
</script>
<template>
  <fieldset class="signature-fonts">
    <legend>Signature style</legend>
    <div class="signature-font-grid">
      <button
        v-for="font in SIGNATURE_FONTS"
        :key="font.id"
        type="button"
        class="signature-font-card"
        :aria-pressed="selected === font.id"
        :aria-label="font.label"
        @click="selected = font.id as SignatureFontId"
      >
        <span class="signature-font-sample" :style="{ fontFamily: font.stack, color: ink }">{{ sample }}</span>
        <span class="soft">{{ font.label }}</span>
      </button>
    </div>
  </fieldset>
</template>
