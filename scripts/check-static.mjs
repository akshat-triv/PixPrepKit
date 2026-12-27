import { readFileSync, existsSync } from 'node:fs'
import { strict as assert } from 'node:assert'
const read = (name) => readFileSync(name, 'utf8')
const tools = JSON.parse(read('app/config/tools.json'))
const routes = ['', ...tools.map((t) => t.slug), 'about', 'privacy-policy', 'terms-of-use']
const root = '.output/public/'
const release = process.env.PIX_RELEASE === '1'
assert.equal(new Set(routes).size, 12)
const assertOgPng = (name) => {
  const png = readFileSync(root + name)
  assert.equal(png.subarray(1, 4).toString('ascii'), 'PNG', name + ' PNG header')
  assert.equal(png.readUInt32BE(16), 1200, name + ' width')
  assert.equal(png.readUInt32BE(20), 630, name + ' height')
}
assertOgPng('og.png')
for (const tool of tools) assertOgPng('og/' + tool.slug + '.png')
assert(existsSync(root + 'assets/og.png'))
assert(existsSync(root + 'apple-touch-icon.png'))
assert(existsSync(root + 'favicon.ico'))
assert(existsSync(root + 'favicon.svg'))
assert(existsSync(root + 'favicon-16x16.png'))
assert(existsSync(root + 'favicon-32x32.png'))
assert(existsSync(root + 'assets/favicon-32.png'))
assert(existsSync(root + 'assets/icon-192.png'))
assert(existsSync(root + 'assets/mark.svg'))
assert.equal(readFileSync(root + 'favicon.svg', 'utf8'), readFileSync(root + 'assets/mark.svg', 'utf8'), 'favicon.svg matches mark.svg')
const ico = readFileSync(root + 'favicon.ico')
assert.equal(ico.readUInt16LE(0), 0)
assert.equal(ico.readUInt16LE(2), 1)
assert.equal(ico.readUInt16LE(4), 3, 'favicon.ico image count')
const icoSizes = [0, 1, 2].map((i) => ico[6 + i * 16] || 256)
assert.deepEqual(icoSizes, [16, 32, 48], 'favicon.ico sizes')
function assertTransparentPng(name, size) {
  const png = readFileSync(root + name)
  assert.equal(png.subarray(1, 4).toString('ascii'), 'PNG')
  assert.equal(png.readUInt32BE(16), size, name + ' width')
  assert.equal(png.readUInt32BE(20), size, name + ' height')
  assert.equal(png[25], 6, name + ' alpha')
}
assertTransparentPng('favicon-16x16.png', 16)
assertTransparentPng('favicon-32x32.png', 32)
assertTransparentPng('apple-touch-icon.png', 180)
const pagePaths = new Set(['/', ...tools.map((t) => '/' + t.slug), '/about', '/privacy-policy', '/terms-of-use'])
function assertInternalPageHrefs(html, slug) {
  for (const [, href] of html.matchAll(/\shref="([^"]+)"/g)) {
    if (!href.startsWith('/') || href.startsWith('//') || href.startsWith('/_nuxt/') || href.startsWith('/assets/')) continue
    const path = href.split('?')[0].split('#')[0]
    if (/\.[a-z0-9]+$/i.test(path)) continue
    const key = path.replace(/\/+$/, '') || '/'
    if (!pagePaths.has(key) && path !== '/') continue
    assert.equal(path === '/' || path.endsWith('/'), true, (slug || 'home') + ' href ' + href)
    assert.doesNotMatch(href, /\/{2,}|\.\/|\/\/$/, (slug || 'home') + ' duplicate slash ' + href)
  }
}
const titles = new Set()
const descriptions = new Set()
for (const slug of routes) {
  const html = read(root + (slug ? slug + '/' : '') + 'index.html')
  assert.equal((html.match(/<h1\b/g) || []).length, 1, slug + ' H1')
  if (release) assert.match(html, /index,follow/)
  else assert.match(html, /<meta (?=[^>]*name="robots")(?=[^>]*noindex)[^>]*>/)
  assert.match(html, /<meta [^>]*name="description"/)
  const isTool = tools.some((t) => t.slug === slug)
  const expectedOgPath = isTool ? '/og/' + slug + '.png' : '/og.png'
  assert.match(html, /property="og:image"/)
  assert.match(html, /name="twitter:image"/)
  assert.match(html, /name="twitter:card" content="summary_large_image"/)
  assert.match(html, /property="og:image:width" content="1200"/)
  assert.match(html, /property="og:image:height" content="630"/)
  assert.match(html, new RegExp(expectedOgPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  assert.match(html, /<link (?=[^>]*rel="icon")(?=[^>]*href="\/favicon\.svg")(?=[^>]*type="image\/svg\+xml")[^>]*>/)
  assert.match(html, /<link (?=[^>]*rel="icon")(?=[^>]*href="\/favicon-32x32\.png")(?=[^>]*type="image\/png")(?=[^>]*sizes="32x32")[^>]*>/)
  assert.match(html, /<link (?=[^>]*rel="icon")(?=[^>]*href="\/favicon-16x16\.png")(?=[^>]*type="image\/png")(?=[^>]*sizes="16x16")[^>]*>/)
  assert.match(html, /<link (?=[^>]*rel="shortcut icon")(?=[^>]*href="\/favicon\.ico")[^>]*>/)
  assert.match(html, /<link (?=[^>]*rel="apple-touch-icon")(?=[^>]*href="\/apple-touch-icon\.png")(?=[^>]*sizes="180x180")[^>]*>/)
  assert.equal((html.match(/<link [^>]*rel="(?:shortcut )?icon"/g) || []).length, 4, slug + ' icon links')
  assert.equal((html.match(/<link [^>]*rel="apple-touch-icon"/g) || []).length, 1, slug + ' apple-touch-icon')
  assert.doesNotMatch(html, /favicon-32\.png/)
  assert.doesNotMatch(html, /favicon-96x96\.png/)
  assert.doesNotMatch(html, /href="\/assets\/mark\.svg"/)
  assert.doesNotMatch(html, /<script [^>]*src="https?:/)
  const title = html.match(/<title[^>]*>([^<]+)<\/title>/)?.[1]
  assert(title && !titles.has(title), 'Title for /' + slug)
  titles.add(title)
  const description = html.match(/<meta (?=[^>]*name="description")[^>]*content="([^"]+)"/)?.[1]
    || html.match(/<meta (?=[^>]*content="([^"]+)")[^>]*name="description"/)?.[1]
  assert(description && !descriptions.has(description), 'Description for /' + slug)
  descriptions.add(description)
  for (const [, asset] of html.matchAll(/(?:href|src)="(\/(?:_nuxt|assets)\/[^?#"]+)/g)) {
    assert(existsSync(root + asset.slice(1)), 'Missing ' + asset)
  }
  for (const [, asset] of html.matchAll(/(?:href|src)="(\/(?:favicon\.ico|favicon\.svg|favicon-16x16\.png|favicon-32x32\.png|apple-touch-icon\.png))"/g)) {
    assert(existsSync(root + asset.slice(1)), 'Missing ' + asset)
  }
  assertInternalPageHrefs(html, slug)
  assert(html.includes('href="/about/"'), (slug || 'home') + ' About link')
  for (const [, set] of html.matchAll(/srcset="([^"]+)"/g)) {
    for (const candidate of set.split(', ')) {
      const path = candidate.split(' ')[0]
      assert(existsSync(root + path.slice(1)), (slug || 'home') + ' missing ' + path)
    }
  }
  if (!slug) {
    assert.equal((html.match(/class="tool"/g) || []).length, 8)
    for (const t of tools) assert(html.includes('href="/' + t.slug + '/"'), t.slug)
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
    ? 'Verified 12 release routes and local assets.'
    : 'Verified 12 prerendered routes, local assets, 404 and preview indexing policy.',
)
