import { inflateSync } from 'node:zlib'
import { readFile } from 'node:fs/promises'
import { test, expect, type Page } from './ready'
import { pngBytes } from '../unit/fixtures'
import { pdfPageLayout } from '../../app/lib/pdf-layout'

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

function pdfPlacements(buffer: Buffer) {
  const raw = buffer.toString('latin1')
  const streams: string[] = []
  const pattern = /stream\r?\n([\s\S]*?)\r?\nendstream/g
  for (const match of raw.matchAll(pattern)) {
    const payload = Buffer.from(match[1]!, 'latin1')
    try {
      streams.push(inflateSync(payload).toString('latin1'))
    } catch {
      streams.push(payload.toString('latin1'))
    }
  }
  return streams
    .map((stream) => {
      const matrices = [...stream.matchAll(/([0-9.-]+)\s+0\s+0\s+([0-9.-]+)\s+([0-9.-]+)\s+([0-9.-]+)\s+cm/g)]
      const draw = matrices.find((entry) => Number(entry[1]) > 2 && Number(entry[2]) > 2)
      if (!draw) return undefined
      return { w: Number(draw[1]), h: Number(draw[2]), x: Number(draw[3]), y: Number(draw[4]) }
    })
    .filter((value): value is { w: number; h: number; x: number; y: number } => Boolean(value))
}

async function solid(
  page: Page,
  color: string,
  width: number,
  height: number,
  type: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/png',
  alpha = false,
) {
  const bytes = await page.evaluate(async ({ color, width, height, type, alpha }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    if (!alpha) {
      ctx.fillStyle = color
      ctx.fillRect(0, 0, width, height)
    } else {
      ctx.fillStyle = color
      ctx.fillRect(width / 4, height / 4, width / 2, height / 2)
    }
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('blob'))), type, 0.92),
    )
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  }, { color, width, height, type, alpha })
  return Buffer.from(bytes)
}

function withExifOrientation(jpeg: Buffer, orientation: number) {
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

async function downloadPdf(page: Page) {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const file = await download
  expect(file.suggestedFilename().endsWith('.pdf')).toBe(true)
  const buffer = await readFile(await file.path())
  return { file, buffer, parsed: parsePdf(buffer) }
}

async function openPdf(page: Page) {
  await page.goto('/image-to-pdf')
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
}

test('three-page PDF keeps order, page boxes and blocks invalid files', async ({ page }) => {
  await openPdf(page)
  await page.locator('input[type=file]').setInputFiles([
    { name: 'red.png', mimeType: 'image/png', buffer: await solid(page, '#ff0000', 40, 20) },
    { name: 'green.png', mimeType: 'image/png', buffer: await solid(page, '#00ff00', 30, 50) },
    { name: 'blue.png', mimeType: 'image/png', buffer: await solid(page, '#0000ff', 20, 20) },
  ])
  await expect(page.locator('.item')).toHaveCount(3)
  await page.getByLabel('Page size').selectOption('letter')
  await page.getByLabel('Orientation').selectOption('portrait')
  await page.getByRole('button', { name: 'Move page 2 up, green.png' }).click()
  const { parsed } = await downloadPdf(page)
  expect(parsed.boxes).toHaveLength(3)
  expect(parsed.boxes[0]).toMatchObject({ w: 612, h: 792 })

  await page.getByLabel('Margin (mm)').fill('200')
  await page.getByLabel('Margin (mm)').blur()
  await expect(page.locator('#pdf-margin-error')).toContainText(/too large/i)
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeDisabled()
})

test('invalid middle item blocks export and reset clears pages', async ({ page }) => {
  await openPdf(page)
  await page.locator('input[type=file]').setInputFiles([
    { name: 'one.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(16, 12)) },
    { name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(16, 12, { truncate: true })) },
    { name: 'two.png', mimeType: 'image/png', buffer: Buffer.from(pngBytes(18, 10)) },
  ])
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeDisabled()
  await expect(page.getByText('Remove 1 invalid image before downloading your PDF.')).toBeVisible()
  await expect(page.getByText("This image couldn't be opened. It may be damaged or incomplete. Try another file.")).toBeVisible()
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.locator('#preview')).toHaveCount(0)
})

test('Start over restores PDF defaults, samples and the same files', async ({ page }) => {
  await openPdf(page)
  const files = [
    { name: 'one.png', mimeType: 'image/png', buffer: await solid(page, '#cc3333', 40, 20) },
    { name: 'two.png', mimeType: 'image/png', buffer: await solid(page, '#3333cc', 20, 40) },
  ]
  await page.locator('input[type=file]').setInputFiles(files)
  await expect(page.locator('.item')).toHaveCount(2)
  await page.getByLabel('Page size').selectOption('letter')
  await page.getByLabel('Orientation').selectOption('portrait')
  await page.getByLabel('Margin (mm)').fill('15')
  await downloadPdf(page)
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
  await page.locator('input[type=file]').setInputFiles(files)
  await expect(page.getByLabel('Page size')).toHaveValue('a4')
  await expect(page.getByLabel('Orientation')).toHaveValue('auto')
  await expect(page.getByLabel('Margin (mm)')).toHaveValue('10')
  await page.getByRole('button', { name: 'Start over' }).click()
  await page.getByRole('button', { name: /Try .*sample/ }).click()
  await expect(page.locator('.item')).toHaveCount(2)
  await expect(page.getByLabel('Page size')).toHaveValue('a4')
  await expect(page.getByLabel('Margin (mm)')).toHaveValue('10')
  await page.getByRole('button', { name: 'Remove page 1, Alps.webp' }).click()
  await page.getByRole('button', { name: 'Remove page 1, Poppies.webp' }).click()
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
})

test('generated PDF status is invalidated after document changes', async ({ page }) => {
  await openPdf(page)
  await page.locator('input[type=file]').setInputFiles([
    { name: 'one.png', mimeType: 'image/png', buffer: await solid(page, '#aa0000', 40, 24) },
    { name: 'two.png', mimeType: 'image/png', buffer: await solid(page, '#00aa00', 24, 40) },
  ])
  await downloadPdf(page)
  await expect(page.locator('#status')).toContainText('PDF · 2 pages')
  await page.getByRole('button', { name: /^2 two\.png .*Preview page 2$/ }).click()
  await expect(page.locator('#status')).toContainText('PDF · 2 pages')
  await page.getByLabel('Page size').selectOption('letter')
  await expect(page.locator('#status')).toBeEmpty()
  await downloadPdf(page)
  await page.getByLabel('Orientation').selectOption('landscape')
  await expect(page.locator('#status')).toBeEmpty()
  await downloadPdf(page)
  await page.getByLabel('Margin (mm)').fill('0')
  await expect(page.locator('#status')).toBeEmpty()
  await downloadPdf(page)
  await page.getByRole('button', { name: 'Move page 2 up, two.png' }).click()
  await expect(page.locator('#status')).toBeEmpty()
  await downloadPdf(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'three.png',
    mimeType: 'image/png',
    buffer: await solid(page, '#0000aa', 18, 18),
  })
  await expect(page.locator('.item')).toHaveCount(3)
  await expect(page.locator('#status')).toBeEmpty()
  await downloadPdf(page)
  await page.getByRole('button', { name: 'Remove page 3, three.png' }).click()
  await expect(page.locator('#status')).toBeEmpty()
  await expect(page.locator('#file-summary')).toHaveText('2 pages')
})

test('fit mode hides orientation and margin validation recovers', async ({ page }) => {
  await openPdf(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'wide.png',
    mimeType: 'image/png',
    buffer: await solid(page, '#884400', 80, 40),
  })
  await page.getByLabel('Orientation').selectOption('landscape')
  await page.getByLabel('Page size').selectOption('fit')
  await expect(page.getByLabel('Orientation')).toHaveCount(0)
  await expect(page.getByText('Page size and orientation automatically match each image.')).toBeVisible()
  await expect(page.locator('.pdf-preview-caption')).toContainText('Fit image at 96 ppi')
  await page.getByLabel('Page size').selectOption('a4')
  await expect(page.getByLabel('Orientation')).toHaveValue('landscape')
  await page.getByLabel('Margin (mm)').fill('-5')
  await expect(page.getByText('Margin cannot be negative.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeDisabled()
  await page.getByLabel('Margin (mm)').fill('')
  await page.getByLabel('Margin (mm)').blur()
  await expect(page.getByText('Enter a valid margin in millimetres.')).toBeVisible()
  await page.getByLabel('Margin (mm)').fill('10')
  await expect(page.locator('#pdf-margin-error')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeEnabled()
  await page.getByLabel('Margin (mm)').fill('0')
  const { parsed } = await downloadPdf(page)
  expect(parsed.boxes[0]?.w).toBeCloseTo(841.89, 1)
  expect(parsed.boxes[0]?.h).toBeCloseTo(595.28, 1)
})

test('images can be appended, limited and kept when the picker is unused', async ({ page }) => {
  await openPdf(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'same.png',
    mimeType: 'image/png',
    buffer: await solid(page, '#123456', 32, 20),
  })
  await page.getByLabel('Page size').selectOption('letter')
  await page.getByLabel('Margin (mm)').fill('15')
  await page.locator('input[type=file]').setInputFiles({
    name: 'same.png',
    mimeType: 'image/png',
    buffer: await solid(page, '#654321', 20, 32),
  })
  await expect(page.locator('.item')).toHaveCount(2)
  await expect(page.getByLabel('Page size')).toHaveValue('letter')
  await expect(page.getByLabel('Margin (mm)')).toHaveValue('15')
  const extras = []
  for (let i = 0; i < 18; i++) {
    extras.push({
      name: 'extra-' + i + '.png',
      mimeType: 'image/png',
      buffer: await solid(page, '#445566', 8, 8),
    })
  }
  await page.getByRole('button', { name: /^1 same\.png .*Preview page 1$/ }).click()
  await expect(page.locator('.pdf-preview-caption')).toContainText('Page 1 of 2')
  await page.locator('input[type=file]').setInputFiles(extras)
  await expect(page.locator('.item')).toHaveCount(20)
  await expect(page.getByRole('button', { name: 'Add images' })).toHaveCount(0)
  await expect(page.getByText('You can add up to 20 images.')).toBeVisible()
  await page.locator('input[type=file]').setInputFiles({
    name: 'overflow.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngBytes(8, 8)),
  })
  await expect(page.locator('#notice')).toContainText('You can add up to 20 images.')
  await expect(page.locator('.item')).toHaveCount(20)
  await page.getByRole('button', { name: 'Remove page 20, extra-17.png' }).click()
  await expect(page.getByRole('button', { name: 'Add images' })).toBeVisible()
})

test('page rows keep the same height and remove alignment', async ({ page }) => {
  await openPdf(page)
  await page.locator('input[type=file]').setInputFiles([
    { name: 'a.png', mimeType: 'image/png', buffer: await solid(page, '#ff0000', 40, 20) },
    { name: 'b.png', mimeType: 'image/png', buffer: await solid(page, '#00ff00', 30, 50) },
    { name: 'c.png', mimeType: 'image/png', buffer: await solid(page, '#0000ff', 20, 20) },
  ])
  await expect(page.locator('.image-list-row')).toHaveCount(3)
  await expect(page.getByRole('button', { name: 'Move page 1 up, a.png' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Move page 1 down, a.png' })).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Move page 3 up, c.png' })).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Move page 3 down, c.png' })).toBeDisabled()
  await expect(page.locator('.image-list-meta').first()).toHaveText('40 × 20 px')
  const rows = page.locator('.image-list-row')
  const heights = await rows.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height))
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThanOrEqual(1)
  const removeX = await page.locator('.image-list-remove').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().x))
  expect(Math.max(...removeX) - Math.min(...removeX)).toBeLessThanOrEqual(1)
  const moveWidths = await page.locator('.image-list-move').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().width))
  expect(Math.max(...moveWidths) - Math.min(...moveWidths)).toBeLessThanOrEqual(1)
  const clusterWidths = await page.locator('.image-list-actions').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().width))
  expect(Math.max(...clusterWidths) - Math.min(...clusterWidths)).toBeLessThanOrEqual(1)
  const numX = await page.locator('.image-list-num').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().x))
  expect(Math.max(...numX) - Math.min(...numX)).toBeLessThanOrEqual(1)
  const thumbX = await page.locator('.image-list-thumb').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().x))
  expect(Math.max(...thumbX) - Math.min(...thumbX)).toBeLessThanOrEqual(1)
  await page.setViewportSize({ width: 320, height: 720 })
  await expect(page.locator('.image-list-row')).toHaveCount(3)
  const phoneHeights = await rows.evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height))
  expect(Math.max(...phoneHeights) - Math.min(...phoneHeights)).toBeLessThanOrEqual(1)
  const phoneRemoveX = await page.locator('.image-list-remove').evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().x))
  expect(Math.max(...phoneRemoveX) - Math.min(...phoneRemoveX)).toBeLessThanOrEqual(1)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
})

test('page list reorders by buttons and pointer drag without losing the active page', async ({ page }) => {
  await openPdf(page)
  await page.locator('input[type=file]').setInputFiles([
    { name: 'a.png', mimeType: 'image/png', buffer: await solid(page, '#ff0000', 40, 20) },
    { name: 'b.png', mimeType: 'image/png', buffer: await solid(page, '#00ff00', 30, 50) },
    { name: 'c.png', mimeType: 'image/png', buffer: await solid(page, '#0000ff', 20, 20) },
  ])
  await page.getByRole('button', { name: /^2 b\.png .*Preview page 2$/ }).click()
  await page.getByRole('button', { name: 'Move page 1 down, a.png' }).click()
  await expect(page.locator('.image-list-name').nth(0)).toHaveText('b.png')
  await expect(page.locator('.pdf-preview-caption')).toContainText('Page 1 of 3')
  await page.getByRole('button', { name: 'Move page 2 down, a.png' }).click()
  await expect(page.locator('.image-list-name')).toHaveText(['b.png', 'c.png', 'a.png'])
  await page.getByRole('button', { name: 'Move page 3 up, a.png' }).click()
  await expect(page.locator('.image-list-name')).toHaveText(['b.png', 'a.png', 'c.png'])
  const first = page.getByRole('button', { name: 'Reorder page 1, b.png' })
  const last = page.locator('.image-list-row').nth(2)
  const from = await first.boundingBox()
  const to = await last.boundingBox()
  expect(from && to).toBeTruthy()
  await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2)
  await page.mouse.down()
  await page.mouse.move(to!.x + to!.width / 2, to!.y + to!.height / 2, { steps: 8 })
  await page.mouse.up()
  await expect(page.locator('.image-list-name').nth(2)).toHaveText('b.png')
  const cancelFrom = await page.getByRole('button', { name: 'Reorder page 1, a.png' }).boundingBox()
  const cancelTo = await page.locator('.image-list-row').nth(2).boundingBox()
  expect(cancelFrom && cancelTo).toBeTruthy()
  await page.mouse.move(cancelFrom!.x + cancelFrom!.width / 2, cancelFrom!.y + cancelFrom!.height / 2)
  await page.mouse.down()
  await page.mouse.move(cancelTo!.x + 8, cancelTo!.y + 8, { steps: 4 })
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.locator('.image-list-name')).toHaveText(['a.png', 'c.png', 'b.png'])
  const { parsed } = await downloadPdf(page)
  expect(parsed.boxes).toHaveLength(3)
})

test('preview layout matches generated PDF geometry', async ({ page }) => {
  await openPdf(page)
  const wide = await solid(page, '#ff0000', 800, 400, 'image/jpeg')
  const tall = await solid(page, '#0000ff', 300, 600, 'image/png', true)
  const square = await solid(page, '#00aa00', 240, 240, 'image/webp')
  const rotate = withExifOrientation(await solid(page, '#aa5500', 500, 250, 'image/jpeg'), 6)
  await page.locator('input[type=file]').setInputFiles([
    { name: 'wide.jpg', mimeType: 'image/jpeg', buffer: wide },
    { name: 'tall.png', mimeType: 'image/png', buffer: tall },
    { name: 'square.webp', mimeType: 'image/webp', buffer: square },
    { name: 'rotate.jpg', mimeType: 'image/jpeg', buffer: rotate },
  ])
  await expect(page.locator('.item')).toHaveCount(4)
  await expect(page.locator('.pdf-preview-caption')).toHaveText('Page 1 of 4 · A4 Landscape')
  await page.getByRole('button', { name: /^2 tall\.png .*Preview page 2$/ }).click()
  await expect(page.locator('.pdf-preview-caption')).toHaveText('Page 2 of 4 · A4 Portrait')
  const previewBox = await page.locator('.pdf-page').boundingBox()
  const imageBox = await page.locator('.pdf-page img').boundingBox()
  expect(previewBox && imageBox).toBeTruthy()
  expect(previewBox!.height).toBeGreaterThan(previewBox!.width)
  const layout = pdfPageLayout({ w: 300, h: 600 }, 'a4', 'auto', 10)
  expect(imageBox!.width / previewBox!.width).toBeCloseTo(layout.imageWidth / layout.pageWidth, 1)
  await page.getByLabel('Page size').selectOption('letter')
  await page.getByLabel('Orientation').selectOption('landscape')
  await page.getByLabel('Margin (mm)').fill('0')
  await page.getByRole('button', { name: /^1 wide\.jpg .*Preview page 1$/ }).click()
  await expect(page.locator('.pdf-preview-caption')).toHaveText('Page 1 of 4 · US Letter Landscape')
  const letter = await downloadPdf(page)
  expect(letter.parsed.boxes).toHaveLength(4)
  expect(letter.parsed.boxes[0]?.w).toBeCloseTo(792, 1)
  expect(letter.parsed.boxes[0]?.h).toBeCloseTo(612, 1)

  await page.getByLabel('Page size').selectOption('fit')
  await page.getByLabel('Margin (mm)').fill('0')
  const fit = await downloadPdf(page)
  expect(fit.parsed.boxes[0]?.w).toBeCloseTo(600, 1)
  expect(fit.parsed.boxes[0]?.h).toBeCloseTo(300, 1)
  expect(fit.parsed.boxes[1]?.w).toBeCloseTo(225, 1)
  expect(fit.parsed.boxes[1]?.h).toBeCloseTo(450, 1)
  expect(fit.parsed.boxes[2]?.w).toBeCloseTo(180, 1)
  expect(fit.parsed.boxes[2]?.h).toBeCloseTo(180, 1)
  expect(fit.parsed.boxes[3]?.w).toBeCloseTo(187.5, 1)
  expect(fit.parsed.boxes[3]?.h).toBeCloseTo(375, 1)
  const placed = pdfPlacements(fit.buffer)
  expect(placed.length).toBeGreaterThan(0)
  expect(placed[0]?.x).toBeCloseTo(0, 1)
  expect(placed[0]?.y).toBeCloseTo(0, 1)

  await page.getByLabel('Margin (mm)').fill('10')
  const fitMargin = await downloadPdf(page)
  const expected = pdfPageLayout({ w: 800, h: 400 }, 'fit', 'auto', 10)
  expect(fitMargin.parsed.boxes[0]?.w).toBeCloseTo(expected.pageWidth, 1)
  expect(fitMargin.parsed.boxes[0]?.h).toBeCloseTo(expected.pageHeight, 1)

  await page.getByLabel('Page size').selectOption('a4')
  await page.getByLabel('Orientation').selectOption('portrait')
  await page.getByLabel('Margin (mm)').fill('15')
  await page.getByRole('button', { name: 'Remove page 4, rotate.jpg' }).click()
  await page.getByRole('button', { name: 'Remove page 3, square.webp' }).click()
  await page.getByRole('button', { name: 'Remove page 2, tall.png' }).click()
  await expect(page.locator('#file-summary')).toHaveText('1 page')
  const single = await downloadPdf(page)
  expect(single.parsed.boxes).toHaveLength(1)
  expect(single.parsed.boxes[0]?.w).toBeCloseTo(595.28, 1)
  expect(single.parsed.boxes[0]?.h).toBeCloseTo(841.89, 1)
  await expect(page.locator('#status')).toContainText('PDF · 1 page')
})

test('invalid files stay removable and mixed valid uploads remain', async ({ page }) => {
  await openPdf(page)
  await page.locator('input[type=file]').setInputFiles({
    name: 'ok.png',
    mimeType: 'image/png',
    buffer: Buffer.from(pngBytes(16, 12)),
  })
  await expect(page.locator('.item')).toHaveCount(1)
  await page.locator('input[type=file]').setInputFiles([
    { name: 'empty.png', mimeType: 'image/png', buffer: Buffer.alloc(0) },
    { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not an image') },
  ])
  await expect(page.locator('.item')).toHaveCount(3)
  await expect(page.getByText('This file is empty. Choose a valid image.')).toBeVisible()
  await expect(page.getByText("This file format isn't supported. Choose a JPG, PNG or WebP image.")).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: 'Remove page 3, notes.txt' }).click()
  await page.getByRole('button', { name: 'Remove page 2, empty.png' }).click()
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeEnabled()
  await downloadPdf(page)
})
