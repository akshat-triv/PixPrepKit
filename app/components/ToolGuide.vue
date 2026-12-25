<script setup lang="ts">
import { pages } from '~/config/pages'

const props = defineProps<{ path: string }>()
const copy = computed(() => pages[props.path])
</script>
<template>
  <article v-if="copy?.steps" class="guide prose">
    <h2>How to use this tool</h2>
    <ol>
      <li v-for="step in copy.steps" :key="step">{{ step }}</li>
    </ol>
    <p v-if="copy.example">{{ copy.example }}</p>
    <p v-if="copy.limits">{{ copy.limits }}</p>
    <div v-if="copy.faqs?.length">
      <h2>Questions</h2>
      <div v-for="item in copy.faqs" :key="item.q">
        <h3>{{ item.q }}</h3>
        <p>{{ item.a }}</p>
      </div>
    </div>
  </article>
</template>
