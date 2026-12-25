import { test, expect, type Page } from './ready'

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

test('combine uses natural sizes, gap and padding', async ({ page }) => {
  await page.goto('/combine-images')
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
  await page.locator('input[type=file]').setInputFiles([
    { name: 'wide.png', mimeType: 'image/png', buffer: await solid(page, '#ff0000', 100, 50) },
    { name: 'tall.png', mimeType: 'image/png', buffer: await solid(page, '#0000ff', 60, 80) },
  ])
  await expect(page.locator('#preview')).toBeVisible()
  await page.getByLabel('Gap (px)').fill('10')
  await page.getByLabel('Padding (px)').fill('5')
  await expect(page.locator('#file-summary')).toContainText('180 × 90 px')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const file = await download
  const buffer = await (await import('node:fs/promises')).readFile(await file.path())
  const pixels = await page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)]))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return {
      w: bitmap.width,
      h: bitmap.height,
      pad: [...ctx.getImageData(0, 0, 1, 1).data],
      left: [...ctx.getImageData(6, 25, 1, 1).data],
    }
  }, [...buffer])
  expect(pixels).toMatchObject({ w: 180, h: 90 })
  expect(pixels.pad[3]).toBe(0)
  expect(pixels.left[0]).toBeGreaterThan(200)

  await page.getByLabel('Direction').selectOption({ label: 'Top to bottom' })
  await expect(page.locator('#file-summary')).toContainText('110 × 150 px')
  await page.getByRole('button', { name: 'Remove tall.png' }).click()
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeDisabled()
})
