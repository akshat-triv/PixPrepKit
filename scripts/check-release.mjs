import { readFileSync, existsSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { validateRelease } from './release-config.mjs'

validateRelease(process.env)
const tools = JSON.parse(readFileSync('app/config/tools.json', 'utf8'))
const routes = ['', ...tools.map((tool) => tool.slug), 'about', 'privacy-policy', 'terms-of-use']
const origin = new URL(process.env.NUXT_PUBLIC_SITE_URL).origin
const root = '.output/public/'
assert.equal(routes.length, 12)
const canonicalFor = (slug) => origin + (slug ? '/' + slug + '/' : '/')
for (const slug of routes) {
  const html = readFileSync(root + (slug ? slug + '/' : '') + 'index.html', 'utf8')
  assert.equal((html.match(/<h1\b/g) || []).length, 1, slug + ' H1')
  assert.match(html, new RegExp('rel="canonical" href="' + canonicalFor(slug).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"'))
  assert.match(html, new RegExp('property="og:url" content="' + canonicalFor(slug).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"'))
  const isTool = tools.some((tool) => tool.slug === slug)
  const expectedOg = origin + (isTool ? '/og/' + slug + '.png' : '/og.png')
  assert.match(html, new RegExp('property="og:image" content="' + expectedOg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"'))
  assert.match(html, new RegExp('name="twitter:image" content="' + expectedOg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"'))
  assert.match(html, /application\/ld\+json/)
  const jsonLd = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1]
  assert(jsonLd, slug + ' JSON-LD')
  const data = JSON.parse(jsonLd)
  if (slug === 'about') {
    const page = data['@graph'].find((node) => node['@type'] === 'AboutPage')
    const person = data['@graph'].find((node) => node['@type'] === 'Person')
    assert.equal(page.url, canonicalFor(slug))
    assert.equal(page.author['@id'], person['@id'])
    assert.equal(person.url, 'https://akshattrivedi.dev/')
  }
  const urls = []
  const walk = (value) => {
    if (!value || typeof value !== 'object') return
    if (typeof value.url === 'string') urls.push(value.url)
    for (const item of Object.values(value)) walk(item)
  }
  walk(data)
  for (const url of urls) {
    if (!url.startsWith(origin)) continue
    const path = url.slice(origin.length) || '/'
    if (path.includes('#') || /\.[a-z0-9]+$/i.test(path)) continue
    assert.equal(path === '/' || path.endsWith('/'), true, slug + ' JSON-LD url ' + url)
  }
  assert.match(html, /index,follow/)
  assert.doesNotMatch(html, /noindex/)
}
assert(existsSync(root + 'sitemap.xml'))
assert(existsSync(root + 'robots.txt'))
assert(existsSync(root + 'og.png'))
for (const tool of tools) assert(existsSync(root + 'og/' + tool.slug + '.png'))
assert(existsSync(root + 'assets/og.png'))
const sitemap = readFileSync(root + 'sitemap.xml', 'utf8')
assert.equal((sitemap.match(/<loc>/g) || []).length, 12)
for (const [, loc] of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
  assert.equal(loc.endsWith('/'), true, loc)
}
assert.match(sitemap, new RegExp('<loc>' + origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/</loc>'))
for (const slug of routes.filter(Boolean)) {
  assert.match(sitemap, new RegExp('<loc>' + origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/' + slug + '/</loc>'))
}
assert.doesNotMatch(sitemap, /404|preview|localhost/)
console.log('Verified release metadata, canonical URLs, sitemap and robots.')
