<script setup lang="ts">
import type { Tool } from '~/config/tools'
defineProps<{ tool: Tool }>()
</script>
<template>
  <NuxtLink :to="tool.path" class="menu-link" no-prefetch>
    <img :src="tool.image" width="28" height="28" alt="" decoding="async">{{ tool.name }}
  </NuxtLink>
</template>
