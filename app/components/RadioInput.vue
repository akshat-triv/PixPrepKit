<script setup lang="ts" generic="T extends string | number | boolean">
const selected = defineModel<T>({ required: true })
defineProps<{
  name: string
  value: T
  disabled?: boolean
}>()
</script>
<template>
  <label class="check choice choice-round">
    <input
      v-model="selected"
      class="choice-native"
      type="radio"
      :name="name"
      :value="value"
      :disabled="disabled"
    >
    <span class="choice-mark" aria-hidden="true" />
    <span class="choice-text"><slot /></span>
  </label>
</template>
