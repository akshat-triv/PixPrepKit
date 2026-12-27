<script setup lang="ts">
defineProps<{
  multiple?: boolean
  loaded: boolean
  summary?: string
  status?: string
  statusError?: boolean
  busy?: boolean
  downloadDisabled?: boolean
  primaryLabel?: string
  cancelable?: boolean
  emptyHint?: string
}>()
const emit = defineEmits<{ sample: []; reset: []; submit: []; cancel: [] }>()
const form = ref<HTMLFormElement>()
const pickButton = ref<HTMLButtonElement>()

function paintRange(input: HTMLInputElement) {
  const min = Number(input.min || 0)
  const max = Number(input.max || 100)
  const span = max - min
  const ratio = span === 0 ? 0 : (Number(input.value) - min) / span
  input.style.setProperty('--range-progress', Math.min(100, Math.max(0, ratio * 100)) + '%')
}

function paintRanges() {
  form.value?.querySelectorAll<HTMLInputElement>('input[type=range]').forEach(paintRange)
}

/**
 * Focuses the visible picker once the empty state has rendered. Does nothing if an image is open by then.
 * The browser only scrolls when the shorter page would leave the picker out of view.
 */
async function focusPicker() {
  await nextTick()
  pickButton.value?.focus()
}

defineExpose({ focusPicker })

onMounted(paintRanges)
onUpdated(paintRanges)
</script>
<template>
  <div v-if="!loaded" class="empty">
    <div class="empty-content">
      <button ref="pickButton" class="primary" data-pick="tool">
        <SiteIcon name="upload" />Open image{{ multiple ? 's' : '' }}
      </button>
      <p class="soft">
        {{ emptyHint || ('Or drop ' + (multiple ? 'images' : 'an image') + ' here. Choose still JPG, PNG or WebP files up to 25 MB each.') }}
      </p>
      <button id="try" class="text-btn" type="button" @click="emit('sample')">
        Try {{ multiple ? 'sample images' : 'a sample image' }}
      </button>
    </div>
  </div>
  <div v-else class="edit-layout">
    <div class="work-card">
      <div class="preview">
        <slot name="preview">
          <canvas id="preview" class="checker" aria-label="Image preview" />
        </slot>
      </div>
      <ImageListToolbar :summary="summary" @reset="emit('reset')">
        <template #actions>
          <slot name="queue-actions" />
        </template>
      </ImageListToolbar>
      <div id="queue">
        <slot name="queue" />
      </div>
    </div>
    <form ref="form" class="controls" @submit.prevent="emit('submit')" @input="paintRanges">
      <slot />
      <button
        v-if="cancelable && busy"
        class="secondary"
        type="button"
        @click="emit('cancel')"
      >
        Cancel
      </button>
      <button class="primary" type="submit" :disabled="busy || downloadDisabled">{{ primaryLabel || 'Download' }}</button>
      <div id="status" role="status" :class="{ error: statusError }">{{ status }}</div>
    </form>
  </div>
  <p class="local-note"><SiteIcon name="shield" />Your images stay on this device.</p>
</template>
