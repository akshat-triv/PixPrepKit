<template>
  <ToolWorkspace slug="image-to-pdf">
    <template #editor="{ files, consume }">
      <PdfEditor :incoming="files" @consumed="consume" />
    </template>
  </ToolWorkspace>
</template>
