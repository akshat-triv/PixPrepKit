/**
 * Writes the smaller decorative WebP copies used by srcset. Run by hand after artwork changes:
 *   node scripts/make-decor.mjs
 * The originals in public/assets are only read. Tools keep using them as sample images.
 */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const source = 'public/assets/'
const target = source + 'decor/'
const photos = ['print-0', 'print-1', 'print-2', 'print-3', 'mandarin']
const icons = Array.from({ length: 8 }, (_, i) => 'tool-' + i)
const jobs = [
  ...photos.map((name) => ({ name, widths: [160, 288, 400], quality: 0.86 })),
  ...icons.map((name) => ({ name, widths: [80, 112], quality: 0.9 })),
]

await mkdir(target, { recursive: true })
const browser = await chromium.launch({ executablePath: process.env.PIX_CHROMIUM || undefined })
try {
  const page = await browser.newPage()
  for (const { name, widths, quality } of jobs) {
    const original = (await readFile(source + name + '.webp')).toString('base64')
    for (const width of widths) {
      const encoded = await page.evaluate(async ({ original, width, quality }) => {
        const blob = await (await fetch('data:image/webp;base64,' + original)).blob()
        const full = await createImageBitmap(blob)
        const height = Math.round((full.height * width) / full.width)
        const small = await createImageBitmap(full, { resizeWidth: width, resizeHeight: height, resizeQuality: 'high' })
        const canvas = document.createElement('canvas')
        canvas.width = width
        canvas.height = height
        canvas.getContext('2d').drawImage(small, 0, 0)
        return canvas.toDataURL('image/webp', quality).split(',')[1]
      }, { original, width, quality })
      const bytes = Buffer.from(encoded, 'base64')
      await writeFile(target + name + '-' + width + '.webp', bytes)
      console.log(name + '-' + width + '.webp', bytes.length)
    }
  }
} finally {
  await browser.close()
}
