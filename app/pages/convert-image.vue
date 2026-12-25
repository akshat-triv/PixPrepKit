<template>
  <ToolWorkspace slug="convert-image">
    <template #editor="{ files, consume }">
      <ConvertEditor :incoming="files" @consumed="consume" />
    </template>
  </ToolWorkspace>
</template>
