import { readFileSync, existsSync } from 'node:fs'
import { strict as assert } from 'node:assert'
const read = (name) => readFileSync(name, 'utf8')
const tools = JSON.parse(read('app/config/tools.json'))
const routes = ['', ...tools.map((t) => t.slug), 'privacy-policy', 'terms-of-use']
const root = '.output/public/'
const release = process.env.PIX_RELEASE === '1'
assert.equal(new Set(routes).size, 11)
const titles = new Set()
for (const slug of routes) {
  const html = read(root + (slug ? slug + '/' : '') + 'index.html')
  assert.equal((html.match(/<h1\b/g) || []).length, 1, slug + ' H1')
  if (release) assert.match(html, /index,follow/)
  else assert.match(html, /<meta (?=[^>]*name="robots")(?=[^>]*noindex)[^>]*>/)
  assert.match(html, /<meta [^>]*name="description"/)
  assert.doesNotMatch(html, /<script [^>]*src="https?:/)
  const title = html.match(/<title[^>]*>([^<]+)<\/title>/)?.[1]
  assert(title && !titles.has(title), 'Title for /' + slug)
  titles.add(title)
  for (const [, asset] of html.matchAll(/(?:href|src)="(\/(?:_nuxt|assets)\/[^?#"]+)/g)) {
    assert(existsSync(root + asset.slice(1)), 'Missing ' + asset)
  }
  if (!slug) {
    assert.equal((html.match(/class="tool"/g) || []).length, 8)
    for (const t of tools) assert(html.includes('href="/' + t.slug + '"'), t.slug)
  } else if (tools.some((t) => t.slug === slug)) {
    assert.match(html, /Common questions/)
    assert.match(html, /Related tools/)
    assert.match(html, /<details[\s>]/)
    assert.doesNotMatch(html, /How to use this tool/)
  }
}
assert(existsSync(root + '404.html'))
assert(!existsSync(root + 'reference/approved.html'))
if (release) assert(existsSync(root + 'sitemap.xml'))
else assert(!existsSync(root + 'sitemap.xml'))
console.log(
  release
    ? 'Verified 11 release routes and local assets.'
    : 'Verified 11 prerendered routes, local assets, 404 and preview indexing policy.',
)
