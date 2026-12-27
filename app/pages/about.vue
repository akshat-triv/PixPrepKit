<script setup lang="ts">
import { publicPath } from '~/config/pages'
import { owner } from '~/config/owner'
import { tools } from '~/config/tools'

usePageSeo('/about')

const capabilities: Record<string, string> = {
  'compress-image': 'reduce the file size of your images.',
  'resize-image': 'change dimensions by pixels or percentage.',
  'convert-image': 'switch between JPG, PNG and WebP.',
  'crop-image': 'crop, rotate and flip a photo.',
  'image-to-pdf': 'turn one or more images into a PDF.',
  'combine-images': 'join several images into one.',
  'watermark-image': 'add a signature, text or an image watermark.',
  'remove-background': 'use on-device AI or manual editing tools.',
}
</script>
<template>
  <LegalDoc title="About PixPrepKit">
    <p>PixPrepKit is a collection of free online image tools designed to make everyday image editing simple, fast and private.</p>
    <p>Whether you need to compress an image for an online application, resize a photograph, combine several photos or remove a background, you can do it directly in your browser, without installing software or creating an account.</p>

    <h2>Why I built PixPrepKit</h2>
    <p>Simple image edits shouldn’t require complicated software, a lengthy sign-up or uploading personal photographs to a remote server.</p>
    <p>I built PixPrepKit to bring commonly used image tools together in one place, with a consistent experience across all of them. Open an image, make the changes you need, preview the result and download it.</p>
    <p>I also wanted to explore how much image processing modern browsers can handle while keeping the tools accessible to anyone.</p>

    <h2>Your images stay on your device</h2>
    <p>Privacy is one of the core principles behind PixPrepKit. Your images, signatures and other editing content are processed locally in your browser and are not uploaded to PixPrepKit’s servers.</p>
    <p>Even automatic background removal runs on your device, using an AI model and WebAssembly. Your browser downloads the model files when they are needed, and the image itself never leaves your device.</p>
    <p>The <NuxtLink :to="publicPath('/privacy-policy')">Privacy Policy</NuxtLink> explains how PixPrepKit handles information, local preferences and website analytics. The <NuxtLink :to="publicPath('/terms-of-use')">Terms of Use</NuxtLink> cover using the tools.</p>

    <h2>What you can do with PixPrepKit</h2>
    <ul>
      <li v-for="tool in tools" :key="tool.slug"><NuxtLink :to="tool.path">{{ tool.name }}</NuxtLink>: {{ capabilities[tool.slug] }}</li>
    </ul>
    <p><NuxtLink :to="publicPath('/#tools')">Explore all tools</NuxtLink> and try them directly in your browser.</p>

    <h2>Who’s behind PixPrepKit?</h2>
    <p>Hi, I’m {{ owner.name }}, a software engineer and the creator of PixPrepKit. I independently develop and maintain this website, from building new tools to fixing bugs and keeping everything running smoothly.</p>
    <p>It’s a personal project that brings together my interest in software engineering, browser technologies and useful applications that solve everyday problems.</p>
    <p>You can find my other projects and technical articles on my personal website, <a :href="owner.portfolioUrl" rel="noopener noreferrer">akshattrivedi.dev</a>.</p>

    <h2>Contribute or share your feedback</h2>
    <p>Suggestions from people who use PixPrepKit are always welcome. To contribute or look through the code, visit the <a :href="owner.repositoryUrl" rel="noopener noreferrer">PixPrepKit GitHub repository</a>. If you’ve found a bug or have an idea for a feature or a new tool, you can <a :href="owner.repositoryUrl + '/issues'" rel="noopener noreferrer">open an issue on GitHub</a>.</p>
    <p>When reporting a problem, please include the tool you were using, your browser, your device and the steps needed to reproduce it. Issues are public, so please leave out sensitive personal information, private photographs and confidential documents.</p>

    <h2>Get in touch</h2>
    <p>For general enquiries, feedback, collaboration or privacy-related questions, email me at <a :href="'mailto:' + owner.email">{{ owner.email }}</a>.</p>
  </LegalDoc>
</template>
