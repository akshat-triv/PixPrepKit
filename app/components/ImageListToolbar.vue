<script setup lang="ts">
withDefaults(
  defineProps<{
    summary?: string
    summaryId?: string
    showReset?: boolean
  }>(),
  {
    summary: '',
    summaryId: 'file-summary',
    showReset: true,
  },
)
const emit = defineEmits<{ reset: [] }>()
</script>
<template>
  <div class="action-row image-list-toolbar">
    <span :id="summaryId" class="soft">{{ summary }}</span>
    <div class="queue-actions">
      <slot name="actions" />
      <slot />
      <button
        v-if="showReset"
        id="reset"
        class="text-btn"
        type="button"
        @click="emit('reset')"
      >
        Start over
      </button>
    </div>
  </div>
</template>
