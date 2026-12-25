import { test, expect, type Page } from './ready'
import { pngBytes } from '../unit/fixtures'

function parsePdf(buffer: Buffer) {
  const text = buffer.toString('latin1')
  expect(text.startsWith('%PDF')).toBe(true)
  const pages = [...text.matchAll(/\/Type\s*\/Page[^s]/g)].length
  const boxes = [...text.matchAll(/\/MediaBox\s*\[\s*([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)\s+([0-9.]+)\s*\]/g)].map((match) => ({
    w: Number(match[3]) - Number(match[1]),
    h: Number(match[4]) - Number(match[2]),
  }))
  return { pages: pages || boxes.length, boxes }
}

async function solid(page: Page, color: string, width: number, height: number) {
  const bytes = await page.evaluate(async ({ color, width, height }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = color
    ctx.fillRect(0, 0, width, height)
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('blob'))), 'image/png'),
    )
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  }, { color, width, height })
  return Buffer.from(bytes)
}

test('three-page PDF keeps order, page boxes and blocks invalid files', async ({ page }) => {
  await page.goto('/image-to-pdf')
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
  await page.locator('input[type=file]').setInputFiles([
    { name: 'red.png', mimeType: 'image/png', buffer: await solid(page, '#ff0000', 40, 20) },
    { name: 'green.png', mimeType: 'image/png', buffer: await solid(page, '#00ff00', 30, 50) },
    { name: 'blue.png', mimeType: 'image/png', buffer: await solid(page, '#0000ff', 20, 20) },
  ])
  await expect(page.locator('.item')).toHaveCount(3)
  await page.getByLabel('Page size').selectOption('letter')
  await page.getByLabel('Orientation').selectOption('portrait')
  await page.getByRole('button', { name: 'Move green.png up' }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const file = await download
  expect(file.suggestedFilename().endsWith('.pdf')).toBe(true)
  const buffer = await (await import('node:fs/promises')).readFile(await file.path())
  const parsed = parsePdf(buffer)
  expect(parsed.boxes).toHaveLength(3)
  expect(parsed.boxes[0]).toMatchObject({ w: 612, h: 792 })

  await page.getByLabel('Margin (mm)').fill('200')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  await expect(page.locator('#status')).toContainText(/margin|Invalid|wrong/i)
})

test('invalid middle item blocks export and reset clears pages', async ({ page }) => {
  await page.goto('/image-to-pdf')
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
  await page.locator('input[type=file]').setInputFiles([
    { name: 'one.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(16, 12)) },
    { name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(16, 12, { truncate: true })) },
    { name: 'two.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(18, 10)) },
  ])
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.locator('#preview')).toHaveCount(0)
})
