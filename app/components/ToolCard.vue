<script setup lang="ts">
import type { Tool } from '~/config/tools'

defineProps<{ tool: Tool }>()
</script>
<template>
  <NuxtLink class="tool" :to="tool.path" no-prefetch>
    <img :src="tool.image" width="50" height="50" alt="" decoding="async">
    <div><h3>{{ tool.name }}</h3><p>{{ tool.description }}</p></div>
  </NuxtLink>
</template>
