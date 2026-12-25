const PLACEHOLDER = /localhost|127\.0\.0\.1|example\.|placeholder|preview|changeme|yourdomain/i

function required(env, key) {
  const value = String(env[key] || '').trim()
  if (!value) throw new Error('Missing ' + key)
  return value
}

function httpsOrigin(value, env) {
  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error('NUXT_PUBLIC_SITE_URL must be an absolute HTTPS origin')
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash)
    throw new Error('NUXT_PUBLIC_SITE_URL must be an HTTPS origin without credentials or a path')
  if (PLACEHOLDER.test(url.hostname) && envFlag(env.PIX_RELEASE_QA) !== true)
    throw new Error('NUXT_PUBLIC_SITE_URL looks like a preview or placeholder host')
  return url.origin
}

function envFlag(value) {
  return value === '1' || value === 'true'
}

export function validateRelease(env) {
  if (env.NUXT_PUBLIC_INDEXABLE !== 'true' && env.NUXT_PUBLIC_INDEXABLE !== 'false')
    throw new Error('NUXT_PUBLIC_INDEXABLE must be true or false')
  if (env.NUXT_PUBLIC_ANALYTICS_ENABLED !== 'true' && env.NUXT_PUBLIC_ANALYTICS_ENABLED !== 'false')
    throw new Error('NUXT_PUBLIC_ANALYTICS_ENABLED must be true or false')
  if (env.PIX_POLICIES_APPROVED !== 'true') throw new Error('PIX_POLICIES_APPROVED must be true for release')
  httpsOrigin(required(env, 'NUXT_PUBLIC_SITE_URL'), env)
  required(env, 'NUXT_PUBLIC_OWNER_NAME')
  const email = required(env, 'NUXT_PUBLIC_CONTACT_EMAIL')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || PLACEHOLDER.test(email))
    throw new Error('NUXT_PUBLIC_CONTACT_EMAIL must be a real public address')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(required(env, 'NUXT_PUBLIC_POLICY_EFFECTIVE_DATE')))
    throw new Error('NUXT_PUBLIC_POLICY_EFFECTIVE_DATE must be YYYY-MM-DD')
  if (env.NUXT_PUBLIC_ANALYTICS_ENABLED === 'true') {
    const script = required(env, 'NUXT_PUBLIC_UMAMI_SCRIPT_URL')
    if (!script.startsWith('https://') || PLACEHOLDER.test(script)) throw new Error('Umami script URL must be HTTPS')
    required(env, 'NUXT_PUBLIC_UMAMI_WEBSITE_ID')
    required(env, 'NUXT_PUBLIC_UMAMI_ALLOWED_DOMAINS')
  }
  return true
}
