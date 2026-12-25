import { rmSync } from 'node:fs'
if (process.env.PIX_RELEASE === '1') process.exit(0)
rmSync('.output/public/sitemap.xml', { force: true })
rmSync('.output/public/robots.txt', { force: true })
