<script setup lang="ts">
defineProps<{ error: { statusCode?: number } }>()
useSeoMeta({ title: 'Page unavailable — PixPrepKit', robots: 'noindex,nofollow' })
onMounted(() => {
  document.documentElement.dataset.app = 'ready'
})
</script>
<template>
  <main class="wrap prose">
    <h1>{{ error.statusCode === 404 ? 'Page not found' : 'Page unavailable' }}</h1>
    <p><a class="text-btn" href="/">Return to PixPrepKit</a></p>
  </main>
</template>
