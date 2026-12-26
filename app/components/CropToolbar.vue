<script setup lang="ts">
defineProps<{
  canUndo: boolean
  canRedo: boolean
}>()
const emit = defineEmits<{
  rotate: [delta: number]
  flip: [axis: 'h' | 'v']
  reset: []
  undo: []
  redo: []
}>()
</script>
<template>
  <div class="crop-toolbar" role="toolbar" aria-label="Crop tools">
    <button type="button" class="crop-tool" aria-label="Undo" title="Undo" :disabled="!canUndo" @click="emit('undo')">
      <SiteIcon name="undo" />
    </button>
    <button type="button" class="crop-tool" aria-label="Redo" title="Redo" :disabled="!canRedo" @click="emit('redo')">
      <SiteIcon name="redo" />
    </button>
    <button type="button" class="crop-tool" aria-label="Rotate left" title="Rotate left" @click="emit('rotate', -90)">
      <SiteIcon name="rotate-ccw" />
    </button>
    <button type="button" class="crop-tool" aria-label="Rotate right" title="Rotate right" @click="emit('rotate', 90)">
      <SiteIcon name="rotate-cw" />
    </button>
    <button type="button" class="crop-tool" aria-label="Flip horizontal" title="Flip horizontal" @click="emit('flip', 'h')">
      <SiteIcon name="flip-h" />
    </button>
    <button type="button" class="crop-tool" aria-label="Flip vertical" title="Flip vertical" @click="emit('flip', 'v')">
      <SiteIcon name="flip-v" />
    </button>
    <button type="button" class="crop-tool" aria-label="Reset crop" title="Reset crop" @click="emit('reset')">
      <SiteIcon name="refresh" />
    </button>
  </div>
</template>
