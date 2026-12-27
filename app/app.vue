<script setup lang="ts">
import { publicPath } from '~/config/pages'

onMounted(() => {
  document.documentElement.dataset.app = 'ready'
})
</script>
<template>
  <div class="site-frame">
    <SiteHeader />
    <main><NuxtPage /></main>
    <footer class="wrap">
      <p>© 2026 PixPrepKit</p>
      <div class="legal">
        <NuxtLink :to="publicPath('/about')">About</NuxtLink>
        <NuxtLink :to="publicPath('/privacy-policy')">Privacy Policy</NuxtLink>
        <NuxtLink :to="publicPath('/terms-of-use')">Terms of Use</NuxtLink>
      </div>
    </footer>
  </div>
</template>
