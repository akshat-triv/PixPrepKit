<script setup lang="ts">
import { publicPath } from '~/config/pages'
import { tools, type ToolSlug } from '~/config/tools'
import { toolInfo } from '~/config/tool-info'
import { take } from '~/lib/handoff'

const props = defineProps<{ slug: ToolSlug }>()
const tool = tools.find(t => t.slug === props.slug)!
const copy = toolInfo[tool.slug]!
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
    <NuxtLink class="back-tools" :to="publicPath('/#tools')"><SiteIcon name="tiles" />All tools</NuxtLink>
    <div class="tool-head">
      <img width="58" height="58" :src="tool.image" :srcset="tool.imageSet" sizes="58px" alt="">
      <h1>{{ tool.name }}</h1>
      <p>{{ copy.description }}</p>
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
    <ToolGuide :slug="tool.slug" />
  </section>
</template>
