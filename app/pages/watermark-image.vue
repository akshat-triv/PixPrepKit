<template>
  <ToolWorkspace slug="watermark-image">
    <template #editor="{ files, consume }">
      <WatermarkEditor :incoming="files" @consumed="consume" />
    </template>
  </ToolWorkspace>
</template>
