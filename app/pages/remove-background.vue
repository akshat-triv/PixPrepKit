<template>
  <ToolWorkspace slug="remove-background">
    <template #editor="{ files, consume }">
      <BackgroundEditor :incoming="files" @consumed="consume" />
    </template>
  </ToolWorkspace>
</template>
