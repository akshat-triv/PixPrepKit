<script setup lang="ts">
import '~/assets/watermark-fonts.scss'
</script>
<template>
  <ToolWorkspace slug="watermark-image">
    <template #editor="{ files, consume }">
      <WatermarkEditor :incoming="files" @consumed="consume" />
    </template>
  </ToolWorkspace>
</template>
