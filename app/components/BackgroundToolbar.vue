<script setup lang="ts">
export type PointerTool = 'pick' | 'erase' | 'restore' | 'pan'

defineProps<{
  activeTool: PointerTool
  showColorPicker: boolean
  canUndo: boolean
  canRedo: boolean
  canReset: boolean
  zoomPercent: number
  comparing: boolean
  busy: boolean
}>()

const emit = defineEmits<{
  'select-tool': [tool: PointerTool]
  'zoom-in': []
  'zoom-out': []
  'zoom-fit': []
  'zoom-actual': []
  undo: []
  redo: []
  'reset-edits': []
  'toggle-compare': []
}>()
</script>
<template>
  <div class="bg-toolbar" role="toolbar" aria-label="Background editor tools">
    <div class="bg-toolbar-group">
      <button
        v-if="showColorPicker"
        type="button"
        class="crop-tool"
        :class="{ active: activeTool === 'pick' && !comparing }"
        :aria-pressed="activeTool === 'pick' && !comparing"
        aria-label="Colour picker (I)"
        title="Colour picker (I)"
        :disabled="busy"
        @click="emit('select-tool', 'pick')"
      >
        <SiteIcon name="eyedropper" />
      </button>
      <button
        type="button"
        class="crop-tool"
        :class="{ active: activeTool === 'erase' && !comparing }"
        :aria-pressed="activeTool === 'erase' && !comparing"
        aria-label="Erase brush (B)"
        title="Erase brush (B)"
        :disabled="busy"
        @click="emit('select-tool', 'erase')"
      >
        <SiteIcon name="eraser" />
      </button>
      <button
        type="button"
        class="crop-tool"
        :class="{ active: activeTool === 'restore' && !comparing }"
        :aria-pressed="activeTool === 'restore' && !comparing"
        aria-label="Restore brush (R)"
        title="Restore brush (R)"
        :disabled="busy"
        @click="emit('select-tool', 'restore')"
      >
        <SiteIcon name="brush" />
      </button>
      <button
        type="button"
        class="crop-tool"
        :class="{ active: activeTool === 'pan' && !comparing }"
        :aria-pressed="activeTool === 'pan' && !comparing"
        aria-label="Pan (Space)"
        title="Pan (hold Space)"
        @click="emit('select-tool', 'pan')"
      >
        <SiteIcon name="hand" />
      </button>
    </div>

    <div class="bg-toolbar-group">
      <button
        type="button"
        class="crop-tool"
        aria-label="Zoom out (-)"
        title="Zoom out (-)"
        @click="emit('zoom-out')"
      >
        <SiteIcon name="zoom-out" />
      </button>
      <button
        type="button"
        class="bg-zoom-badge"
        :aria-label="zoomPercent === 100 ? '100%, actual size' : zoomPercent + '%, zoom to 100%'"
        title="Click for 100% actual size"
        @click="emit('zoom-actual')"
      >
        {{ zoomPercent }}%
      </button>
      <button
        type="button"
        class="crop-tool"
        aria-label="Zoom in (+)"
        title="Zoom in (+)"
        @click="emit('zoom-in')"
      >
        <SiteIcon name="zoom-in" />
      </button>
      <button
        type="button"
        class="crop-tool"
        aria-label="Fit to screen (0)"
        title="Fit to screen (0)"
        @click="emit('zoom-fit')"
      >
        <SiteIcon name="fit" />
      </button>
    </div>

    <div class="bg-toolbar-group">
      <button
        type="button"
        class="crop-tool"
        aria-label="Undo (Ctrl+Z)"
        title="Undo (Ctrl/Cmd+Z)"
        :disabled="!canUndo || busy"
        @click="emit('undo')"
      >
        <SiteIcon name="undo" />
      </button>
      <button
        type="button"
        class="crop-tool"
        aria-label="Redo (Ctrl+Shift+Z)"
        title="Redo (Ctrl/Cmd+Shift+Z)"
        :disabled="!canRedo || busy"
        @click="emit('redo')"
      >
        <SiteIcon name="redo" />
      </button>
      <button
        type="button"
        class="crop-tool"
        aria-label="Reset edits"
        title="Reset edits"
        :disabled="!canReset || busy"
        @click="emit('reset-edits')"
      >
        <SiteIcon name="refresh" />
      </button>
      <button
        type="button"
        class="crop-tool"
        :class="{ active: comparing }"
        :aria-pressed="comparing"
        aria-label="Before and after comparison"
        title="Compare before and after"
        @click="emit('toggle-compare')"
      >
        <SiteIcon name="compare" />
      </button>
    </div>
  </div>
</template>
