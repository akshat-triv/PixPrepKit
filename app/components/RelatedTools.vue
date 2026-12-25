<script setup lang="ts">
import { relatedTools, tools, type ToolSlug } from '~/config/tools'

const props = defineProps<{ slug: ToolSlug }>()
const related = computed(() =>
  (relatedTools[props.slug] || [])
    .map(item => tools.find(tool => tool.slug === item))
    .filter((tool): tool is NonNullable<typeof tool> => Boolean(tool)),
)
</script>
<template>
  <section v-if="related.length" class="related-tools" aria-labelledby="related-title">
    <h2 id="related-title">Related tools</h2>
    <nav class="related-grid" aria-label="Related tools">
      <ToolCard v-for="tool in related" :key="tool.slug" :tool="tool" />
    </nav>
  </section>
</template>
