import { test, expect, type Page } from './ready'
import { pngBytes } from '../unit/fixtures'

async function noisyJpeg(page: Page, width = 900, height = 700) {
  const bytes = await page.evaluate(async ({ width, height }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    const image = ctx.createImageData(width, height)
    for (let i = 0; i < image.data.length; i += 4) {
      image.data[i] = (i * 13) % 255
      image.data[i + 1] = (i * 29) % 255
      image.data[i + 2] = (i * 47) % 255
      image.data[i + 3] = 255
    }
    ctx.putImageData(image, 0, 0)
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('blob'))), 'image/jpeg', 0.95),
    )
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  }, { width, height })
  return Buffer.from(bytes)
}

async function openCompress(page: Page) {
  await page.goto('/compress-image')
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
}

test('quality mode keeps a readable chosen format', async ({ page }) => {
  await openCompress(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'photo.jpg',
    mimeType: 'image/jpeg',
    buffer: await noisyJpeg(page, 320, 240),
  })
  await expect(page.locator('#preview')).toBeVisible()
  await page.getByLabel('Save as').selectOption('jpeg')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const file = await download
  const buffer = await (await import('node:fs/promises')).readFile(await file.path())
  expect(buffer.subarray(0, 3).toString('hex')).toBe('ffd8ff')
  await expect(page.locator('.result')).toContainText('JPG')
})

test('100 KB target stays within 100000 bytes and keeps dimensions', async ({ page }) => {
  await openCompress(page)
  const source = await noisyJpeg(page)
  expect(source.byteLength).toBeGreaterThan(100_000)
  await page.locator('input[type=file]').setInputFiles({
    name: 'photo.jpg',
    mimeType: 'image/jpeg',
    buffer: source,
  })
  await page.getByLabel('Maximum size').check()
  await page.getByLabel('Target preset').selectOption('100 KB')
  await page.getByLabel('Save as').selectOption('jpeg')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const file = await download
  const buffer = await (await import('node:fs/promises')).readFile(await file.path())
  expect(buffer.byteLength).toBeLessThanOrEqual(100_000)
  await expect(page.locator('.result')).toContainText('Target met')
  await expect(page.locator('.result')).toContainText('900 × 700 px')
})

test('impossible budget reports target not met', async ({ page }) => {
  await openCompress(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'photo.jpg',
    mimeType: 'image/jpeg',
    buffer: await noisyJpeg(page, 240, 180),
  })
  await page.getByLabel('Maximum size').check()
  await page.getByLabel('Custom size').check()
  await page.getByLabel('Size', { exact: true }).fill('1')
  await page.getByLabel('Unit').selectOption('KB')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  await download
  await expect(page.locator('.result')).toContainText('Target not met')
  await expect(page.locator('#status')).toContainText('missed the target')
})

test('PNG quality is not offered and WebP keeps transparency', async ({ page }) => {
  await openCompress(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'alpha.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngBytes(32, 24, { alpha: true })),
  })
  await expect(page.locator('input[name=quality]')).toHaveCount(0)
  await expect(page.getByText('PNG is lossless')).toBeVisible()
  await page.getByLabel('Save as').selectOption('webp')
  await expect(page.locator('input[name=quality]')).toBeVisible()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const file = await download
  const buffer = await (await import('node:fs/promises')).readFile(await file.path())
  expect(buffer.subarray(0, 4).toString()).toBe('RIFF')
  const alpha = await page.evaluate(async (bytes) => {
    const blob = new Blob([Uint8Array.from(bytes)], { type: 'image/webp' })
    const bitmap = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return ctx.getImageData(0, 0, 1, 1).data[3]
  }, [...buffer])
  expect(alpha).toBeLessThan(255)
})

test('JPEG export uses the chosen background for transparent pixels', async ({ page }) => {
  await openCompress(page)
  const transparent = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 24
    canvas.height = 24
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('blob'))), 'image/png'),
    )
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  })
  await page.locator('input[type=file]').setInputFiles({
    name: 'alpha.png',
    mimeType: 'image/png',
    buffer: Buffer.from(transparent),
  })
  await page.getByLabel('Save as').selectOption('jpeg')
  await expect(page.getByLabel('JPEG background')).toBeVisible()
  await page.getByLabel('JPEG background').evaluate((el: HTMLInputElement) => {
    el.value = '#ff0000'
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const file = await download
  const buffer = await (await import('node:fs/promises')).readFile(await file.path())
  const pixel = await page.evaluate(async (bytes) => {
    const blob = new Blob([Uint8Array.from(bytes)], { type: 'image/jpeg' })
    const bitmap = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return [...ctx.getImageData(12, 12, 1, 1).data]
  }, [...buffer])
  expect(pixel[0]).toBeGreaterThan(200)
  expect(pixel[1]).toBeLessThan(40)
})

test('batch continues after a corrupt file', async ({ page }) => {
  await openCompress(page)
  await page.locator('input[type=file]').setInputFiles([
    {
      name: 'good.png',
      mimeType: 'image/png',
      buffer: Buffer.from(pngBytes(16, 12)),
    },
    {
      name: 'bad.png',
      mimeType: 'image/png',
      buffer: Buffer.from(pngBytes(16, 12, { truncate: true })),
    },
  ])
  await expect(page.locator('.item')).toHaveCount(2)
  await expect(page.locator('.item').nth(1)).toContainText(/JPG, PNG or WebP|still|could not read/i)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  await download
  await expect(page.locator('.result')).toHaveCount(2)
  await expect(page.locator('#status')).toContainText('1 failed')
})

test('reset during encode ignores the late result', async ({ page }) => {
  await openCompress(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'large.jpg',
    mimeType: 'image/jpeg',
    buffer: await noisyJpeg(page, 1800, 1400),
  })
  await page.getByLabel('Maximum size').check()
  await page.getByLabel('Save as').selectOption('jpeg')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.locator('#preview')).toHaveCount(0)
  await page.waitForTimeout(800)
  await expect(page.locator('#preview')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
})

test('image-first home handoff opens the compressor once', async ({ page }) => {
  await page.goto('/')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Open image' }).click()
  await (await chooser).setFiles('public/assets/print-1.webp')
  await page.getByRole('dialog').getByText('Compress Image').click()
  await expect(page).toHaveURL('/compress-image/')
  await expect(page.locator('#preview')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
})

test('direct visit, keyboard and phone layout stay usable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await openCompress(page)
  await page.getByRole('button', { name: /Try .*sample/ }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#preview')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.getByRole('button', { name: 'Open images' })).toBeVisible()
})
