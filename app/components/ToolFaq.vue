<script setup lang="ts">
import { publicPath } from '~/config/pages'
import type { ToolFaqItem } from '~/config/tool-info'

defineProps<{ items: ToolFaqItem[] }>()
</script>
<template>
  <section class="tool-faq" aria-labelledby="faq-title">
    <h2 id="faq-title">Common questions</h2>
    <div class="faq-list">
      <details v-for="(item, index) in items" :key="item.q" class="faq-item">
        <summary :id="'faq-q-' + index">
          <span>{{ item.q }}</span>
          <span class="faq-toggle" aria-hidden="true"><SiteIcon name="plus" /></span>
        </summary>
        <p>
          <template v-for="(part, partIndex) in item.a" :key="partIndex">
            <NuxtLink v-if="part.href" :to="publicPath(part.href)">{{ part.text }}</NuxtLink>
            <template v-else>{{ part.text }}</template>
          </template>
        </p>
      </details>
    </div>
  </section>
</template>
