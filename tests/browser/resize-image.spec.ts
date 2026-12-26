import { test, expect, type Page } from './ready'
import { pngBytes } from '../unit/fixtures'
import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'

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

async function downloadFile(page: Page) {
  const download = page.waitForEvent('download')
  await page.locator('form.controls button.primary').click()
  const file = await download
  return { name: file.suggestedFilename(), buffer: await readFile(await file.path()) }
}

async function decodeSize(page: Page, buffer: Buffer) {
  return page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)]))
    return { w: bitmap.width, h: bitmap.height }
  }, [...buffer])
}

async function openResize(page: Page) {
  await page.goto('/resize-image')
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
}

async function waitForResizeReady(page: Page) {
  await expect(page.locator('#preview')).toBeVisible()
  await expect(page.locator('#file-summary')).toContainText(/\d+ × \d+ px/)
  const summary = (await page.locator('#file-summary').textContent()) || ''
  const size = summary.match(/(\d+) × (\d+) px/)
  expect(size).toBeTruthy()
  await expect(page.getByLabel('Width (px)')).toHaveValue(size![1])
  await expect(page.getByLabel('Height (px)')).toHaveValue(size![2])
}

test('percent, fit and stretch downloads match the requested geometry', async ({ page }) => {
  await openResize(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'wide.png',
    mimeType: 'image/png',
    buffer: await raster(page, 400, 200),
  })
  await expect(page.getByLabel('Width (px)')).toHaveValue('400')
  await page.getByRole('radio', { name: 'Percentage' }).check()
  await page.locator('input[name=percent]').fill('50')
  expect(await decodeSize(page, (await downloadFile(page)).buffer)).toEqual({ w: 200, h: 100 })

  await page.getByRole('button', { name: 'Start over' }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'wide.png',
    mimeType: 'image/png',
    buffer: await raster(page, 400, 200),
  })
  await page.getByLabel('Width (px)').fill('150')
  await expect(page.getByLabel('Height (px)')).toHaveValue('75')
  expect(await decodeSize(page, (await downloadFile(page)).buffer)).toEqual({ w: 150, h: 75 })

  await page.getByLabel('Keep aspect ratio').uncheck()
  await page.getByLabel('Width (px)').fill('150')
  await page.getByLabel('Height (px)').fill('150')
  expect(await decodeSize(page, (await downloadFile(page)).buffer)).toEqual({ w: 150, h: 150 })
})

test('transparent PNG stays transparent and mixed batch ratios stay independent', async ({ page }) => {
  await openResize(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'alpha.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngBytes(32, 24, { alpha: true })),
  })
  await expect(page.locator('#preview')).toBeVisible()
  await page.getByLabel('Width (px)').fill('16')
  const buffer = (await downloadFile(page)).buffer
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
  await openResize(page)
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
  expect(await decodeSize(page, (await downloadFile(page)).buffer)).toEqual({ w: 10, h: 20 })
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

test('clearing width or height keeps the editor mounted and blocks export', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await openResize(page)
  await page.getByRole('button', { name: /Try .*sample/ }).click()
  await waitForResizeReady(page)
  await page.getByLabel('Width (px)').fill('')
  await expect(page.getByLabel('Width (px)')).toHaveValue('')
  await expect(page.locator('#preview')).toBeVisible()
  await expect(page.locator('.edit-layout')).toBeVisible()
  await expect(page.locator('form.controls button.primary')).toBeDisabled()
  await page.getByLabel('Width (px)').blur()
  await expect(page.locator('#width-error')).toHaveText('Enter a width.')
  await page.getByLabel('Width (px)').fill('310')
  await expect(page.locator('form.controls button.primary')).toBeEnabled()

  await page.getByLabel('Height (px)').fill('')
  await expect(page.getByLabel('Height (px)')).toHaveValue('')
  await expect(page.locator('#preview')).toBeVisible()
  await expect(page.locator('form.controls button.primary')).toBeDisabled()
  await page.getByLabel('Height (px)').blur()
  await expect(page.locator('#height-error')).toHaveText('Enter a height.')
  expect(errors).toEqual([])
})

test('invalid pixel values are rejected without clamping', async ({ page }) => {
  await openResize(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'wide.png',
    mimeType: 'image/png',
    buffer: await raster(page, 400, 200),
  })
  await expect(page.locator('#preview')).toBeVisible()
  await expect(page.getByLabel('Width (px)')).toHaveValue('400')
  for (const value of ['0', '-3', '12.5', '1e2', '8193']) {
    await page.getByLabel('Width (px)').fill(value)
    await page.getByLabel('Width (px)').blur()
    await expect(page.locator('form.controls button.primary')).toBeDisabled()
    await expect(page.getByLabel('Width (px)')).toHaveValue(value)
  }
  await page.getByLabel('Keep aspect ratio').uncheck()
  await page.getByLabel('Width (px)').fill('6000')
  await page.getByLabel('Height (px)').fill('6000')
  await expect(page.getByRole('alert').filter({ hasText: 'Output exceeds the 32-megapixel limit.' })).toBeVisible()
  await expect(page.locator('form.controls button.primary')).toBeDisabled()
  await page.getByLabel('Width (px)').fill('200')
  await page.getByLabel('Height (px)').fill('100')
  await expect(page.locator('form.controls button.primary')).toBeEnabled()
})

test('enlargement stays blocked until it is allowed', async ({ page }) => {
  await openResize(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'wide.png',
    mimeType: 'image/png',
    buffer: await raster(page, 400, 200),
  })
  await page.getByLabel('Width (px)').fill('800')
  await expect(page.getByRole('alert').filter({ hasText: 'The requested size is larger than your original image. Enable enlargement to continue.' })).toBeVisible()
  await expect(page.locator('form.controls button.primary')).toBeDisabled()
  await page.getByLabel('Allow enlargement').check()
  await expect(page.getByText('Enlarging an image increases its dimensions but cannot restore missing detail.')).toBeVisible()
  expect(await decodeSize(page, (await downloadFile(page)).buffer)).toEqual({ w: 800, h: 400 })
})

test('percentage controls stay synchronized and reject enlargement by default', async ({ page }) => {
  await openResize(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'square.png',
    mimeType: 'image/png',
    buffer: await raster(page, 621, 621),
  })
  await page.getByRole('radio', { name: 'Percentage' }).check()
  await expect(page.getByLabel('Allow enlargement')).toBeVisible()
  await page.getByRole('button', { name: '50%', exact: true }).click()
  await expect(page.getByLabel('Percentage value')).toHaveValue('50')
  expect(await decodeSize(page, (await downloadFile(page)).buffer)).toEqual({ w: 311, h: 311 })

  await page.getByRole('button', { name: '150%', exact: true }).click()
  await expect(page.locator('form.controls button.primary')).toBeDisabled()
  await expect(page.getByRole('alert').filter({ hasText: 'Percentages above 100% need enlargement. Enable enlargement to continue.' })).toBeVisible()
  await page.getByLabel('Allow enlargement').check()
  expect(await decodeSize(page, (await downloadFile(page)).buffer)).toEqual({ w: 932, h: 932 })
})

test('batch fit, stretch, ZIP download and stale results', async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await openResize(page)
  const first = await raster(page, 400, 200)
  const second = await raster(page, 80, 200)
  await page.locator('input[type=file]').setInputFiles([
    { name: 'wide.png', mimeType: 'image/png', buffer: first },
    { name: 'wide.png', mimeType: 'image/png', buffer: second },
    { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('nope') },
  ])
  await expect(page.locator('#preview')).toBeVisible()
  await expect(page.getByLabel('Keep aspect ratio')).toHaveCount(0)
  await page.getByLabel('Fit within dimensions').check()
  await page.getByLabel('Stretch to exact size').check()
  await expect(page.getByLabel('Fit within dimensions')).not.toBeChecked()
  await page.getByLabel('Fit within dimensions').check()
  await page.getByLabel('Width (px)').fill('150')
  await page.getByLabel('Height (px)').fill('150')
  const archive = await downloadFile(page)
  expect(archive.name).toBe('pixprepkit-resized.zip')
  const entries = unzipSync(new Uint8Array(archive.buffer))
  expect(Object.keys(entries).sort()).toEqual(['wide-2.png', 'wide.png'])
  const wide = Buffer.from(entries['wide.png']!)
  const tall = Buffer.from(entries['wide-2.png']!)
  expect(await decodeSize(page, wide)).toEqual({ w: 150, h: 75 })
  expect(await decodeSize(page, tall)).toEqual({ w: 60, h: 150 })
  await expect(page.locator('form.controls button.primary')).toHaveText('Download all (2)')
  const individual = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download wide.png' }).first().click()
  const one = await individual
  expect(one.suggestedFilename()).toBe('wide.png')
  expect(await decodeSize(page, await readFile(await one.path()))).toEqual({ w: 150, h: 75 })

  await page.getByLabel('Height (px)').fill('75')
  await expect(page.getByText('Settings changed. Resize again to update the result.')).toBeVisible()
  await expect(page.locator('form.controls button.primary')).toHaveText('Download')
  expect(errors).toEqual([])
})

test('unchanged PNG keeps original bytes and Start over restores defaults', async ({ page }) => {
  await openResize(page)
  const original = Buffer.from(pngBytes(24, 16))
  await page.locator('input[type=file]').setInputFiles({
    name: 'same.png',
    mimeType: 'image/png',
    buffer: original,
  })
  await expect(page.getByLabel('Width (px)')).toHaveValue('24')
  const downloaded = await downloadFile(page)
  expect(downloaded.buffer.equals(original)).toBe(true)
  await expect(page.getByText('Original dimensions retained.')).toBeVisible()

  await page.getByLabel('Save as').selectOption('jpeg')
  await page.getByRole('button', { name: 'Start over' }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'same.png',
    mimeType: 'image/png',
    buffer: original,
  })
  await expect(page.getByLabel('Save as')).toHaveValue('keep')
  await expect(page.getByRole('radio', { name: 'Pixels' })).toBeChecked()
  await expect(page.getByLabel('Allow enlargement')).not.toBeChecked()
})

test('removing a batch image updates download eligibility', async ({ page }) => {
  await openResize(page)
  await page.locator('input[type=file]').setInputFiles([
    { name: 'one.png', mimeType: 'image/png', buffer: await raster(page, 40, 20) },
    { name: 'two.png', mimeType: 'image/png', buffer: await raster(page, 20, 40) },
  ])
  await page.getByLabel('Width (px)').fill('20')
  await page.getByLabel('Height (px)').fill('20')
  await downloadFile(page)
  await expect(page.locator('form.controls button.primary')).toHaveText('Download all (2)')
  await page.getByRole('button', { name: 'Remove two.png' }).click()
  await expect(page.locator('.item')).toHaveCount(1)
  await expect(page.getByLabel('Keep aspect ratio')).toBeVisible()
  await page.getByRole('button', { name: 'Remove one.png' }).click()
  await expect(page.getByRole('button', { name: /Open image/ })).toBeVisible()
})
