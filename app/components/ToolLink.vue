<script setup lang="ts">
import type { Tool } from '~/config/tools'
defineProps<{ tool: Tool }>()
</script>
<template>
  <NuxtLink :to="tool.path" class="menu-link" no-prefetch>
    <img :src="tool.image" alt="">{{ tool.name }}
  </NuxtLink>
</template>
