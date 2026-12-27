<script setup lang="ts">
import { decorSet } from '~/config/tools'

const emit = defineEmits<{ open: [] }>()
const solid = ref(false)
const print = ref<HTMLElement>()
const xy = shallowRef<readonly [number, number]>([0, 0])
const photo = ref(0)
const order = [0, 2, 1, 3]
/** Rendered width of the photos and the citrus, from the .art sizes in main.scss. */
const SIZES = '(max-width: 600px) 13vw, (max-width: 1000px) 14.5vw, min(14vw, 190px)'
const WIDTHS = [160, 288, 400]
const citrusSet = decorSet('mandarin', WIDTHS, 600)
const photos = computed(() => [0, 1].map((shift) => {
  const name = 'print-' + order[(photo.value + shift) % order.length]
  return { src: '/assets/' + name + '.webp', srcset: decorSet(name, WIDTHS, 621) }
}))
function reduced() { return matchMedia('(prefers-reduced-motion: reduce)').matches }
function offset(x: number, y: number) { xy.value = [x * 12, y * 11] }
function motion(direction: number) {
  return { '--mx': xy.value[0] * direction + 'px', '--my': xy.value[1] * direction + 'px' }
}
function move(event: PointerEvent) {
  if (reduced() || event.pointerType !== 'mouse') return
  const r = (event.currentTarget as HTMLElement).getBoundingClientRect()
  offset((event.clientX-r.left)/r.width-.5,(event.clientY-r.top)/r.height-.5)
}
function nextPhoto() {
  photo.value++
  if (!reduced()) print.value?.animate([
    { opacity: 0.1, translate: '15% -5%', rotate: '20deg' },
    { opacity: 1, translate: '0 0', rotate: '0deg' }
  ], { duration: 330, easing: 'ease-out' })
}
</script>
<template>
  <section class="hero" aria-labelledby="heading" @pointermove="move" @pointerleave="offset(0, 0)">
   <div class="art left">
    <div class="art-motion" :style="motion(1)">
     <svg class="rays" viewBox="0 0 60 61" fill="none" aria-hidden="true"><path d="M12 9Q18 16 28 27M42 2L43 19M2 39L20 42" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></svg>
     <button class="stack" aria-label="Show next sample photo" title="Show next photo" @click="nextPhoto">
      <span class="print back"><img v-bind="photos[1]" :sizes="SIZES" width="621" height="621" alt="" decoding="async" draggable="false"></span>
      <span ref="print" class="print front"><img v-bind="photos[0]" :sizes="SIZES" width="621" height="621" alt="" decoding="async" draggable="false"></span>
     </button>
    </div>
   </div>
   <div class="hero-copy">
    <h1 id="heading">Image tools,<br>made simple<span>.</span></h1>
    <p>Free, fast, and private. Right in your browser.</p>
    <div class="start">
      <button class="primary" @click="emit('open')"><svg class="i"><use href="#upload"/></svg>Open image</button>
      <span>or drop it here</span>
    </div>
   </div>
   <div class="art right">
    <div class="art-motion" :style="motion(-1)">
     <button class="citrus" aria-label="Toggle the sample image background" title="Toggle background" :aria-pressed="solid" @click="solid = !solid">
      <span class="picture checker"><img src="/assets/mandarin.webp" :srcset="citrusSet" :sizes="SIZES" width="600" height="600" alt="" decoding="async" draggable="false"></span>
      <span class="handle" /><span class="handle" /><span class="handle" /><span class="handle" />
      <svg class="pointer" viewBox="0 0 48 50" aria-hidden="true"><path d="M6 3Q3 2 4 6l9 36c.6 2.5 3.4 2.7 4.6.4l7.7-15.8 15.9-4.4c2.8-.7 2.9-3 .4-4.1Z" stroke="white" stroke-width="3.2" stroke-linejoin="round" fill="#151515"/></svg>
     </button>
    </div>
   </div>
  </section>
</template>
