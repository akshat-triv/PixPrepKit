import { readFile } from 'node:fs/promises'
import UPNG from '@lvcabral/upng'
import { test, expect, type Page } from './ready'
import { compressAndDownload, compressCurrent, downloadPrimary } from './compress-flow'

import { paletteFriendlyPng, png16Bytes, pngBytes, pngHiddenRgbBytes, pngIccBytes, weakCoverPng } from '../unit/fixtures'
import { inspectPngMeta } from '../../app/lib/png-meta'

test.describe.configure({ timeout: 120_000 })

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

function decodeRgba(buffer: Buffer) {
  const decoded = UPNG.decode(buffer)
  return { width: decoded.width, height: decoded.height, depth: decoded.depth, rgba: new Uint8Array(UPNG.toRGBA8(decoded)[0]!) }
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
  const file = await compressAndDownload(page)
  const buffer = await readFile(await file.path())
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
  const file = await compressAndDownload(page)
  const buffer = await readFile(await file.path())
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
  let downloaded = false
  page.once('download', () => {
    downloaded = true
  })
  await compressCurrent(page)
  await page.waitForTimeout(400)
  expect(downloaded).toBe(false)
  await expect(page.locator('.result')).toContainText('Target missed')
  await expect(page.locator('#status')).toContainText('missed')
  await expect(page.getByLabel('Include files that missed the target')).toHaveCount(0)
  await expect(page.locator('form.controls button.primary')).toHaveText('Download anyway')
  const file = await downloadPrimary(page)
  expect((await readFile(await file.path())).byteLength).toBeGreaterThan(1000)
})

test('PNG quality is not offered and WebP keeps transparency', async ({ page }) => {
  await openCompress(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'alpha.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngBytes(32, 24, { alpha: true })),
  })
  await expect(page.locator('input[name=quality]')).toHaveCount(0)
  await expect(page.getByText('Similar colours may be combined')).toBeVisible()
  await page.getByLabel('Save as').selectOption('webp')
  await expect(page.locator('input[name=quality]')).toBeVisible()
  const file = await compressAndDownload(page)
  const buffer = await readFile(await file.path())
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
  const file = await compressAndDownload(page)
  const buffer = await readFile(await file.path())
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
  await expect(page.locator('.item').nth(1)).toContainText("This image couldn't be opened. It may be damaged or incomplete. Try another file.")
  const file = await compressAndDownload(page)
  expect(file.suggestedFilename()).toMatch(/\.png$/)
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
  await page.getByRole('button', { name: /^Compress/ }).click()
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
  await compressCurrent(page)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.getByRole('button', { name: 'Open images' })).toBeVisible()
})

test('C01 invalid custom targets stay inline', async ({ page }) => {
  await openCompress(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'photo.jpg',
    mimeType: 'image/jpeg',
    buffer: await noisyJpeg(page, 80, 60),
  })
  await page.getByLabel('Maximum size').check()
  await page.getByLabel('Custom size').check()
  await page.getByLabel('Size', { exact: true }).fill('')
  await expect(page.getByRole('alert')).toContainText(/positive|target/i)
  await page.getByLabel('Size', { exact: true }).fill('0')
  await expect(page.getByRole('alert')).toBeVisible()
  await page.getByLabel('Size', { exact: true }).fill('1e2')
  await expect(page.getByRole('alert')).toBeVisible()
  await expect(page.locator('form.controls button.primary')).toBeDisabled()
})

test('C02 already compact PNG keeps original bytes and never reports negative savings', async ({ page }) => {
  await openCompress(page)
  const source = Buffer.from(pngBytes(24, 16))
  await page.locator('input[type=file]').setInputFiles({ name: 'tiny.png', mimeType: 'image/png', buffer: source })
  await page.getByLabel('Lossless').check()
  await compressCurrent(page)
  await expect(page.locator('.result')).toContainText(/Original kept|saved|Same size/)
  await expect(page.locator('.result')).not.toContainText(/-\d/)
  const file = await downloadPrimary(page)
  const buffer = await readFile(await file.path())
  expect(buffer.equals(source) || buffer.byteLength <= source.byteLength).toBe(true)
  await page.getByLabel('Maximum size').check()
  await page.getByLabel('Custom size').check()
  await page.getByLabel('Size', { exact: true }).fill('0.001')
  await compressCurrent(page)
  await expect(page.locator('.result')).toContainText(/Original kept|Target missed/)
  await expect(page.locator('.result')).toContainText(/Above|missed/)
})

test('C03 lossless PNG keeps hidden RGB, partial alpha and dimensions', async ({ page }) => {
  await openCompress(page)
  const source = pngHiddenRgbBytes()
  await page.locator('input[type=file]').setInputFiles({ name: 'hidden.png', mimeType: 'image/png', buffer: source })
  await page.getByLabel('Lossless').check()
  const file = await compressAndDownload(page)
  const buffer = await readFile(await file.path())
  const before = decodeRgba(source)
  const after = decodeRgba(buffer)
  expect(after.width).toBe(3)
  expect(after.height).toBe(1)
  expect([...after.rgba]).toEqual([...before.rgba])
})

test('C04 16-bit and profiled PNGs keep fidelity or the original', async ({ page }) => {
  await openCompress(page)
  const sixteen = png16Bytes()
  await page.locator('input[type=file]').setInputFiles({ name: 'deep.png', mimeType: 'image/png', buffer: sixteen })
  await page.getByLabel('Lossless').check()
  const deepFile = await compressAndDownload(page)
  const deep = await readFile(await deepFile.path())
  const deepMeta = inspectPngMeta(deep)
  expect(deepMeta.bitDepth === 16 || deep.equals(sixteen)).toBe(true)
  await page.getByRole('button', { name: 'Start over' }).click()
  const profiled = pngIccBytes()
  await page.locator('input[type=file]').setInputFiles({ name: 'profile.png', mimeType: 'image/png', buffer: profiled })
  await page.getByLabel('Lossless').check()
  const iccFile = await compressAndDownload(page)
  const icc = await readFile(await iccFile.path())
  expect(inspectPngMeta(icc).hasIcc || icc.equals(profiled)).toBe(true)
})

test('C05 Smart cover PNG shrinks without resizing', async ({ page }) => {
  await openCompress(page)
  const source = weakCoverPng()
  expect(source.byteLength).toBeGreaterThan(500_000)
  await page.locator('input[type=file]').setInputFiles({ name: 'cover.png', mimeType: 'image/png', buffer: source })
  await page.getByLabel('Smart').check()
  const started = Date.now()
  const file = await compressAndDownload(page)
  const elapsed = Date.now() - started
  const buffer = await readFile(await file.path())
  const decoded = decodeRgba(buffer)
  expect(decoded.width).toBe(1672)
  expect(decoded.height).toBe(941)
  expect(buffer.byteLength).toBeLessThan(source.byteLength)
  expect(buffer.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  await expect(page.locator('.result')).toContainText('1672 × 941 px')
  expect(elapsed).toBeLessThan(90_000)
})

test('C06 Smart meets a feasible 100 KB PNG budget without resizing', async ({ page }) => {
  await openCompress(page)
  const source = paletteFriendlyPng()
  expect(source.byteLength).toBeGreaterThan(100_000)
  await page.locator('input[type=file]').setInputFiles({ name: 'blocks.png', mimeType: 'image/png', buffer: source })
  await page.getByLabel('Maximum size').check()
  await page.getByLabel('Target preset').selectOption('100 KB')
  await page.getByLabel('Smart').check()
  const file = await compressAndDownload(page)
  const buffer = await readFile(await file.path())
  expect(buffer.byteLength).toBeLessThanOrEqual(100_000)
  expect(decodeRgba(buffer)).toMatchObject({ width: 640, height: 400 })
  await expect(page.locator('.result')).toContainText('Target met')
  await expect(page.locator('.result')).toContainText('640 × 400 px')
})

test('C07 resize can pass a budget that needs less than 40 percent scale', async ({ page }) => {
  await openCompress(page)
  const source = await noisyJpeg(page, 640, 640)
  await page.locator('input[type=file]').setInputFiles({ name: 'noise.jpg', mimeType: 'image/jpeg', buffer: source })
  await page.getByLabel('Maximum size').check()
  await page.getByLabel('Custom size').check()
  await page.getByLabel('Size', { exact: true }).fill('1')
  await page.getByLabel('Save as').selectOption('jpeg')
  await compressCurrent(page)
  await expect(page.locator('.result')).toContainText('640 × 640 px')
  await expect(page.locator('.result')).toContainText('Target missed')
  await page.getByLabel('Allow smaller dimensions if the target is not met').check()
  await compressCurrent(page)
  const text = await page.locator('.result').innerText()
  const match = text.match(/(\d+) × (\d+) px/)
  expect(match).toBeTruthy()
  const width = Number(match![1])
  const height = Number(match![2])
  expect(width).toBe(height)
  expect(width).toBeLessThan(Math.round(640 * 0.4))
  expect(width).toBeGreaterThanOrEqual(128)
  await expect(page.locator('.result')).toContainText('Target met')
  const file = await downloadPrimary(page)
  const buffer = await readFile(await file.path())
  expect(buffer.byteLength).toBeLessThanOrEqual(1000)
})

test('C09 Alps conversion reports growth honestly and keeps a feasible WebP target', async ({ page }) => {
  await openCompress(page)
  await page.getByRole('button', { name: /Try .*sample/ }).click()
  await expect(page.locator('#preview')).toBeVisible()
  await page.getByLabel('Maximum size').check()
  await page.getByLabel('Save as').selectOption('png')
  await page.getByLabel('Target preset').selectOption('100 KB')
  await compressCurrent(page)
  await expect(page.locator('.result')).toContainText('PNG')
  await expect(page.locator('.result')).toContainText('621 × 621 px')
  await expect(page.locator('.result')).toContainText(/larger|saved|Same size/)
  await expect(page.locator('.result')).not.toContainText('% saved · Target met')
  const png100 = await downloadPrimary(page)
  expect(png100.suggestedFilename()).toMatch(/\.png$/)
  const png100Bytes = await readFile(await png100.path())
  expect(png100Bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  expect(decodeRgba(png100Bytes)).toMatchObject({ width: 621, height: 621 })
  await page.getByLabel('Target preset').selectOption('20 KB')
  await expect(page.locator('#status')).toContainText('Settings changed')
  await compressCurrent(page)
  await expect(page.locator('.result')).toContainText('PNG')
  await expect(page.locator('.result')).toContainText('621 × 621 px')
  await page.getByLabel('Save as').selectOption('keep')
  await compressCurrent(page)
  const file = await downloadPrimary(page)
  const buffer = await readFile(await file.path())
  expect(buffer.byteLength).toBeLessThanOrEqual(20_000)
  expect(buffer.subarray(0, 4).toString()).toBe('RIFF')
  expect(file.suggestedFilename()).toMatch(/\.webp$/)
  await expect(page.locator('.result')).toContainText('621 × 621 px')
  await expect(page.locator('.result')).toContainText('Target met')
})

function jpegWithOrientation(jpeg: Buffer, orientation: number) {
  const exif = Buffer.alloc(32)
  exif.write('Exif\0\0', 0, 'binary')
  exif.write('II', 6, 'binary')
  exif.writeUInt16LE(42, 8)
  exif.writeUInt32LE(8, 10)
  exif.writeUInt16LE(1, 14)
  exif.writeUInt16LE(0x0112, 16)
  exif.writeUInt16LE(3, 18)
  exif.writeUInt32LE(1, 20)
  exif.writeUInt16LE(orientation, 24)
  const app = Buffer.alloc(4 + exif.length)
  app[0] = 0xff
  app[1] = 0xe1
  app.writeUInt16BE(exif.length + 2, 2)
  exif.copy(app, 4)
  return Buffer.concat([jpeg.subarray(0, 2), app, jpeg.subarray(2)])
}

test('C11 rejects animated files and compresses an oriented JPEG', async ({ page }) => {
  await openCompress(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'loop.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngBytes(8, 8, { animated: true })),
  })
  await expect(page.locator('#notice')).toHaveText("Animated images aren't supported. Choose a still JPG, PNG or WebP image.")
  await page.locator('input[type=file]').setInputFiles({
    name: 'huge.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngBytes(9000, 2)),
  })
  await expect(page.locator('#notice')).toHaveText('This image has too many pixels. Choose one up to 8192 px per side and 32 megapixels.')
  const landscape = await noisyJpeg(page, 80, 40)
  await page.locator('input[type=file]').setInputFiles({
    name: 'turned.jpg',
    mimeType: 'image/jpeg',
    buffer: jpegWithOrientation(landscape, 6),
  })
  await expect(page.locator('#preview')).toBeVisible()
  await page.getByLabel('Save as').selectOption('jpeg')
  const file = await compressAndDownload(page)
  const buffer = await readFile(await file.path())
  expect(buffer.subarray(0, 3).toString('hex')).toBe('ffd8ff')
  await expect(page.locator('.result')).toContainText('40 × 80 px')
})

test('C12 mixed batch keeps per-file results and unique downloads', async ({ page }) => {
  await openCompress(page)
  await page.locator('input[type=file]').setInputFiles(
    Array.from({ length: 21 }, (_, index) => ({
      name: 'extra-' + index + '.png',
      mimeType: 'image/png',
      buffer: Buffer.from(pngBytes(8, 8)),
    })),
  )
  await expect(page.locator('#notice')).toContainText(/up to 20/)
  const jpeg = await noisyJpeg(page, 80, 60)
  const files = [
    ...Array.from({ length: 18 }, (_, index) => ({
      name: index % 2 ? 'dup.png' : 'dup.jpg',
      mimeType: index % 2 ? 'image/png' : 'image/jpeg',
      buffer: index % 2 ? Buffer.from(pngBytes(16, 12, { alpha: true })) : jpeg,
    })),
    {
      name: 'bad.png',
      mimeType: 'image/png',
      buffer: Buffer.from(pngBytes(16, 12, { truncate: true })),
    },
    {
      name: 'miss.jpg',
      mimeType: 'image/jpeg',
      buffer: await noisyJpeg(page, 240, 180),
    },
  ]
  await page.locator('input[type=file]').setInputFiles(files)
  await expect(page.locator('.item')).toHaveCount(20)
  await page.getByLabel('Maximum size').check()
  await page.getByLabel('Custom size').check()
  await page.getByLabel('Size', { exact: true }).fill('1')
  await compressCurrent(page)
  await expect(page.locator('.result')).toHaveCount(20)
  await expect(page.locator('#status')).toContainText(/met/)
  await expect(page.locator('#status')).toContainText(/missed|failed/)
  const includeMisses = page.getByLabel('Include files that missed the target')
  if (await includeMisses.count()) await includeMisses.check()
  const archive = await downloadPrimary(page)
  expect(archive.suggestedFilename()).toBe('pixprepkit-compressed.zip')
  const { unzipSync } = await import('fflate')
  const entries = unzipSync(new Uint8Array(await readFile(await archive.path())))
  const names = Object.keys(entries)
  expect(names.length).toBeGreaterThan(1)
  expect(new Set(names).size).toBe(names.length)
})

test('C13 cancel and settings changes drop stale results', async ({ page }) => {
  await openCompress(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'large.jpg',
    mimeType: 'image/jpeg',
    buffer: await noisyJpeg(page, 1600, 1200),
  })
  await page.getByRole('button', { name: /^Compress/ }).click()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.locator('#status')).toContainText(/Cancel/i)
  await compressCurrent(page)
  await page.getByLabel('Save as').selectOption('webp')
  await expect(page.locator('#status')).toContainText('Settings changed')
  await expect(page.getByRole('button', { name: /^Compress/ })).toBeVisible()
  await compressCurrent(page)
  await page.goto('/')
  await page.goto('/compress-image')
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
  await expect(page.locator('.result')).toHaveCount(0)
})

test('C14 long names, themes and layouts stay usable', async ({ page }) => {
  await openCompress(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'very-long-compress-filename-that-should-not-push-actions-off-screen.jpg',
    mimeType: 'image/jpeg',
    buffer: await noisyJpeg(page, 64, 48),
  })
  await compressCurrent(page)
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  for (const width of [320, 390, 768, 1348]) {
    await page.setViewportSize({ width, height: 900 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
  }
  await page.getByRole('button', { name: 'Result' }).click()
  await expect(page.locator('.result')).toContainText('JPG')
})

test('C15 PNG codecs stay local and off the homepage', async ({ page }) => {
  const homeRequests: string[] = []
  page.on('request', (request) => homeRequests.push(request.url()))
  await page.goto('/')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  expect(homeRequests.some((url) => /oxipng|squoosh_oxipng|\.wasm|png\.worker/.test(url))).toBe(false)
  const compressRequests: string[] = []
  page.on('request', (request) => {
    const url = request.url()
    compressRequests.push(url)
    expect(url.startsWith('http://127.0.0.1:4178/') || url.startsWith('blob:') || url.startsWith('data:')).toBe(true)
  })
  await openCompress(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'photo.jpg',
    mimeType: 'image/jpeg',
    buffer: await noisyJpeg(page, 120, 90),
  })
  await page.getByLabel('Save as').selectOption('jpeg')
  await compressCurrent(page)
  expect(compressRequests.some((url) => /\.wasm|png\.worker/.test(url))).toBe(false)
  await page.getByRole('button', { name: 'Start over' }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'cover.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngBytes(32, 24)),
  })
  await page.getByLabel('Save as').selectOption('keep')
  await compressCurrent(page)
  await expect(page.locator('.result')).toContainText('PNG')
  expect(compressRequests.some((url) => url.includes('127.0.0.1:4178') && /\.wasm|png\.worker|oxipng/.test(url))).toBe(true)
})

async function unzipDownload(file: { path: () => Promise<string | null> }) {
  const { unzipSync } = await import('fflate')
  const buffer = await readFile(await file.path())
  return unzipSync(new Uint8Array(buffer))
}

test('single-image download is a valid image rather than a ZIP', async ({ page }) => {
  await openCompress(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'solo.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngBytes(20, 16)),
  })
  const file = await compressAndDownload(page)
  expect(file.suggestedFilename()).toMatch(/\.png$/)
  expect(file.suggestedFilename()).not.toMatch(/\.zip$/)
  const buffer = await readFile(await file.path())
  expect(buffer.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  await expect(page.getByText(/met ·/)).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Download all/ })).toHaveCount(0)
})

test('six compressed images download as one ZIP of verified outputs', async ({ page }) => {
  await openCompress(page)
  await page.locator('input[type=file]').setInputFiles(
    Array.from({ length: 6 }, (_, index) => ({
      name: 'batch-' + index + '.png',
      mimeType: 'image/png',
      buffer: Buffer.from(pngBytes(18, 14)),
    })),
  )
  await compressCurrent(page)
  await expect(page.locator('form.controls button.primary')).toHaveText('Download all (6)')
  const file = await downloadPrimary(page)
  expect(file.suggestedFilename()).toBe('pixprepkit-compressed.zip')
  const entries = await unzipDownload(file)
  const names = Object.keys(entries)
  expect(names).toHaveLength(6)
  for (const name of names) {
    const bytes = Buffer.from(entries[name]!)
    expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
    expect(decodeRgba(bytes)).toMatchObject({ width: 18, height: 14 })
  }
})

test('ZIP export omits missed targets unless they are included', async ({ page }) => {
  await openCompress(page)
  const jpeg = await noisyJpeg(page, 220, 160)
  await page.locator('input[type=file]').setInputFiles([
    ...Array.from({ length: 5 }, (_, index) => ({
      name: 'small-' + index + '.png',
      mimeType: 'image/png',
      buffer: Buffer.from(pngBytes(12, 10)),
    })),
    { name: 'wide.jpg', mimeType: 'image/jpeg', buffer: jpeg },
  ])
  await page.getByLabel('Maximum size').check()
  await page.getByLabel('Custom size').check()
  await page.getByLabel('Size', { exact: true }).fill('1')
  await compressCurrent(page)
  const missed = await page.locator('.result').filter({ hasText: 'Target missed' }).count()
  expect(missed).toBeGreaterThan(0)
  const first = await downloadPrimary(page)
  const firstEntries = await unzipDownload(first)
  expect(Object.keys(firstEntries)).toHaveLength(6 - missed)
  await page.getByLabel('Include files that missed the target').check()
  const second = await downloadPrimary(page)
  const secondEntries = await unzipDownload(second)
  expect(Object.keys(secondEntries)).toHaveLength(6)
})

test('duplicate ZIP names stay unique and keep the output extension', async ({ page }) => {
  await openCompress(page)
  await page.locator('input[type=file]').setInputFiles([
    { name: 'image.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(10, 10)) },
    { name: 'image.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(11, 10)) },
    { name: 'image.webp', mimeType: 'image/png', buffer: Buffer.from(pngBytes(12, 10)) },
  ])
  await page.getByLabel('Save as').selectOption('png')
  await compressCurrent(page)
  const file = await downloadPrimary(page)
  const names = Object.keys(await unzipDownload(file)).sort()
  expect(names).toEqual(['image-2.png', 'image-3.png', 'image.png'])
})

test('a mixed batch keeps valid images and reports the corrupt file', async ({ page }) => {
  await openCompress(page)
  await page.locator('input[type=file]').setInputFiles([
    ...Array.from({ length: 6 }, (_, index) => ({
      name: 'ok-' + index + '.png',
      mimeType: 'image/png',
      buffer: Buffer.from(pngBytes(14, 10)),
    })),
    { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('not-an-image') },
  ])
  await expect(page.locator('#preview')).toBeVisible()
  await expect(page.getByText('6 images added · 1 file skipped')).toBeVisible()
  await expect(page.getByText("broken.png — This file format isn't supported. Choose a JPG, PNG or WebP image.")).toBeVisible()
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await expect(page.getByText('6 images added · 1 file skipped')).toHaveCount(0)
  await compressCurrent(page)
  await expect(page.locator('.result')).toHaveCount(7)
})

test('an entirely invalid batch stays on the input screen', async ({ page }) => {
  await openCompress(page)
  await page.locator('input[type=file]').setInputFiles([
    { name: 'broken.png', mimeType: 'image/png', buffer: Buffer.from('nope') },
    { name: 'also-bad.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(8, 8, { truncate: true })) },
  ])
  await expect(page.locator('#notice')).toContainText("also-bad.png — This image couldn't be opened. It may be damaged or incomplete. Try another file.")
  await expect(page.getByRole('button', { name: /Open image/ })).toBeVisible()
})

test('twenty valid images compress within the existing batch limit', async ({ page }) => {
  await openCompress(page)
  await page.locator('input[type=file]').setInputFiles(
    Array.from({ length: 20 }, (_, index) => ({
      name: 'tile-' + index + '.png',
      mimeType: 'image/png',
      buffer: Buffer.from(pngBytes(8, 8)),
    })),
  )
  await expect(page.locator('.item')).toHaveCount(20)
  await compressCurrent(page)
  await expect(page.locator('.result')).toHaveCount(20)
  await expect(page.locator('form.controls button.primary')).toHaveText(/Download all \(20\)/)
})

test('Start over restores compressor defaults', async ({ page }) => {
  await openCompress(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'tiny.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngBytes(12, 10)),
  })
  await page.getByLabel('Maximum size').check()
  await page.getByLabel('Save as').selectOption('jpeg')
  await page.getByLabel('Custom size').check()
  await page.getByLabel('Size', { exact: true }).fill('42')
  await page.getByRole('button', { name: 'Start over' }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'tiny.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngBytes(12, 10)),
  })
  await expect(page.getByLabel('Quality')).toBeChecked()
  await expect(page.getByLabel('Maximum size')).not.toBeChecked()
  await expect(page.getByLabel('Save as')).toHaveValue('keep')
  await expect(page.getByLabel('Custom size')).toHaveCount(0)
})

test('target helper text follows the selected limit', async ({ page }) => {
  await openCompress(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'tiny.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngBytes(12, 10)),
  })
  await page.getByLabel('Maximum size').check()
  await expect(page.getByText('Maximum file size is 100,000 bytes.')).toBeVisible()
  await page.getByLabel('Target preset').selectOption('20 KB')
  await expect(page.getByText('Maximum file size is 20,000 bytes.')).toBeVisible()
  await page.getByLabel('Custom size').check()
  await page.getByLabel('Size', { exact: true }).fill('0.931')
  await expect(page.getByText('Maximum file size is 931 bytes.')).toBeVisible()
  await page.getByLabel('Size', { exact: true }).fill('1e2')
  await expect(page.getByText(/Maximum file size is/)).toHaveCount(0)
})

test('JPEG background appears only when flattening is required', async ({ page }) => {
  await openCompress(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'opaque.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngBytes(16, 12)),
  })
  await page.getByLabel('Save as').selectOption('jpeg')
  await expect(page.getByLabel('JPEG background')).toHaveCount(0)
  await page.getByLabel('Save as').selectOption('png')
  await expect(page.getByLabel('JPEG background')).toHaveCount(0)
  await page.getByRole('button', { name: 'Start over' }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'alpha.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngBytes(16, 12, { alpha: true })),
  })
  await page.getByLabel('Save as').selectOption('jpeg')
  await expect(page.getByLabel('JPEG background')).toBeVisible()
})

test('converted Alps download uses the PNG filename', async ({ page }) => {
  await openCompress(page)
  await page.getByRole('button', { name: /Try .*sample/ }).click()
  await page.getByLabel('Save as').selectOption('png')
  await compressCurrent(page)
  await expect(page.getByRole('button', { name: 'Download original Alps.webp' })).toBeVisible()
  const file = await downloadPrimary(page)
  expect(file.suggestedFilename()).toBe('Alps.png')
})

