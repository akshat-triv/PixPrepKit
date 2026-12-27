<script setup lang="ts">
import { publicPath } from '~/config/pages'
import { TOOL_ICON_SIZES, tools, type Tool } from '~/config/tools'
import { stage, forget } from '~/lib/handoff'
import { IMAGE_COPY, rejectionMessage } from '~/lib/image-copy'
import { limits } from '~/lib/image-math'
usePageSeo('/')
const view = ref<'grid' | 'list'>('grid')
const dialog = ref<HTMLDialogElement>()
const chosen = shallowRef<File[]>([])
const thumb = ref('')
const skipped = shallowRef<{ file: File; error: string }[]>([])
let generation = 0
const { picker, picked, drag, warning, warn } = useImageInput(selectFiles, limits.batch)
const options = computed(() => tools.filter(t => chosen.value.length <= t.maxFiles))
function resetChoice() {
  if (thumb.value) URL.revokeObjectURL(thumb.value)
  thumb.value = ''
  chosen.value = []
  skipped.value = []
}
// The close event arrives late, so it must not clear files chosen since the dialog closed.
function closed() {
  if (!dialog.value?.open) resetChoice()
}
async function selectFiles(files: File[]) {
  const id = ++generation
  const clean: File[] = []
  const rejected: { file: File; error: string }[] = []
  try {
    // Loaded on demand: the checks are the ones every tool uses, without decoding pixels here.
    const { publicMessage, validateInput } = await import('~/lib/image-io')
    for (const file of files) {
      try {
        const { mime } = await validateInput(file)
        clean.push(mime === file.type ? file : new File([file], file.name, { type: mime }))
      } catch (error) {
        rejected.push({ file, error: publicMessage(error) })
      }
      if (generation !== id) return
    }
  } catch {
    if (generation === id) warn('The image checks could not load. Check your connection and try again.')
    return
  }
  if (!clean.length) return warn(rejectionMessage(rejected))
  if (clean.reduce((total, file) => total + file.size, 0) > limits.batchBytes) return warn(IMAGE_COPY.batchSize)
  resetChoice()
  chosen.value = clean
  skipped.value = rejected
  thumb.value = URL.createObjectURL(clean[0]!)
  dialog.value?.showModal()
}
async function choose(tool: Tool) {
  stage(tool.slug, chosen.value)
  dialog.value?.close()
  try { await navigateTo(publicPath(tool.path)) }
  catch { forget(); warn('Unable to open the tool. Please retry.') }
}
function setView(mode: 'grid' | 'list') {
  view.value = mode
  writePref('view', mode)
}
onMounted(() => {
  forget()
  if (readPref('view') === 'list') view.value = 'list'
})
onBeforeUnmount(() => {
  generation++
  resetChoice()
})
</script>
<template>
  <div id="home">
    <PhotoHero @open="picker?.click()" />
    <section id="tools" class="wrap directory" aria-labelledby="tools-title">
      <div class="section-head">
        <h2 id="tools-title">All tools</h2>
        <div role="group" aria-label="Display tools" class="view-switch">
          <button class="icon-btn" :aria-pressed="view === 'grid'" aria-label="Grid view" title="Grid view" @click="setView('grid')"><SiteIcon name="tiles" /></button>
          <button class="icon-btn" :aria-pressed="view === 'list'" aria-label="List view" title="List view" @click="setView('list')"><SiteIcon name="rows" /></button>
        </div>
      </div>
      <div class="tool-grid" :class="{ list: view === 'list' }">
        <ToolCard v-for="tool in tools" :key="tool.slug" :tool="tool" />
      </div>
    </section>
    <input ref="picker" type="file" multiple accept="image/jpeg,image/png,image/webp" hidden @change="picked">
    <div v-if="drag" id="drop"><SiteIcon name="upload" />Drop images here</div>
    <div v-if="warning" id="notice" role="alert">{{ warning }}</div>
    <dialog ref="dialog" class="pix-dialog" aria-labelledby="choose-title" @close="closed" @click.self="dialog?.close()">
      <button class="icon-btn dismiss" aria-label="Close" @click="dialog?.close()"><SiteIcon name="x" /></button>
      <div class="dialog-body">
        <h2 id="choose-title">Choose a tool</h2>
        <div v-if="thumb" class="picked">
          <img :src="thumb" alt=""><span>{{ chosen.length > 1 ? chosen.length + ' images' : chosen[0]?.name }}</span>
        </div>
        <div v-if="skipped.length" class="skip-summary" role="status">
          <p>{{ chosen.length + (chosen.length === 1 ? ' image added · ' : ' images added · ') + skipped.length + (skipped.length === 1 ? ' file skipped' : ' files skipped') }}</p>
          <ul>
            <li v-for="(item, index) in skipped" :key="index">{{ item.file.name }} — {{ item.error }}</li>
          </ul>
        </div>
        <div class="choices">
          <button v-for="tool in options" :key="tool.slug" class="menu-link" @click="choose(tool)">
            <img :src="tool.image" :srcset="tool.imageSet" :sizes="TOOL_ICON_SIZES" width="28" height="28" alt="" decoding="async">{{ tool.name }}
          </button>
        </div>
      </div>
    </dialog>
  </div>
</template>
