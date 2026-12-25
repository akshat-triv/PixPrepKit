import { test, expect, type Page } from './ready'

async function quadrant(page: Page) {
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 40
    canvas.height = 20
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ff0000'
    ctx.fillRect(0, 0, 20, 10)
    ctx.fillStyle = '#00ff00'
    ctx.fillRect(20, 0, 20, 10)
    ctx.fillStyle = '#0000ff'
    ctx.fillRect(0, 10, 20, 10)
    ctx.fillStyle = '#ffff00'
    ctx.fillRect(20, 10, 20, 10)
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('blob'))), 'image/png'),
    )
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  })
  return Buffer.from(bytes)
}

async function downloadPixels(page: Page) {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const file = await download
  const buffer = await (await import('node:fs/promises')).readFile(await file.path())
  return page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)]))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const sample = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data]
    return { w: bitmap.width, h: bitmap.height, tl: sample(1, 1), tr: sample(bitmap.width - 2, 1) }
  }, [...buffer])
}

test('numeric crop, rotation and flip change downloaded pixels', async ({ page }) => {
  await page.goto('/crop-image')
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
  await page.locator('input[type=file]').setInputFiles({
    name: 'quad.png',
    mimeType: 'image/png',
    buffer: await quadrant(page),
  })
  await expect(page.locator('#preview')).toBeVisible()
  await page.getByLabel('Width (px)').fill('20')
  await page.getByLabel('Height (px)').fill('10')
  await page.getByLabel('X (px)').fill('0')
  await page.getByLabel('Y (px)').fill('0')
  let pixels = await downloadPixels(page)
  expect(pixels).toMatchObject({ w: 20, h: 10 })
  expect(pixels.tl[0]).toBeGreaterThan(200)

  await page.getByRole('button', { name: 'Rotate right' }).click()
  await expect(page.locator('#status')).toContainText('reset')
  pixels = await downloadPixels(page)
  expect(pixels).toMatchObject({ w: 20, h: 40 })

  await page.getByRole('button', { name: 'Flip horizontal' }).click()
  pixels = await downloadPixels(page)
  expect(pixels.w).toBe(20)
  expect(pixels.h).toBe(40)
})

test('crop keyboard, ratio lock, phone layout and reset', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/crop-image')
  await page.getByRole('button', { name: /Try .*sample/ }).click()
  await expect(page.locator('#preview')).toBeVisible()
  await expect(page.locator('#file-summary')).not.toContainText('1 × 1 px')
  await page.locator('form.controls').getByLabel('Aspect ratio').selectOption('1:1')
  const width = await page.locator('form.controls input[name=width]').inputValue()
  const height = await page.locator('form.controls input[name=height]').inputValue()
  expect(width).toBe(height)
  await page.locator('#preview').focus()
  await page.keyboard.press('ArrowRight')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.locator('#preview')).toHaveCount(0)
})
