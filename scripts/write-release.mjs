import { writeFileSync, readFileSync } from 'node:fs'
import { validateRelease } from './release-config.mjs'

validateRelease(process.env)
const tools = JSON.parse(readFileSync('app/config/tools.json', 'utf8'))
const origin = new URL(process.env.NUXT_PUBLIC_SITE_URL).origin
const routes = ['/', ...tools.map((tool) => '/' + tool.slug), '/about', '/privacy-policy', '/terms-of-use']
const loc = (path) => origin + (path === '/' ? '/' : path.replace(/\/$/, '') + '/')
const sitemap =
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    routes.map((path) => '  <url><loc>' + loc(path) + '</loc></url>').join('\n') +
  '\n</urlset>\n'
writeFileSync('.output/public/sitemap.xml', sitemap)
writeFileSync(
  '.output/public/robots.txt',
  'User-agent: *\nAllow: /\nSitemap: ' + origin + '/sitemap.xml\n',
)
console.log('Wrote release robots.txt and sitemap.xml')
