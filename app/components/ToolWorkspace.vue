<script setup lang="ts">
import { relatedTools, tools } from '~/config/tools'
import { take } from '~/lib/handoff'

const props = defineProps<{ slug: string }>()
const tool = tools.find(t => t.slug === props.slug)!
const related = computed(() =>
  (relatedTools[tool.slug] || []).map(slug => tools.find(item => item.slug === slug)!).filter(Boolean),
)
const incoming = shallowRef<File[]>([])
const { picker, picked, drag, warning, warn } = useImageInput(files => {
  incoming.value = files
}, tool.maxFiles)
provide('toolWarn', warn)
usePageSeo(tool.path)
function handlePick(event: MouseEvent) {
  if ((event.target as Element).closest('[data-pick]')) picker.value?.click()
}
function consume() {
  incoming.value = []
}
onMounted(() => {
  incoming.value = take(tool.slug)
})
onBeforeUnmount(() => {
  incoming.value = []
})
</script>
<template>
  <section id="workspace" class="wrap">
    <NuxtLink class="back-tools" to="/#tools"><SiteIcon name="tiles" />All tools</NuxtLink>
    <div class="tool-head">
      <img width="58" height="58" :src="tool.image" alt="">
      <h1>{{ tool.name }}</h1>
      <p>{{ tool.description }}</p>
    </div>
    <div id="edit" @click="handlePick">
      <slot name="editor" :files="incoming" :warn="warn" :consume="consume" />
    </div>
    <input
      ref="picker"
      type="file"
      :multiple="tool.maxFiles > 1"
      accept="image/jpeg,image/png,image/webp"
      hidden
      @change="picked"
    >
    <div v-if="drag" id="drop"><SiteIcon name="upload" />Drop images here</div>
    <div v-if="warning" id="notice" role="alert">{{ warning }}</div>
    <nav class="related" aria-label="Related tools">
      <NuxtLink v-for="item in related" :key="item.slug" :to="item.path">{{ item.name }}</NuxtLink>
    </nav>
    <p class="soft">Image processing stays on this device. Opening the page still sends a normal web request to the host.</p>
    <ToolGuide :path="tool.path" />
  </section>
</template>
