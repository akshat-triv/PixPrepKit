<script setup lang="ts">
const checked = defineModel<boolean>({ default: false })
withDefaults(defineProps<{
  name?: string
  disabled?: boolean
}>(), { name: undefined, disabled: false })
</script>
<template>
  <label class="check choice">
    <input
      v-model="checked"
      class="choice-native"
      type="checkbox"
      :name="name"
      :disabled="disabled"
    >
    <span class="choice-mark" aria-hidden="true" />
    <span class="choice-text"><slot /></span>
  </label>
</template>
