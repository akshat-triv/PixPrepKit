<script setup lang="ts">
import { WATERMARK_FONTS, type TextAlign, type WatermarkFontId } from '~/lib/watermark'

const caption = defineModel<string>('caption', { required: true })
const font = defineModel<WatermarkFontId>('font', { required: true })
const bold = defineModel<boolean>('bold', { required: true })
const italic = defineModel<boolean>('italic', { required: true })
const align = defineModel<TextAlign>('align', { required: true })
const ink = defineModel<string>('ink', { required: true })
</script>
<template>
  <label>Text
    <textarea v-model="caption" name="caption" maxlength="120" rows="3" />
  </label>
  <label>Font
    <select v-model="font" name="font">
      <option v-for="item in WATERMARK_FONTS" :key="item.id" :value="item.id">{{ item.label }}</option>
    </select>
  </label>
  <div class="overlay-format" role="toolbar" aria-label="Text formatting">
    <button type="button" class="overlay-icon-btn" :aria-pressed="bold" aria-label="Bold" @click="bold = !bold">B</button>
    <button type="button" class="overlay-icon-btn italic" :aria-pressed="italic" aria-label="Italic" @click="italic = !italic">I</button>
    <button type="button" class="overlay-icon-btn" :aria-pressed="align === 'left'" aria-label="Align left" @click="align = 'left'">L</button>
    <button type="button" class="overlay-icon-btn" :aria-pressed="align === 'center'" aria-label="Align centre" @click="align = 'center'">C</button>
    <button type="button" class="overlay-icon-btn" :aria-pressed="align === 'right'" aria-label="Align right" @click="align = 'right'">R</button>
  </div>
  <label>Colour<input v-model="ink" type="color" name="ink"></label>
</template>
