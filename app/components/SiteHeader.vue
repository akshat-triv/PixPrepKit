<script setup lang="ts">
import { tools } from '~/config/tools'
const menu = ref(false)
const dark = ref(false)
const opener = ref<HTMLButtonElement>()
const dialog = ref<HTMLDialogElement>()
const nav = ref<HTMLElement>()
function outside(event: Event) {
  if (!nav.value?.contains(event.target as Node)) menu.value = false
}
function showHelp() {
  menu.value = false
  dialog.value?.showModal()
}
function toggleTheme() {
  dark.value = !dark.value
  document.documentElement.dataset.theme = dark.value ? 'dark' : 'light'
  writePref('theme', document.documentElement.dataset.theme)
}
function escape() {
  if (menu.value) { menu.value = false; opener.value?.focus() }
}
onMounted(() => {
  dark.value = readPref('theme') === 'dark'
  document.addEventListener('click', outside)
  document.addEventListener('focusin', outside)
})
onBeforeUnmount(() => {
  document.removeEventListener('click', outside)
  document.removeEventListener('focusin', outside)
})
</script>
<template>
  <header class="site-header">
    <SiteSymbols />
    <div class="wrap topbar">
      <NuxtLink to="/" class="brand"><img src="/assets/mark.svg" alt="" width="35" height="35">PixPrepKit</NuxtLink>
      <nav ref="nav" aria-label="Main" @keydown.esc="escape">
        <button ref="opener" class="tools-opener" aria-label="Tools" :aria-expanded="menu" aria-controls="menu" @click="menu = !menu">
          <span>Tools</span><SiteIcon name="down" /><SiteIcon class="menu-icon" name="hamburger" />
        </button>
        <div id="menu" class="tool-menu" :hidden="!menu">
          <div id="menu-items"><ToolLink v-for="tool in tools" :key="tool.slug" :tool="tool" @click="menu = false" /></div>
          <button class="mobile-how" @click="showHelp">How it works</button>
        </div>
        <button class="head-how" @click="showHelp">How it works</button>
        <span class="divider" />
        <button class="icon-btn theme" :aria-label="dark ? 'Switch to light mode' : 'Switch to dark mode'" @click="toggleTheme">
          <SiteIcon :name="dark ? 'sun' : 'moon'" />
        </button>
      </nav>
    </div>
    <dialog id="help" ref="dialog" class="pix-dialog" aria-labelledby="help-title" @click.self="dialog?.close()">
      <button class="icon-btn dismiss" aria-label="Close" @click="dialog?.close()"><SiteIcon name="x" /></button>
      <div class="dialog-body">
        <h2 id="help-title">How it works</h2>
        <h3>Open an image</h3><p>Choose a JPG, PNG or WebP file, drag it onto the page, or paste it from your clipboard. Use a still image up to 25 MB.</p>
        <h3>Choose a tool</h3><p>Pick the edit you want, adjust its settings, then check the preview. You can also start with a tool and try a sample photo.</p>
        <h3>Save a copy</h3><p>Download your result before leaving the tool. Your original stays unchanged, and the image processing happens on your device.</p>
      </div>
    </dialog>
  </header>
</template>
