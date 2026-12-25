<template>
  <ToolWorkspace slug="combine-images">
    <template #editor="{ files, consume }">
      <CombineEditor :incoming="files" @consumed="consume" />
    </template>
  </ToolWorkspace>
</template>
