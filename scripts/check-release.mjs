import { readFileSync, existsSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { validateRelease } from './release-config.mjs'

validateRelease(process.env)
const tools = JSON.parse(readFileSync('app/config/tools.json', 'utf8'))
const routes = ['', ...tools.map((tool) => tool.slug), 'privacy-policy', 'terms-of-use']
const origin = new URL(process.env.NUXT_PUBLIC_SITE_URL).origin
const root = '.output/public/'
assert.equal(routes.length, 11)
const canonicalFor = (slug) => origin + (slug ? '/' + slug + '/' : '/')
for (const slug of routes) {
  const html = readFileSync(root + (slug ? slug + '/' : '') + 'index.html', 'utf8')
  assert.equal((html.match(/<h1\b/g) || []).length, 1, slug + ' H1')
  assert.match(html, new RegExp('rel="canonical" href="' + canonicalFor(slug).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"'))
  assert.match(html, new RegExp('property="og:url" content="' + canonicalFor(slug).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"'))
  assert.match(html, new RegExp('property="og:image" content="' + origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/og\\.png"'))
  assert.match(html, new RegExp('name="twitter:image" content="' + origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/og\\.png"'))
  assert.match(html, /application\/ld\+json/)
  assert.match(html, /index,follow/)
  assert.doesNotMatch(html, /noindex/)
}
assert(existsSync(root + 'sitemap.xml'))
assert(existsSync(root + 'robots.txt'))
assert(existsSync(root + 'og.png'))
assert(existsSync(root + 'assets/og.png'))
const sitemap = readFileSync(root + 'sitemap.xml', 'utf8')
assert.equal((sitemap.match(/<loc>/g) || []).length, 11)
assert.match(sitemap, new RegExp('<loc>' + origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/</loc>'))
for (const slug of routes.filter(Boolean)) {
  assert.match(sitemap, new RegExp('<loc>' + origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/' + slug + '/</loc>'))
}
assert.doesNotMatch(sitemap, /404|preview|localhost/)
console.log('Verified release metadata, canonical URLs, sitemap and robots.')
