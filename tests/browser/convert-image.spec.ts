import { test, expect, type Page } from './ready'
import { pngBytes, pngHiddenRgbBytes } from '../unit/fixtures'
import { readFile } from 'node:fs/promises'
import { unzipSync } from 'fflate'

async function solid(page: Page, type: 'image/png' | 'image/jpeg' | 'image/webp', width = 40, height = 20) {
  const bytes = await page.evaluate(async ({ type, width, height }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#225588'
    ctx.fillRect(0, 0, width, height)
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('blob'))), type, 0.92),
    )
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  }, { type, width, height })
  return Buffer.from(bytes)
}

async function downloadFile(page: Page) {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const file = await download
  const buffer = await readFile(await file.path())
  return { name: file.suggestedFilename(), buffer }
}

test('PNG to JPEG fills transparency and keeps dimensions', async ({ page }) => {
  const leak: string[] = []
  page.on('request', (request) => {
    if (request.method() !== 'GET') leak.push(request.method())
  })
  await page.goto('/convert-image')
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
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
  await page.getByLabel('Convert to').selectOption('jpeg')
  await page.getByLabel('JPEG background').evaluate((el: HTMLInputElement) => {
    el.value = '#ff0000'
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  const file = await downloadFile(page)
  expect(file.name.endsWith('.jpg')).toBe(true)
  expect(file.buffer.subarray(0, 3).toString('hex')).toBe('ffd8ff')
  const pixel = await page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)], { type: 'image/jpeg' }))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return { w: bitmap.width, h: bitmap.height, px: [...ctx.getImageData(12, 12, 1, 1).data] }
  }, [...file.buffer])
  expect(pixel).toMatchObject({ w: 24, h: 24 })
  expect(pixel.px[0]).toBeGreaterThan(200)
  expect(pixel.px[1]).toBeLessThan(40)
  expect(leak).toEqual([])
})

test('JPEG to PNG, WebP bytes, PNG hides quality', async ({ page }) => {
  await page.goto('/convert-image')
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
  await page.locator('input[type=file]').setInputFiles({
    name: 'photo.jpg',
    mimeType: 'image/jpeg',
    buffer: await solid(page, 'image/jpeg'),
  })
  await page.getByLabel('Convert to').selectOption('png')
  await expect(page.locator('input[name=quality]')).toHaveCount(0)
  let file = await downloadFile(page)
  expect(file.name.endsWith('.png')).toBe(true)
  expect(file.buffer.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')

  await page.getByRole('button', { name: 'Start over' }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'alpha.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngBytes(16, 12, { alpha: true })),
  })
  await page.getByLabel('Convert to').selectOption('webp')
  file = await downloadFile(page)
  expect(file.name.endsWith('.webp')).toBe(true)
  expect(file.buffer.subarray(0, 4).toString()).toBe('RIFF')
  expect(file.buffer.subarray(8, 12).toString()).toBe('WEBP')
})

test('mixed batch reports a corrupt file and reset clears the editor', async ({ page }) => {
  await page.goto('/convert-image')
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
  await page.locator('input[type=file]').setInputFiles([
    { name: 'one.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(12, 10)) },
    { name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(12, 10, { truncate: true })) },
    { name: 'two.jpg', mimeType: 'image/jpeg', buffer: await solid(page, 'image/jpeg', 18, 14) },
  ])
  await expect(page.locator('.item')).toHaveCount(3)
  await page.getByLabel('Convert to').selectOption('png')
  const archive = await downloadFile(page)
  expect(archive.name).toBe('pixprepkit-converted.zip')
  const entries = unzipSync(new Uint8Array(archive.buffer))
  expect(Object.keys(entries).sort()).toEqual(['one-pixprep.png', 'two-pixprep.png'])
  await expect(page.locator('#status')).toContainText('failed')
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.locator('#preview')).toHaveCount(0)
})

test('duplicate convert names stay unique inside one ZIP', async ({ page }) => {
  await page.goto('/convert-image')
  await page.locator('input[type=file]').setInputFiles([
    { name: 'image.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(10, 10)) },
    { name: 'image.jpg', mimeType: 'image/jpeg', buffer: await solid(page, 'image/jpeg', 11, 10) },
  ])
  await page.getByLabel('Convert to').selectOption('png')
  const archive = await downloadFile(page)
  expect(archive.name).toBe('pixprepkit-converted.zip')
  const names = Object.keys(unzipSync(new Uint8Array(archive.buffer))).sort()
  expect(names).toEqual(['image-pixprep-2.png', 'image-pixprep.png'])
})

test('convert direct visit, keyboard, phone and image-first entry', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/convert-image')
  await page.getByRole('button', { name: /Try .*sample/ }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#preview')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.goto('/')
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Open image' }).click()
  await (await chooser).setFiles('public/assets/print-1.webp')
  await page.getByRole('dialog').getByText('Convert Image').click()
  await expect(page.locator('#preview')).toBeVisible()
})

async function openConvert(page: Page) {
  await page.goto('/convert-image')
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
}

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

test('Start over restores convert defaults and clears previous results', async ({ page }) => {
  await openConvert(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'photo.jpg',
    mimeType: 'image/jpeg',
    buffer: await solid(page, 'image/jpeg'),
  })
  await page.getByLabel('Convert to').selectOption('jpeg')
  await page.locator('input[name=quality]').fill('40')
  await page.getByLabel('JPEG background').evaluate((el: HTMLInputElement) => {
    el.value = '#ff0000'
    el.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await page.getByLabel('Keep the original file when it is already the selected format').check()
  await downloadFile(page)
  await expect(page.getByText('Original kept')).toBeVisible()
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.locator('#preview')).toHaveCount(0)
  await page.locator('input[type=file]').setInputFiles({
    name: 'photo.jpg',
    mimeType: 'image/jpeg',
    buffer: await solid(page, 'image/jpeg'),
  })
  await expect(page.getByLabel('Convert to')).toHaveValue('png')
  await expect(page.locator('input[name=quality]')).toHaveCount(0)
  await page.getByLabel('Convert to').selectOption('jpeg')
  await expect(page.locator('input[name=quality]')).toHaveValue('90')
  await expect(page.getByLabel('JPEG background')).toHaveValue('#ffffff')
  await expect(page.getByLabel('Keep the original file when it is already the selected format')).not.toBeChecked()
  await expect(page.locator('.result')).toHaveCount(0)
  await expect(page.locator('.error')).toHaveCount(0)
})

test('the same file and sample images work after Start over', async ({ page }) => {
  await openConvert(page)
  const photo = await solid(page, 'image/png')
  await page.locator('input[type=file]').setInputFiles({ name: 'same.png', mimeType: 'image/png', buffer: photo })
  await page.getByLabel('Convert to').selectOption('webp')
  await page.getByRole('button', { name: 'Start over' }).click()
  await page.locator('input[type=file]').setInputFiles({ name: 'same.png', mimeType: 'image/png', buffer: photo })
  await expect(page.locator('#preview')).toBeVisible()
  await expect(page.getByLabel('Convert to')).toHaveValue('png')
  await page.getByRole('button', { name: 'Start over' }).click()
  await page.getByRole('button', { name: /Try .*sample/ }).click()
  await expect(page.locator('#preview')).toBeVisible()
  await expect(page.getByLabel('Convert to')).toHaveValue('png')
})

test('switching previews keeps conversion settings', async ({ page }) => {
  await openConvert(page)
  await page.locator('input[type=file]').setInputFiles([
    { name: 'one.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(12, 10)) },
    { name: 'two.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(14, 10)) },
  ])
  await page.getByLabel('Convert to').selectOption('jpeg')
  await page.locator('input[name=quality]').fill('55')
  await page.getByRole('button', { name: /^two\.png .*Preview image$/ }).click()
  await expect(page.getByLabel('Convert to')).toHaveValue('jpeg')
  await expect(page.locator('input[name=quality]')).toHaveValue('55')
})

test('conversion controls follow keep-original batch scenarios', async ({ page }) => {
  await openConvert(page)
  const jpeg = await solid(page, 'image/jpeg')
  const png = Buffer.from(pngBytes(16, 12))
  const webp = await solid(page, 'image/webp')
  const quality = page.locator('input[name=quality]')
  const keep = page.getByLabel('Keep the original file when it is already the selected format')

  await page.locator('input[type=file]').setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: jpeg })
  await page.getByLabel('Convert to').selectOption('jpeg')
  await keep.check()
  await expect(quality).toBeDisabled()
  await expect(page.getByLabel('JPEG background')).toBeDisabled()
  await expect(page.getByText("Original files will be kept unchanged. Quality settings won't apply.")).toBeVisible()
  await keep.uncheck()
  await expect(quality).toBeEnabled()
  await expect(page.getByLabel('JPEG background')).toBeEnabled()

  await page.getByRole('button', { name: 'Start over' }).click()
  await page.locator('input[type=file]').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: png })
  await page.getByLabel('Convert to').selectOption('jpeg')
  await keep.check()
  await expect(quality).toBeEnabled()
  await expect(page.getByLabel('JPEG background')).toBeEnabled()

  await page.getByRole('button', { name: 'Start over' }).click()
  await page.locator('input[type=file]').setInputFiles({ name: 'photo.webp', mimeType: 'image/webp', buffer: webp })
  await page.getByLabel('Convert to').selectOption('webp')
  await keep.check()
  await expect(quality).toBeDisabled()
  await keep.uncheck()
  await expect(quality).toBeEnabled()

  await page.getByRole('button', { name: 'Start over' }).click()
  await page.locator('input[type=file]').setInputFiles([
    { name: 'one.jpg', mimeType: 'image/jpeg', buffer: jpeg },
    { name: 'two.png', mimeType: 'image/png', buffer: png },
  ])
  await page.getByLabel('Convert to').selectOption('jpeg')
  await keep.check()
  await expect(quality).toBeEnabled()
  await expect(page.getByText('Images already in the selected format will be kept unchanged. Conversion settings apply to the remaining images.')).toBeVisible()

  await page.getByRole('button', { name: 'Start over' }).click()
  await page.locator('input[type=file]').setInputFiles([
    { name: 'one.jpg', mimeType: 'image/jpeg', buffer: jpeg },
    { name: 'two.jpg', mimeType: 'image/jpeg', buffer: jpeg },
  ])
  await page.getByLabel('Convert to').selectOption('jpeg')
  await keep.check()
  await expect(quality).toBeDisabled()

  await page.getByRole('button', { name: 'Start over' }).click()
  await page.locator('input[type=file]').setInputFiles([
    { name: 'one.jpg', mimeType: 'image/jpeg', buffer: jpeg },
    { name: 'two.webp', mimeType: 'image/webp', buffer: webp },
  ])
  await page.getByLabel('Convert to').selectOption('webp')
  await keep.check()
  await expect(quality).toBeEnabled()

  await page.getByLabel('Convert to').selectOption('png')
  await expect(quality).toHaveCount(0)
  await keep.uncheck()
  await expect(quality).toHaveCount(0)
})

test('invalid files do not affect conversion control availability', async ({ page }) => {
  await openConvert(page)
  await page.locator('input[type=file]').setInputFiles([
    { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: await solid(page, 'image/jpeg') },
    { name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(12, 10, { truncate: true })) },
  ])
  await page.getByLabel('Convert to').selectOption('jpeg')
  await page.getByLabel('Keep the original file when it is already the selected format').check()
  await expect(page.locator('input[name=quality]')).toBeDisabled()
  await expect(page.getByText("This image couldn't be opened. It may be damaged or incomplete. Try another file.")).toBeVisible()
})

test('specific validation messages stay visible and removable', async ({ page }) => {
  await openConvert(page)
  await page.locator('input[type=file]').setInputFiles([
    { name: 'empty.png', mimeType: 'image/png', buffer: Buffer.alloc(0) },
    { name: 'anim.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(8, 8, { animated: true })) },
    { name: 'notes.gif', mimeType: 'image/gif', buffer: Buffer.from('GIF89a-not-supported') },
    { name: 'ok.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(10, 10)) },
  ])
  await expect(page.getByText("This file is empty. Choose a valid image.")).toHaveCount(1)
  await expect(page.getByText("Animated images aren't supported. Choose a still JPG, PNG or WebP image.")).toHaveCount(1)
  await expect(page.getByText("This file format isn't supported. Choose a JPG, PNG or WebP image.")).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Remove empty.png' })).toBeVisible()
  await page.getByRole('button', { name: 'Remove empty.png' }).click()
  await expect(page.getByText("This file is empty. Choose a valid image.")).toHaveCount(0)
  await expect(page.locator('.item')).toHaveCount(3)

  await page.getByRole('button', { name: 'Start over' }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'bad.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngBytes(12, 10, { truncate: true })),
  })
  await expect(page.getByText("This image couldn't be opened. It may be damaged or incomplete. Try another file.")).toBeVisible()
  await expect(page.locator('#preview')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeDisabled()
})

test('removing images updates the batch, preview and ZIP contents', async ({ page }) => {
  await openConvert(page)
  await page.locator('input[type=file]').setInputFiles([
    { name: 'one.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(12, 10)) },
    { name: 'two.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(14, 11)) },
    { name: 'three.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(16, 12)) },
    { name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(12, 10, { truncate: true })) },
  ])
  await page.getByRole('button', { name: /^two\.png .*Preview image$/ }).click()
  await page.getByRole('button', { name: 'Remove two.png' }).click()
  await expect(page.locator('.item')).toHaveCount(3)
  await expect(page.locator('.item.selected')).toContainText('three.png')
  await page.getByRole('button', { name: 'Remove one.png' }).click()
  await page.getByRole('button', { name: 'Remove bad.png' }).click()
  await expect(page.locator('.item')).toHaveCount(1)
  await page.getByLabel('Convert to').selectOption('jpeg')
  const first = await downloadFile(page)
  expect(first.name.endsWith('.jpg')).toBe(true)

  await page.getByRole('button', { name: 'Start over' }).click()
  await page.locator('input[type=file]').setInputFiles([
    { name: 'one.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(12, 10)) },
    { name: 'two.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(14, 11)) },
    { name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(12, 10, { truncate: true })) },
  ])
  await page.getByLabel('Convert to').selectOption('png')
  const archive = await downloadFile(page)
  expect(Object.keys(unzipSync(new Uint8Array(archive.buffer))).sort()).toEqual(['one-pixprep.png', 'two-pixprep.png'])
  await page.getByRole('button', { name: 'Remove one.png' }).click()
  await expect(page.getByRole('button', { name: 'Download two-pixprep.png' })).toHaveCount(0)
  await expect(page.locator('form.controls button.primary')).toHaveText('Download')
  const remaining = await downloadFile(page)
  expect(remaining.name).toBe('two-pixprep.png')

  await page.getByRole('button', { name: 'Remove two.png' }).click()
  await expect(page.locator('.item')).toHaveCount(1)
  await expect(page.getByText("This image couldn't be opened. It may be damaged or incomplete. Try another file.")).toBeVisible()
  await expect(page.locator('#preview')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: 'Remove bad.png' }).click()
  await expect(page.getByRole('button', { name: /Open image/ })).toBeVisible()
  await expect(page.getByLabel('Convert to')).toHaveCount(0)
})

test('duplicate individual downloads keep unique accessible names', async ({ page }) => {
  await openConvert(page)
  await page.locator('input[type=file]').setInputFiles([
    { name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(10, 10)) },
    { name: 'logo.jpg', mimeType: 'image/jpeg', buffer: await solid(page, 'image/jpeg', 11, 10) },
    { name: 'logo.webp', mimeType: 'image/webp', buffer: await solid(page, 'image/webp', 12, 10) },
  ])
  await page.getByLabel('Convert to').selectOption('jpeg')
  const archive = await downloadFile(page)
  expect(Object.keys(unzipSync(new Uint8Array(archive.buffer))).sort()).toEqual([
    'logo-pixprep-2.jpg',
    'logo-pixprep-3.jpg',
    'logo-pixprep.jpg',
  ])
  await expect(page.getByRole('button', { name: 'Download logo-pixprep.jpg' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download logo-pixprep-2.jpg' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download logo-pixprep-3.jpg' })).toBeVisible()
  const one = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download logo-pixprep-2.jpg' }).click()
  expect((await one).suggestedFilename()).toBe('logo-pixprep-2.jpg')
  await page.getByLabel('Convert to').selectOption('png')
  await expect(page.getByRole('button', { name: 'Download logo-pixprep-2.jpg' })).toHaveCount(0)
})

test('conversion keeps original bytes, orientation, alpha and stale-result protection', async ({ page }) => {
  await openConvert(page)
  const original = await solid(page, 'image/png', 24, 16)
  await page.locator('input[type=file]').setInputFiles({ name: 'same.png', mimeType: 'image/png', buffer: original })
  await page.getByLabel('Keep the original file when it is already the selected format').check()
  const kept = await downloadFile(page)
  expect(kept.buffer.equals(original)).toBe(true)

  await page.getByRole('button', { name: 'Start over' }).click()
  const oriented = jpegWithOrientation(await solid(page, 'image/jpeg', 40, 20), 6)
  await page.locator('input[type=file]').setInputFiles({ name: 'phone.jpg', mimeType: 'image/jpeg', buffer: oriented })
  await page.getByLabel('Convert to').selectOption('png')
  const png = await downloadFile(page)
  const size = await page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)], { type: 'image/png' }))
    return { w: bitmap.width, h: bitmap.height }
  }, [...png.buffer])
  expect(size).toEqual({ w: 20, h: 40 })

  await page.getByRole('button', { name: 'Start over' }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'alpha.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngBytes(16, 12, { alpha: true })),
  })
  const keptAlpha = await downloadFile(page)
  const alpha = await page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)], { type: 'image/png' }))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return [...ctx.getImageData(0, 6, 1, 1).data]
  }, [...keptAlpha.buffer])
  expect(alpha[3]).toBe(0)

  await page.getByRole('button', { name: 'Start over' }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'semi.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngHiddenRgbBytes()),
  })
  const semi = await downloadFile(page)
  const semiAlpha = await page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)], { type: 'image/png' }))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return [...ctx.getImageData(1, 0, 1, 1).data]
  }, [...semi.buffer])
  expect(semiAlpha[3]).toBe(128)

  await page.getByLabel('Convert to').selectOption('jpeg')
  await page.locator('input[name=quality]').fill('90')
  const high = await downloadFile(page)
  await page.locator('input[name=quality]').fill('40')
  await expect(page.getByText('Settings changed. Convert again to update the result.')).toBeVisible()
  await expect(page.getByRole('button', { name: /Download alpha-pixprep/ })).toHaveCount(0)
  const low = await downloadFile(page)
  expect(high.buffer.equals(low.buffer)).toBe(false)
})

test('convert layout stays usable at representative widths', async ({ page }) => {
  const longName = 'very-long-travel-photo-from-the-alps-and-a-festival-weekend-in-the-mountains.png'
  for (const width of [320, 375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await openConvert(page)
    await page.locator('input[type=file]').setInputFiles([
      { name: longName, mimeType: 'image/png', buffer: Buffer.from(pngBytes(18, 12)) },
      { name: 'pair.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(10, 10)) },
    ])
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    await expect(page.getByRole('button', { name: new RegExp('^' + longName + ' .*Preview image$') })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Remove ' + longName })).toBeVisible()
    await page.getByRole('button', { name: 'Remove ' + longName }).focus()
    await expect(page.getByRole('button', { name: 'Remove ' + longName })).toBeFocused()
  }
})
