<template>
  <ToolWorkspace slug="resize-image">
    <template #editor="{ files, consume }">
      <ResizeEditor :incoming="files" @consumed="consume" />
    </template>
  </ToolWorkspace>
</template>
