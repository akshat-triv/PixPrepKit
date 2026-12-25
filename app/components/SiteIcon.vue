<script setup lang="ts">
defineProps<{ name: string }>()
</script>
<template>
  <svg class="i" aria-hidden="true"><use :href="'#' + name" /></svg>
</template>
