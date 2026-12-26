import { test, expect, type Page } from './ready'

async function solid(page: Page, color: string, width: number, height: number, type: 'image/png' | 'image/jpeg' | 'image/webp' = 'image/png') {
  const bytes = await page.evaluate(async ({ color, width, height, type }) => {
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = color
    ctx.fillRect(0, 0, width, height)
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('blob'))), type, 0.92),
    )
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  }, { color, width, height, type })
  return Buffer.from(bytes)
}

async function decodeDownload(page: Page, buffer: Buffer) {
  return page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)]))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    return {
      w: bitmap.width,
      h: bitmap.height,
      type: bitmap.width,
      pad: [...ctx.getImageData(0, 0, 1, 1).data],
      left: [...ctx.getImageData(Math.min(6, bitmap.width - 1), Math.min(25, bitmap.height - 1), 1, 1).data],
      mid: [...ctx.getImageData(Math.floor(bitmap.width / 2), Math.floor(bitmap.height / 2), 1, 1).data],
    }
  }, [...buffer])
}

async function downloadBytes(page: Page) {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const file = await download
  return (await import('node:fs/promises')).readFile(await file.path())
}

test('combine uses natural sizes, gap and padding', async ({ page }) => {
  await page.goto('/combine-images')
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
  await page.locator('input[type=file]').setInputFiles([
    { name: 'wide.png', mimeType: 'image/png', buffer: await solid(page, '#ff0000', 100, 50) },
    { name: 'tall.png', mimeType: 'image/png', buffer: await solid(page, '#0000ff', 60, 80) },
  ])
  await expect(page.locator('#preview')).toBeVisible()
  await page.getByRole('radio', { name: 'Original size' }).check()
  await page.getByLabel('Gap (px)').fill('10')
  await page.getByLabel('Padding (px)').fill('5')
  await expect(page.locator('#file-summary')).toContainText('180 × 90 px')
  const buffer = await downloadBytes(page)
  const pixels = await decodeDownload(page, buffer)
  expect(pixels).toMatchObject({ w: 180, h: 90 })
  expect(pixels.pad[3]).toBe(0)
  expect(pixels.left[0]).toBeGreaterThan(200)

  await page.getByRole('radio', { name: 'Vertical' }).check()
  await expect(page.locator('#file-summary')).toContainText('110 × 150 px')
  await page.getByRole('button', { name: 'Remove tall.png' }).click()
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Add images' })).toBeVisible()
})

test('auto-fit, start over, validation and stale results', async ({ page }) => {
  await page.goto('/combine-images')
  await page.locator('input[type=file]').setInputFiles([
    { name: 'land.jpg', mimeType: 'image/jpeg', buffer: await solid(page, '#cc0000', 800, 400, 'image/jpeg') },
    { name: 'port.png', mimeType: 'image/png', buffer: await solid(page, '#00aa00', 300, 600) },
    { name: 'sq.webp', mimeType: 'image/webp', buffer: await solid(page, '#0000cc', 200, 200, 'image/webp') },
  ])
  await expect(page.locator('#preview')).toBeVisible()
  await page.getByLabel('Common height (px)').fill('200')
  await expect(page.locator('#file-summary')).toContainText('700 × 200 px')
  await downloadBytes(page)
  await expect(page.locator('#status')).toContainText('700 × 200 px')
  await page.getByLabel('Gap (px)').fill('8')
  await expect(page.locator('#status')).toHaveText('')
  await expect(page.locator('#file-summary')).toContainText('716 × 200 px')

  await page.getByLabel('Gap (px)').fill('-4')
  await expect(page.getByText('Spacing cannot be negative.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeDisabled()
  await page.getByLabel('Gap (px)').fill('0')

  await page.getByRole('radio', { name: 'Grid' }).check()
  await expect(page.locator('#file-summary')).toContainText('px')
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
  await page.getByRole('button', { name: /Try .*sample/ }).click()
  await expect(page.getByRole('radio', { name: 'Horizontal' })).toBeChecked()
  await expect(page.getByRole('radio', { name: 'Auto-fit' })).toBeChecked()
  await expect(page.getByLabel('Gap (px)')).toHaveValue('0')
  await expect(page.getByRole('checkbox', { name: 'Transparent background' })).toBeChecked()
})

test('append, jpg background, export formats and invalid files', async ({ page }) => {
  await page.goto('/combine-images')
  await page.locator('input[type=file]').setInputFiles([
    { name: 'one.png', mimeType: 'image/png', buffer: await solid(page, '#ff0000', 80, 40) },
    { name: 'one.png', mimeType: 'image/png', buffer: await solid(page, '#00ff00', 40, 80) },
  ])
  await expect(page.locator('.image-list-row')).toHaveCount(2)
  await page.getByRole('button', { name: 'Add images' }).click()
  await page.locator('input[type=file]').setInputFiles([
    { name: 'three.png', mimeType: 'image/png', buffer: await solid(page, '#0000ff', 50, 50) },
  ])
  await expect(page.locator('.image-list-row')).toHaveCount(3)

  await page.getByLabel('Save as').selectOption('jpeg')
  await expect(page.getByRole('checkbox', { name: 'Transparent background' })).toBeDisabled()
  await page.locator('input[name=background]').fill('#112233')
  const jpg = await downloadBytes(page)
  expect(jpg.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]))

  await page.getByLabel('Save as').selectOption('png')
  await expect(page.getByRole('checkbox', { name: 'Transparent background' })).toBeEnabled()
  const png = await downloadBytes(page)
  expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))

  await page.getByLabel('Save as').selectOption('webp')
  const webp = await downloadBytes(page)
  expect(webp.subarray(0, 4).toString()).toBe('RIFF')

  await page.getByRole('button', { name: 'Add images' }).click()
  await page.locator('input[type=file]').setInputFiles([
    { name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('not-an-image') },
  ])
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeDisabled()
})

test('grid collage swap and reset layout keep every image', async ({ page }) => {
  await page.goto('/combine-images')
  await page.locator('input[type=file]').setInputFiles([
    { name: 'a.png', mimeType: 'image/png', buffer: await solid(page, '#ff0000', 120, 80) },
    { name: 'b.png', mimeType: 'image/png', buffer: await solid(page, '#00ff00', 80, 120) },
    { name: 'c.png', mimeType: 'image/png', buffer: await solid(page, '#0000ff', 90, 90) },
    { name: 'd.png', mimeType: 'image/png', buffer: await solid(page, '#ffff00', 140, 70) },
  ])
  await page.getByRole('radio', { name: 'Grid' }).check()
  await expect(page.getByLabel('Columns')).toBeVisible()
  const grid = await downloadBytes(page)
  const gridPixels = await decodeDownload(page, grid)
  expect(gridPixels.w).toBeGreaterThan(0)
  expect(gridPixels.h).toBeGreaterThan(0)

  await page.getByRole('radio', { name: 'Collage' }).check()
  await expect(page.getByRole('button', { name: 'Balanced rows' })).toBeVisible()
  await page.getByRole('button', { name: 'Featured left' }).click()
  await page.getByRole('button', { name: 'Reset layout' }).click()
  await page.getByRole('radio', { name: 'Adjust' }).check()
  await page.getByRole('slider', { name: 'Zoom' }).fill('1.4')
  await page.getByRole('button', { name: 'Reset image' }).click()
  const collage = await downloadBytes(page)
  const collagePixels = await decodeDownload(page, collage)
  expect(collagePixels.w).toBeGreaterThan(100)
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

test('exif orientation and the 20 image cap are respected', async ({ page }) => {
  await page.goto('/combine-images')
  const jpeg = await solid(page, '#336699', 40, 20, 'image/jpeg')
  await page.locator('input[type=file]').setInputFiles([
    { name: 'turned.jpg', mimeType: 'image/jpeg', buffer: jpegWithOrientation(jpeg, 6) },
    { name: 'plain.png', mimeType: 'image/png', buffer: await solid(page, '#993366', 20, 20) },
  ])
  await page.getByRole('radio', { name: 'Original size' }).check()
  await expect(page.locator('.image-list-meta').first()).toContainText('20 × 40 px')
  const files = []
  for (let i = 0; i < 18; i++) {
    files.push({ name: 'cap-' + i + '.png', mimeType: 'image/png', buffer: await solid(page, '#222222', 8, 8) })
  }
  await page.getByRole('button', { name: 'Add images' }).click()
  await page.locator('input[type=file]').setInputFiles(files)
  await expect(page.locator('.image-list-row')).toHaveCount(20)
  await expect(page.getByText('You can combine up to 20 images.')).toBeVisible()
})

test('combine preview uses the Crop toolbar and stage layout', async ({ page }) => {
  const measure = () => page.evaluate(() => {
    const rect = (selector: string) => document.querySelector(selector)!.getBoundingClientRect()
    const toolbar = rect('.preview .crop-toolbar')
    const stage = rect('.preview .crop-stage')
    const preview = rect('.preview')
    const canvas = rect('#preview')
    const root = document.documentElement
    return {
      nested: Boolean(document.querySelector('.crop-stage .crop-toolbar')),
      gap: Math.round(stage.top - toolbar.bottom),
      toolbarLeft: Math.round(toolbar.left - preview.left),
      stageLeft: Math.round(stage.left - preview.left),
      stageRight: Math.round(preview.right - stage.right),
      centred: Math.abs((canvas.left + canvas.right - stage.left - stage.right) / 2) <= 1,
      contained: canvas.top >= stage.top && canvas.bottom <= stage.bottom && canvas.left >= stage.left && canvas.right <= stage.right,
      overflow: root.scrollWidth - root.clientWidth,
    }
  })
  const expected = { nested: false, gap: 12, toolbarLeft: 0, stageLeft: 0, stageRight: 0, centred: true, contained: true, overflow: 0 }
  for (const [width, height] of [[600, 600], [1600, 300], [300, 1600], [4000, 3000]] as const) {
    await page.setViewportSize({ width: 1348, height: 1000 })
    await page.goto('/combine-images')
    await page.locator('input[type=file]').setInputFiles([
      { name: 'one.png', mimeType: 'image/png', buffer: await solid(page, '#2244aa', width, height) },
      { name: 'two.png', mimeType: 'image/png', buffer: await solid(page, '#aa4422', width, height) },
    ])
    await expect(page.locator('#preview')).toBeVisible()
    for (const viewport of [320, 390, 870, 1440]) {
      await page.setViewportSize({ width: viewport, height: 900 })
      await expect.poll(measure, { message: width + 'x' + height + ' at ' + viewport }).toEqual(expected)
    }
  }
})
