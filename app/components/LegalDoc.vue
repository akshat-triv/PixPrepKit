<script setup lang="ts">
import { publicPath } from '~/config/pages'

defineProps<{
  title: string
  updated?: string
  contents?: { id: string; label: string }[]
}>()
</script>
<template>
  <section id="workspace" class="wrap">
    <NuxtLink :to="publicPath('/#tools')" class="back-tools"><SiteIcon name="tiles" />All tools</NuxtLink>
    <article class="legal-doc">
      <h1>{{ title }}</h1>
      <p v-if="updated" class="legal-updated">Last updated: {{ updated }}</p>
      <slot name="lead" />
      <nav v-if="contents" class="legal-toc" aria-label="On this page">
        <p class="legal-toc-title">Contents</p>
        <div class="legal-toc-list">
          <a v-for="item in contents" :key="item.id" :href="'#' + item.id">{{ item.label }}</a>
        </div>
      </nav>
      <slot />
    </article>
  </section>
</template>
