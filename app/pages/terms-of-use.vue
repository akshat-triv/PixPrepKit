<script setup lang="ts">
import { owner } from '~/config/owner'

usePageSeo('/terms-of-use')
const config = useRuntimeConfig()
const live = computed(() => String(config.public.indexable) === 'true')
const policyDate = computed(() => String(config.public.policyDate || ''))
</script>
<template>
  <section id="workspace" class="wrap">
    <NuxtLink to="/#tools" class="back-tools"><SiteIcon name="tiles" />All tools</NuxtLink>
    <article class="prose">
      <h1>Terms of Use</h1>
      <p v-if="!live">Preview draft for owner review before public launch. These terms do not invent a company, governing law, liability cap or guarantee.</p>
      <p v-else>Effective date: {{ policyDate }}. These terms do not invent a company, governing law, liability cap or guarantee.</p>
      <h2>Using the tools</h2>
      <p>PixPrepKit provides free browser tools for compressing, resizing, converting, cropping, combining, signing, watermarking and removing a solid background. You may use them only for images, logos and signatures you own or have permission to use. Do not use the tools to impersonate someone, fabricate authorization, or remove another person’s existing signature or watermark.</p>
      <h2>No ownership transfer</h2>
      <p>Using a tool does not transfer ownership of your files to PixPrepKit. These terms do not ask for a license beyond what is needed to run the edit in your browser.</p>
      <h2>Visual signatures</h2>
      <p>Add a visual signature only to images you are authorized to sign. A signature placed here is an image overlay. It does not verify identity, prove consent, create a cryptographic digital signature or certify a document.</p>
      <h2>Results and limits</h2>
      <p>Keep your originals and review each result before using it. Compression can miss a target size. Conversion and JPEG export can change colors or remove transparency unless you choose a fill. Background removal matches colors; it does not recognize subjects. Large files may exceed your device’s memory. The tools can be unavailable, interrupted or limited by the browser.</p>
      <h2>Acceptable use</h2>
      <p>Do not misuse the site, attempt to disrupt it, or use it for unlawful content. The tools run locally; you remain responsible for the files you choose and the copies you share.</p>
      <h2>No warranty</h2>
      <p v-if="!live">The preview is provided as available, without a promise that every export will meet a particular quality, size or legal purpose, to the extent such a disclaimer is permitted. Nothing here limits rights that cannot be limited by law.</p>
      <p v-else>The site is provided as available, without a promise that every export will meet a particular quality, size or legal purpose, to the extent such a disclaimer is permitted. Nothing here limits rights that cannot be limited by law.</p>
      <h2>Third-party notices</h2>
      <p>The site uses open-source software, including Nuxt, Vue and pdf-lib, under their respective licenses. Font and artwork notices ship with the project files.</p>
      <h2>Changes and contact</h2>
      <p v-if="!live">These terms may change. Contact {{ owner.name }} at <a :href="'mailto:' + owner.email">{{ owner.email }}</a>. The intended site address is <a :href="owner.siteUrl">pixprepkit.com</a>. An owner-approved effective date is still required before launch.</p>
      <p v-else>These terms may change. Contact {{ owner.name }} at <a :href="'mailto:' + owner.email">{{ owner.email }}</a>. The public site address is <a :href="owner.siteUrl">pixprepkit.com</a>. Effective date: {{ policyDate }}.</p>
      <p><NuxtLink to="/privacy-policy">Privacy Policy</NuxtLink></p>
    </article>
  </section>
</template>
