import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { resolve, extname, sep } from 'node:path'
const root = resolve('.output/public')
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.mjs': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain',
  '.xml': 'application/xml',
}
const port = Number(process.env.PIX_PORT || 4178)
const fallback = await readFile(resolve(root, '404.html')).catch(() => 'Page not found')
await readFile(resolve(root, 'index.html'))
createServer(async (req, res) => {
  try {
    const raw = new URL(req.url, 'http://127.0.0.1').pathname
    const path = decodeURIComponent(raw)
    if (path === '/__reference.html' && process.env.PIX_TEST === '1') {
      res.setHeader('content-type', types['.html'])
      res.end(await readFile('reference/approved.html'))
      return
    }
    const target = resolve(root, '.' + path, extname(path) ? '' : 'index.html')
    if (!target.startsWith(root + sep)) throw new Error('Invalid path')
    const content = await readFile(target)
    res.writeHead(200, { 'content-type': types[extname(target)] || 'application/octet-stream' })
    res.end(content)
  } catch {
    res.writeHead(404, { 'content-type': types['.html'] })
    res.end(fallback)
  }
}).listen(port, '127.0.0.1', () => console.log('Preview on http://127.0.0.1:' + port))
