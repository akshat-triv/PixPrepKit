<script setup lang="ts">
import { publicPath } from '~/config/pages'
import { TOOL_ICON_SIZES, tools, type Tool } from '~/config/tools'
import { stage, forget } from '~/lib/handoff'
usePageSeo('/')
const view = ref<'grid' | 'list'>('grid')
const dialog = ref<HTMLDialogElement>()
const chosen = shallowRef<File[]>([])
const thumb = ref('')
let generation = 0
const { picker, picked, drag, warning, warn } = useImageInput(selectFiles, 20)
const options = computed(() => tools.filter(t => chosen.value.length <= t.maxFiles))
function resetChoice() {
  generation++
  if (thumb.value) URL.revokeObjectURL(thumb.value)
  thumb.value = ''
  chosen.value = []
}
async function selectFiles(files: File[]) {
  const id = ++generation
  try {
    const clean: File[] = []
    let skipped = 0
    for (const file of files) {
      try {
        const s = String.fromCharCode(...new Uint8Array(await file.slice(0, 12).arrayBuffer()))
        const mime = s.startsWith('\xff\xd8\xff') ? 'image/jpeg'
          : s.startsWith('\x89PNG') ? 'image/png'
            : s.startsWith('RIFF') && s.endsWith('WEBP') ? 'image/webp' : ''
        if (!mime) throw new Error('format')
        clean.push(mime === file.type ? file : new File([file], file.name, { type: mime }))
      } catch {
        skipped += 1
      }
    }
    if (generation !== id) return
    if (!clean.length) throw new Error('format')
    resetChoice()
    chosen.value = clean
    thumb.value = URL.createObjectURL(clean[0]!)
    dialog.value?.showModal()
    if (skipped) {
      warn(clean.length + (clean.length === 1 ? ' image added · ' : ' images added · ') + skipped + (skipped === 1 ? ' file skipped' : ' files skipped'))
    }
  } catch { if (generation === id) warn('Select a still JPG, PNG or WebP image.') }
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
onBeforeUnmount(resetChoice)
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
    <dialog ref="dialog" class="pix-dialog" aria-labelledby="choose-title" @close="resetChoice" @click.self="dialog?.close()">
      <button class="icon-btn dismiss" aria-label="Close" @click="dialog?.close()"><SiteIcon name="x" /></button>
      <div class="dialog-body">
        <h2 id="choose-title">Choose a tool</h2>
        <div v-if="thumb" class="picked">
          <img :src="thumb" alt=""><span>{{ chosen.length > 1 ? chosen.length + ' images' : chosen[0]?.name }}</span>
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
