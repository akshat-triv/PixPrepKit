import {
  allowedPath,
  analyticsAllowed,
  currentTool,
  readOptOut,
  sanitizeEvent,
  sanitizeTrackerPayload,
  type DownloadFormat,
  type Outcome,
} from '~/lib/analytics'

declare global {
  interface Window {
    umami?: { track: (name?: string, data?: Record<string, string | undefined>) => void }
    umamiConfig?: {
      websiteId: string
      hostUrl: string
      autoTrack: boolean
      domains: string
      excludeSearch: boolean
      excludeHash: boolean
      doNotTrack: boolean
      beforeSend: (type: string, payload: Record<string, unknown>) => Record<string, unknown> | false
    }
  }
}

export default defineNuxtPlugin(() => {
  const config = useRuntimeConfig()
  const enabled = String(config.public.analyticsEnabled) === 'true'
  const allowed = String(config.public.umamiAllowedDomains || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
  const scriptUrl = String(config.public.umamiScriptUrl || '')
  const websiteId = String(config.public.umamiWebsiteId || '')
  const hostUrl = String(config.public.umamiHostUrl || '')
  let lastPath = ''
  let loaded = false

  function gate() {
    return analyticsAllowed({
      enabled,
      hostname: location.hostname,
      allowed,
      dnt: navigator.doNotTrack,
      gpc: Boolean((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl),
      optOut: readOptOut(),
    })
  }

  function sendPage(path: string) {
    const clean = allowedPath(path)
    if (!clean || clean === lastPath || !gate() || !window.umami) return
    lastPath = clean
    window.umami.track()
  }

  function sendEvent(name: string, data: Record<string, string>) {
    const clean = sanitizeEvent(name, data)
    if (!clean || !gate() || !window.umami) return
    window.umami.track(clean.name, clean.data)
  }

  function load() {
    if (loaded || !gate() || !scriptUrl.startsWith('https://') || !hostUrl.startsWith('https://') || !websiteId) return
    loaded = true
    window.umamiConfig = {
      websiteId,
      hostUrl,
      autoTrack: false,
      domains: allowed.join(','),
      excludeSearch: true,
      excludeHash: true,
      doNotTrack: true,
      beforeSend: (type, payload) => sanitizeTrackerPayload(type, payload),
    }
    const script = document.createElement('script')
    script.src = scriptUrl
    script.defer = true
    script.dataset.websiteId = websiteId
    script.dataset.hostUrl = hostUrl
    script.dataset.autoTrack = 'false'
    script.dataset.domains = allowed.join(',')
    script.dataset.excludeSearch = 'true'
    script.dataset.excludeHash = 'true'
    script.dataset.doNotTrack = 'true'
    script.onload = () => sendPage(location.pathname)
    script.onerror = () => {
      loaded = false
    }
    document.head.appendChild(script)
  }

  const router = useRouter()
  router.afterEach((to) => {
    load()
    sendPage(to.path)
  })
  load()

  return {
    provide: {
      analytics: {
        started() {
          const tool = currentTool()
          if (tool) sendEvent('tool_processing_started', { tool_id: tool })
        },
        completed(outcome: Outcome) {
          const tool = currentTool()
          if (tool) sendEvent('tool_processing_completed', { tool_id: tool, outcome })
        },
        download(format: DownloadFormat) {
          const tool = currentTool()
          if (tool) sendEvent('tool_download_clicked', { tool_id: tool, format })
        },
      },
    },
  }
})
