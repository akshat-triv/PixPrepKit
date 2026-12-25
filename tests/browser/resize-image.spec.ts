import { test, expect, type Page } from './ready'
import { pngBytes } from '../unit/fixtures'

async function raster(page: Page, width: number, height: number, type: 'image/png' | 'image/jpeg' = 'image/png') {
  const bytes = await page.evaluate(async ({ width, height, type }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#336699'
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, Math.ceil(width / 2), Math.ceil(height / 2))
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('blob'))), type, 0.92),
    )
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  }, { width, height, type })
  return Buffer.from(bytes)
}

async function downloadBuffer(page: Page) {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const file = await download
  return (await import('node:fs/promises')).readFile(await file.path())
}

async function decodeSize(page: Page, buffer: Buffer) {
  return page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)]))
    return { w: bitmap.width, h: bitmap.height }
  }, [...buffer])
}

test('percent, fit and stretch downloads match the requested geometry', async ({ page }) => {
  await page.goto('/resize-image')
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
  await page.locator('input[type=file]').setInputFiles({
    name: 'wide.png',
    mimeType: 'image/png',
    buffer: await raster(page, 400, 200),
  })
  await expect(page.getByLabel('Width (px)')).toHaveValue('400')
  await page.getByRole('radio', { name: 'Percentage' }).check()
  await page.locator('input[name=percent]').fill('50')
  expect(await decodeSize(page, await downloadBuffer(page))).toEqual({ w: 200, h: 100 })

  await page.getByRole('button', { name: 'Start over' }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'wide.png',
    mimeType: 'image/png',
    buffer: await raster(page, 400, 200),
  })
  await page.getByLabel('Width (px)').fill('150')
  await expect(page.getByLabel('Height (px)')).toHaveValue('75')
  expect(await decodeSize(page, await downloadBuffer(page))).toEqual({ w: 150, h: 75 })

  await page.getByLabel('Keep aspect ratio').uncheck()
  await page.getByLabel('Width (px)').fill('150')
  await page.getByLabel('Height (px)').fill('150')
  expect(await decodeSize(page, await downloadBuffer(page))).toEqual({ w: 150, h: 150 })
})

test('transparent PNG stays transparent and mixed batch ratios stay independent', async ({ page }) => {
  await page.goto('/resize-image')
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
  await page.locator('input[type=file]').setInputFiles({
    name: 'alpha.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngBytes(32, 24, { alpha: true })),
  })
  await expect(page.locator('#preview')).toBeVisible()
  await page.getByLabel('Width (px)').fill('16')
  const buffer = await downloadBuffer(page)
  const alpha = await page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)]))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return { w: bitmap.width, h: bitmap.height, a: ctx.getImageData(0, 0, 1, 1).data[3] }
  }, [...buffer])
  expect(alpha).toMatchObject({ w: 16, h: 12 })
  expect(alpha.a).toBeLessThan(255)

  await page.getByRole('button', { name: 'Start over' }).click()
  await page.locator('input[type=file]').setInputFiles([
    { name: 'wide.png', mimeType: 'image/png', buffer: await raster(page, 400, 200) },
    { name: 'tall.png', mimeType: 'image/png', buffer: await raster(page, 80, 200) },
  ])
  await page.getByLabel('Width (px)').fill('150')
  await page.getByLabel('Height (px)').fill('150')
  await expect(page.locator('.item').nth(0)).toContainText('150 × 75 px')
  await expect(page.locator('.item').nth(1)).toContainText('60 × 150 px')
})

test('EXIF orientation 6 is applied once to the download', async ({ page }) => {
  await page.goto('/resize-image')
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
  const oriented = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 40
    canvas.height = 20
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#cc0000'
    ctx.fillRect(0, 0, 40, 20)
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('blob'))), 'image/jpeg', 0.92),
    )
    const jpeg = new Uint8Array(await blob.arrayBuffer())
    const exif = Uint8Array.from([
      0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x49, 0x49, 0x2a, 0x00, 0x08, 0x00, 0x00, 0x00,
      0x01, 0x00, 0x12, 0x01, 0x03, 0x00, 0x01, 0x00, 0x00, 0x00, 0x06, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
    ])
    const out = new Uint8Array(2 + exif.length + jpeg.length - 2)
    out.set(jpeg.subarray(0, 2), 0)
    out.set(exif, 2)
    out.set(jpeg.subarray(2), 2 + exif.length)
    return Array.from(out)
  })
  await page.locator('input[type=file]').setInputFiles({
    name: 'phone.jpg',
    mimeType: 'image/jpeg',
    buffer: Buffer.from(oriented),
  })
  await expect(page.locator('#file-summary')).toContainText('20 × 40 px')
  await page.getByLabel('Width (px)').fill('10')
  expect(await decodeSize(page, await downloadBuffer(page))).toEqual({ w: 10, h: 20 })
})

test('resize direct visit, keyboard, phone layout and image-first entry', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/resize-image')
  await page.getByRole('button', { name: /Try .*sample/ }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#preview')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.goto('/')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Open image' }).click()
  await (await chooser).setFiles('public/assets/print-1.webp')
  await page.getByRole('dialog').getByText('Resize Image').click()
  await page.getByLabel('Width (px)').fill('320')
  await expect(page.getByLabel('Height (px)')).toHaveValue('320')
})
