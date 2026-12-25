import { readFileSync, existsSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { validateRelease } from './release-config.mjs'

validateRelease(process.env)
const tools = JSON.parse(readFileSync('app/config/tools.json', 'utf8'))
const routes = ['', ...tools.map((tool) => tool.slug), 'privacy-policy', 'terms-of-use']
const origin = new URL(process.env.NUXT_PUBLIC_SITE_URL).origin
const root = '.output/public/'
assert.equal(routes.length, 11)
for (const slug of routes) {
  const html = readFileSync(root + (slug ? slug + '/' : '') + 'index.html', 'utf8')
  assert.equal((html.match(/<h1\b/g) || []).length, 1, slug + ' H1')
  assert.match(html, /rel="canonical"/)
  assert.match(html, new RegExp(origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  assert.match(html, /index,follow/)
  assert.doesNotMatch(html, /noindex/)
}
assert(existsSync(root + 'sitemap.xml'))
assert(existsSync(root + 'robots.txt'))
assert(existsSync(root + 'assets/og.png'))
const sitemap = readFileSync(root + 'sitemap.xml', 'utf8')
assert.equal((sitemap.match(/<loc>/g) || []).length, 11)
assert.doesNotMatch(sitemap, /404|preview|localhost/)
console.log('Verified release metadata, canonical URLs, sitemap and robots.')
