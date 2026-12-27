import tools from './app/config/tools.json'
import { validateRelease } from './scripts/release-config.mjs'

const release = process.env.PIX_RELEASE === '1'
const previewGenerate = !release && process.argv.some(arg => arg === 'generate' || arg === 'build')
if (previewGenerate && ['NUXT_PUBLIC_INDEXABLE', 'NUXT_PUBLIC_ANALYTICS_ENABLED'].some(key =>
  process.env[key] && process.env[key] !== 'false'
)) throw new Error('Preview only. Implement and validate the Phase 4 release gates before enabling indexing or analytics.')
if (release) validateRelease(process.env)

const indexable = release && process.env.NUXT_PUBLIC_INDEXABLE === 'true'

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  ssr: true,
  telemetry: false,
  devtools: { enabled: false },
  modules: ['@nuxt/eslint'],
  css: ['~/assets/main.scss'],
  typescript: { strict: true },
  hooks: {
    'build:manifest'(manifest) {
      for (const chunk of Object.values(manifest)) {
        const id = `${chunk.src || ''} ${chunk.file || ''}`
        if (/png-client|png-codec|png\.worker|png-meta|vendor\/upng|oxipng|squoosh_oxipng|zip-export|onnxruntime|bg-ai|\.wasm/.test(id)) {
          chunk.prefetch = false
        }
      }
    },
  },
  experimental: {
    defaults: {
      nuxtLink: { trailingSlash: 'append' },
    },
  },
  runtimeConfig: {
    public: {
      indexable: indexable ? 'true' : 'false',
      siteUrl: release ? process.env.NUXT_PUBLIC_SITE_URL || '' : '',
      brandName: process.env.NUXT_PUBLIC_BRAND_NAME || 'PixPrepKit',
      ownerName: release ? process.env.NUXT_PUBLIC_OWNER_NAME || '' : '',
      contactEmail: release ? process.env.NUXT_PUBLIC_CONTACT_EMAIL || '' : '',
      policyDate: release ? process.env.NUXT_PUBLIC_POLICY_EFFECTIVE_DATE || '' : '',
      analyticsEnabled: release && process.env.NUXT_PUBLIC_ANALYTICS_ENABLED === 'true' ? 'true' : 'false',
      umamiScriptUrl: release ? process.env.NUXT_PUBLIC_UMAMI_SCRIPT_URL || '' : '',
      umamiWebsiteId: release ? process.env.NUXT_PUBLIC_UMAMI_WEBSITE_ID || '' : '',
      umamiHostUrl: release ? process.env.NUXT_PUBLIC_UMAMI_HOST_URL || '' : '',
      umamiAllowedDomains: release ? process.env.NUXT_PUBLIC_UMAMI_ALLOWED_DOMAINS || '' : '',
    }
  },
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      meta: [
        { name: 'robots', content: indexable ? 'index,follow' : 'noindex,nofollow' },
        { name: 'theme-color', content: '#fbfbfa' },
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
        { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-32x32.png' },
        { rel: 'icon', type: 'image/png', sizes: '16x16', href: '/favicon-16x16.png' },
        { rel: 'shortcut icon', href: '/favicon.ico' },
        { rel: 'apple-touch-icon', sizes: '180x180', href: '/apple-touch-icon.png' },
        { rel: 'preload', href: '/assets/DM-Bold.woff', as: 'font', type: 'font/woff', crossorigin: 'anonymous' }
      ],
      script: [{ innerHTML: "try{if(localStorage['pix-theme']==='dark')document.documentElement.dataset.theme='dark'}catch{}" }]
    }
  },
  nitro: { prerender: {
    crawlLinks: true, failOnError: true,
    routes: ['/', ...tools.map(t => '/' + t.slug), '/about', '/privacy-policy', '/terms-of-use']
  } }
})
