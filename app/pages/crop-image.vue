<template>
  <ToolWorkspace slug="crop-image">
    <template #editor="{ files, consume }">
      <CropEditor :incoming="files" @consumed="consume" />
    </template>
  </ToolWorkspace>
</template>
