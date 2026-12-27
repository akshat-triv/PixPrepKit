export const TOOL_IDS = [
  'compress-image',
  'resize-image',
  'convert-image',
  'crop-image',
  'image-to-pdf',
  'combine-images',
  'watermark-image',
  'remove-background',
] as const

export const ROUTES = ['/', ...TOOL_IDS.map((id) => '/' + id), '/about', '/privacy-policy', '/terms-of-use'] as const

export type ToolId = (typeof TOOL_IDS)[number]
export type Outcome = 'success' | 'partial' | 'failure' | 'cancelled'
export type DownloadFormat = 'jpeg' | 'png' | 'webp' | 'pdf' | 'zip' | 'original'

const OPT_OUT = 'pix-analytics'

export function readOptOut() {
  try {
    return localStorage.getItem(OPT_OUT) === 'off'
  } catch {
    return false
  }
}

export function writeOptOut(off: boolean) {
  try {
    if (off) localStorage.setItem(OPT_OUT, 'off')
    else localStorage.removeItem(OPT_OUT)
  } catch {
    /* preference storage is optional */
  }
}

export function currentTool(path = typeof location === 'undefined' ? '' : location.pathname): ToolId | undefined {
  const slug = path.replace(/\/$/, '').slice(1)
  return TOOL_IDS.find((id) => id === slug)
}

export function allowedPath(path: string) {
  const clean = path.split('?')[0]!.split('#')[0]!.replace(/\/$/, '') || '/'
  return (ROUTES as readonly string[]).includes(clean) ? clean : undefined
}

export function sanitizeEvent(name: string, data: Record<string, string> = {}) {
  const tool = data.tool_id
  if (!tool || !TOOL_IDS.includes(tool as ToolId)) return undefined
  if (name === 'tool_processing_started' && Object.keys(data).length === 1)
    return { name, data: { tool_id: tool } }
  if (
    name === 'tool_processing_completed' &&
    ['success', 'partial', 'failure', 'cancelled'].includes(data.outcome || '') &&
    Object.keys(data).length === 2
  )
    return { name, data: { tool_id: tool, outcome: data.outcome! } }
  if (
    name === 'tool_download_clicked' &&
    ['jpeg', 'png', 'webp', 'pdf', 'zip', 'original'].includes(data.format || '') &&
    Object.keys(data).length === 2
  )
    return { name, data: { tool_id: tool, format: data.format! } }
  return undefined
}

export function analyticsAllowed(input: {
  enabled: boolean
  hostname: string
  allowed: string[]
  dnt?: string | null
  gpc?: boolean
  optOut?: boolean
}) {
  if (!input.enabled || input.optOut || input.dnt === '1' || input.gpc) return false
  return input.allowed.includes(input.hostname)
}

export function readPrivacySignals() {
  if (typeof navigator === 'undefined') return { dnt: false, gpc: false }
  return {
    dnt: navigator.doNotTrack === '1',
    gpc: Boolean((navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl),
  }
}

const TRACKER_KEYS = ['website', 'screen', 'language', 'title', 'hostname', 'url', 'referrer', 'name', 'data'] as const

function originOnly(value: string) {
  try {
    return new URL(value).origin
  } catch {
    return ''
  }
}

function pathOnly(value: string) {
  try {
    return allowedPath(new URL(value, 'https://pixprepkit.invalid').pathname)
  } catch {
    return allowedPath(value)
  }
}

export function sanitizeTrackerPayload(type: string, payload: Record<string, unknown>) {
  if (type !== 'event' || !payload || typeof payload !== 'object') return false
  const cleanPath = typeof payload.url === 'string' ? pathOnly(payload.url) : undefined
  if (!cleanPath) return false
  const next: Record<string, unknown> = {}
  for (const key of TRACKER_KEYS) {
    if (key in payload) next[key] = payload[key]
  }
  next.url = cleanPath
  if (typeof payload.referrer === 'string' && payload.referrer) next.referrer = originOnly(payload.referrer)
  if (payload.name) {
    if (typeof payload.name !== 'string') return false
    const data =
      payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)
        ? (payload.data as Record<string, string>)
        : {}
    const clean = sanitizeEvent(payload.name, data)
    if (!clean) return false
    next.name = clean.name
    next.data = clean.data
  } else if (payload.data) {
    return false
  }
  return next
}
