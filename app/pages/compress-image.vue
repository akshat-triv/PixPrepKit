<template>
  <ToolWorkspace slug="compress-image">
    <template #editor="{ files, consume }">
      <CompressEditor :incoming="files" @consumed="consume" />
    </template>
  </ToolWorkspace>
</template>
