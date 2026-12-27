<script setup lang="ts">
import { TOOL_ICON_SIZES, type Tool } from '~/config/tools'
defineProps<{ tool: Tool }>()
</script>
<template>
  <NuxtLink :to="tool.path" class="menu-link" no-prefetch>
    <img :src="tool.image" :srcset="tool.imageSet" :sizes="TOOL_ICON_SIZES" width="28" height="28" alt="" decoding="async">{{ tool.name }}
  </NuxtLink>
</template>
