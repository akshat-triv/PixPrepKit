<script setup lang="ts">
import { toolInfo } from '~/config/tool-info'
import type { ToolSlug } from '~/config/tools'

const props = defineProps<{ slug: ToolSlug }>()
const copy = computed(() => toolInfo[props.slug])
</script>
<template>
  <div v-if="copy" class="tool-info">
    <section class="tool-guidance" :aria-labelledby="'guide-' + slug">
      <h2 :id="'guide-' + slug">{{ copy.heading }}</h2>
      <div class="guide-grid" :class="copy.cards.length === 3 ? 'three' : 'two'">
        <article v-for="card in copy.cards" :key="card.title" class="guide-card">
          <SiteIcon :name="card.icon" />
          <div>
            <h3>{{ card.title }}</h3>
            <p>{{ card.body }}</p>
          </div>
        </article>
      </div>
    </section>
    <ToolFaq :items="copy.faqs" />
    <RelatedTools :slug="slug" />
  </div>
</template>
