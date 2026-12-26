import { test, expect, type Page } from './ready'
import { pngBytes } from '../unit/fixtures'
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
