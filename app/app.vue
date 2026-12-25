<script setup lang="ts">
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
        <NuxtLink to="/privacy-policy">Privacy Policy</NuxtLink>
        <NuxtLink to="/terms-of-use">Terms of Use</NuxtLink>
      </div>
    </footer>
  </div>
</template>
