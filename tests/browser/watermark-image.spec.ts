import { readFile } from 'node:fs/promises'
import { test, expect, type Page } from './ready'

async function downloadBytes(page: Page) {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const file = await pending
  return readFile(await file.path())
}

async function decodedBounds(page: Page, file: Buffer) {
  return page.evaluate(async bytes => {
    const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)]))
    const canvas = document.createElement('canvas')
    const w = canvas.width = bitmap.width
    const h = canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    bitmap.close()
    const pixels = ctx.getImageData(0, 0, w, h).data
    let left = w, top = h, right = -1, bottom = -1
    for (let i = 0; i < w * h; i++) {
      if (Math.abs(pixels[i * 4]! - 34) < 20 && Math.abs(pixels[i * 4 + 2]! - 170) < 20) continue
      left = Math.min(left, i % w)
      top = Math.min(top, Math.floor(i / w))
      right = Math.max(right, i % w)
      bottom = Math.max(bottom, Math.floor(i / w))
    }
    return { w, h, left, top, right, bottom }
  }, [...file])
}

async function solid(page: Page, color: string, width = 400, height = 200) {
  const bytes = await page.evaluate(
    async ({ color, width, height }) => {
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
    },
    { color, width, height },
  )
  return Buffer.from(bytes)
}

async function inkOnPaper(page: Page) {
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 80
    canvas.height = 40
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, 80, 40)
    ctx.strokeStyle = '#141414'
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(8, 20)
    ctx.lineTo(72, 20)
    ctx.stroke()
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((value) => (value ? resolve(value) : reject(new Error('blob'))), 'image/png'),
    )
    return Array.from(new Uint8Array(await blob.arrayBuffer()))
  })
  return Buffer.from(bytes)
}

async function readPng(page: Page, buffer: Buffer) {
  return page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)]))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const sample = (x: number, y: number) => [...ctx.getImageData(x, y, 1, 1).data]
    let changed = 0
    for (let y = 8; y < 48; y++) {
      for (let x = 8; x < 90; x++) {
        const pixel = ctx.getImageData(x, y, 1, 1).data
        if (pixel[0] !== 34 || pixel[1] !== 68 || pixel[2] !== 170) changed++
      }
    }
    return {
      w: bitmap.width,
      h: bitmap.height,
      tl: sample(4, 4),
      br: sample(bitmap.width - 8, bitmap.height - 8),
      mid: sample(200, 100),
      changed,
    }
  }, [...buffer])
}

test('text watermark downloads a same-size PNG and sign mode stays local', async ({ page }) => {
  const leak: string[] = []
  page.on('request', (request) => {
    if (request.method() !== 'GET') leak.push(request.method())
  })
  await page.goto('/watermark-image')
  await expect(page.getByRole('button', { name: /Try .*sample/ })).toBeVisible()
  await page.getByRole('button', { name: /Try .*sample/ }).click()
  await expect(page.locator('#preview')).toBeVisible()
  // A self-triggering measurement watcher used to starve both timers and animation frames.
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => setTimeout(resolve, 0))))
  await page.getByRole('slider', { name: 'Opacity' }).fill('0')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const file = await download
  const buffer = await (await import('node:fs/promises')).readFile(await file.path())
  expect(buffer.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a')
  await page.getByRole('button', { name: 'Sign' }).click()
  await expect(page.locator('.controls').getByText(/authorized to sign/)).toBeVisible()
  await page.getByLabel('Signature source').selectOption('type')
  await page.getByLabel('Typed signature').fill('Alex')
  const signed = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  expect((await signed).suggestedFilename()).toContain('-signed')
  expect(leak).toEqual([])
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toMatch(/Alex/)
})

test('opacity zero keeps source pixels and typed placement stays inside the image', async ({ page }) => {
  await page.goto('/watermark-image')
  await page.locator('input[type=file]').setInputFiles({
    name: 'plain.png',
    mimeType: 'image/png',
    buffer: await solid(page, '#2244aa'),
  })
  await expect(page.locator('#preview')).toBeVisible()
  await page.getByRole('textbox', { name: 'Text' }).fill('MARK')
  await page.getByRole('slider', { name: 'Opacity' }).fill('0')
  let download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  let file = await download
  let pixels = await readPng(page, await (await import('node:fs/promises')).readFile(await file.path()))
  expect(pixels).toMatchObject({ w: 400, h: 200 })
  expect(pixels.tl.slice(0, 3)).toEqual([34, 68, 170])
  expect(pixels.br.slice(0, 3)).toEqual([34, 68, 170])
  expect((await decodedBounds(page, await readFile(await file.path()))).right).toBe(-1)

  await page.getByRole('slider', { name: 'Opacity' }).fill('100')
  await page.getByRole('radio', { name: 'Top left' }).click()
  download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  file = await download
  pixels = await readPng(page, await (await import('node:fs/promises')).readFile(await file.path()))
  expect(pixels.changed).toBeGreaterThan(10)
  expect(pixels.mid.slice(0, 3)).toEqual([34, 68, 170])
})

test('uploaded paper cleanup and batch signing stay on device', async ({ page }) => {
  await page.goto('/watermark-image')
  await page.locator('input[type=file]').setInputFiles([
    { name: 'wide.png', mimeType: 'image/png', buffer: await solid(page, '#eeeeee', 400, 200) },
    { name: 'tall.png', mimeType: 'image/png', buffer: await solid(page, '#dddddd', 200, 400) },
  ])
  await expect(page.locator('#preview')).toBeVisible()
  await page.getByRole('button', { name: 'Sign' }).click()
  await page.getByLabel('Signature source').selectOption('upload')
  await page.getByLabel('Signature', { exact: true }).setInputFiles({
    name: 'sign.png',
    mimeType: 'image/png',
    buffer: await inkOnPaper(page),
  })
  await page.getByLabel('Remove paper background').check()
  await expect(page.getByRole('button', { name: /^2 \S+ .*Preview image 2$/ })).toBeVisible()
  const first = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const file = await first
  expect(file.suggestedFilename()).toBe('pixprepkit-watermarked.zip')
  const { unzipSync } = await import('fflate')
  const entries = unzipSync(new Uint8Array(await (await import('node:fs/promises')).readFile(await file.path())))
  expect(Object.keys(entries).sort()).toEqual(['tall-signed.png', 'wide-signed.png'])
  const pixels = await readPng(page, Buffer.from(entries['wide-signed.png']!))
  expect(pixels.w).toBe(400)
  expect(pixels.h).toBe(200)
  await page.getByRole('button', { name: 'Start over' }).click()
  await expect(page.locator('#preview')).toHaveCount(0)
})

test('empty overlays cannot download and start over restores defaults', async ({ page }) => {
  await page.goto('/watermark-image')
  await page.locator('input[type=file]').setInputFiles({
    name: 'plain.png',
    mimeType: 'image/png',
    buffer: await solid(page, '#2244aa'),
  })
  await expect(page.locator('#preview')).toBeVisible()
  await page.getByRole('textbox', { name: 'Text' }).fill('   ')
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeDisabled()
  await expect(page.locator('#status')).toHaveText('Enter watermark text.')
  await page.getByRole('textbox', { name: 'Text' }).fill('MARK')
  await page.getByRole('slider', { name: 'Opacity' }).fill('40')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  await expect(page.getByRole('button', { name: /Download plain-pixprep/ })).toBeVisible()
  await page.getByRole('slider', { name: 'Size' }).fill('50')
  await expect(page.getByRole('button', { name: /Download plain-pixprep/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Start over' }).click()
  await page.getByRole('button', { name: /Try .*sample/ }).click()
  await expect(page.getByRole('textbox', { name: 'Text' })).toHaveValue('© Your name')
  await expect(page.getByRole('slider', { name: 'Opacity' })).toHaveValue('88')
})

test('position grid stays inside the page and extra images append', async ({ page }) => {
  await page.setViewportSize({ width: 1348, height: 1000 })
  await page.goto('/watermark-image')
  await page.locator('input[type=file]').setInputFiles({
    name: 'wide.png',
    mimeType: 'image/png',
    buffer: await solid(page, '#2244aa', 800, 400),
  })
  await expect(page.locator('#preview')).toBeVisible()
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await page.getByRole('button', { name: 'Switch to dark mode' }).click()
    for (const width of [320, 375, 390, 768, 1024, 1348, 1440]) {
      await page.setViewportSize({ width, height: 844 })
      await expect.poll(() => page.evaluate(() => {
        const page = document.documentElement
        const grid = document.querySelector('.overlay-position-grid')!.getBoundingClientRect()
        const controls = document.querySelector('.controls')!.getBoundingClientRect()
        return Math.max(page.scrollWidth - page.clientWidth, controls.left - grid.left, grid.right - controls.right)
      })).toBeLessThanOrEqual(1)
    }
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await expect(page.locator('.overlay-box')).toBeVisible()
  await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  const aligned = await page.evaluate(() => {
    const canvas = document.querySelector('#preview')!.getBoundingClientRect()
    const box = document.querySelector('.overlay-box')!.getBoundingClientRect()
    return {
      inside:
        box.left >= canvas.left - 12 &&
        box.right <= canvas.right + 12 &&
        box.top >= canvas.top - 36 &&
        box.bottom <= canvas.bottom + 12,
      canvasW: canvas.width,
      boxW: box.width,
    }
  })
  expect(aligned.inside).toBe(true)
  expect(aligned.boxW).toBeLessThan(aligned.canvasW)
  await page.setViewportSize({ width: 1348, height: 1000 })
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  expect(overflow).toBeLessThanOrEqual(1)
  await expect(page.getByRole('radio', { name: 'Bottom right' })).toBeVisible()
  await page.getByRole('button', { name: 'Add images' }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'wide.png',
    mimeType: 'image/png',
    buffer: await solid(page, '#113355', 300, 600),
  })
  await expect(page.getByRole('button', { name: /^2 \S+ .*Preview image 2$/ })).toBeVisible()
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const download = await pending
  expect(download.suggestedFilename()).toBe('pixprepkit-watermarked.zip')
  const { unzipSync } = await import('fflate')
  const entries = unzipSync(new Uint8Array(await (await import('node:fs/promises')).readFile(await download.path())))
  expect(Object.keys(entries).sort()).toEqual(['wide-pixprep-2.png', 'wide-pixprep.png'])
  await page.getByRole('button', { name: /^2 \S+ .*Preview image 2$/ }).click()
  await page.getByLabel('Adjust current image only').check()
  await page.getByRole('radio', { name: 'Top left' }).click()
  await page.getByRole('slider', { name: 'Size', exact: true }).fill('55')
  const custom = unzipSync(await downloadBytes(page))
  const wide = await decodedBounds(page, Buffer.from(custom['wide-pixprep.png']!))
  const tall = await decodedBounds(page, Buffer.from(custom['wide-pixprep-2.png']!))
  expect(wide).toMatchObject({ w: 800, h: 400 })
  expect(wide.left).toBeGreaterThan(400)
  expect(tall).toMatchObject({ w: 300, h: 600 })
  expect(tall.left).toBeLessThan(30)
  expect(tall.right - tall.left).toBeGreaterThan(140)
  await page.getByRole('button', { name: 'Reset this image placement' }).click()
  await expect(page.getByRole('radio', { name: 'Bottom right' })).toBeChecked()
  await page.getByRole('button', { name: 'Remove image 2' }).click()
  await expect(page.locator('.image-list-row')).toHaveCount(1)
})

test('typed signature stays inside a portrait export and repeated marks cover the image', async ({ page }) => {
  await page.goto('/watermark-image')
  await page.locator('input[type=file]').setInputFiles({
    name: 'portrait.png',
    mimeType: 'image/png',
    buffer: await solid(page, '#2244aa', 300, 600),
  })
  await expect(page.locator('#preview')).toBeVisible()
  await page.getByRole('button', { name: 'Sign' }).click()
  await page.getByLabel('Typed signature').fill('Alexandria')
  const signed = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const signedFile = await signed
  const signedPixels = await page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)]))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const data = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data
    let minX = bitmap.width
    let minY = bitmap.height
    let maxX = -1
    let maxY = -1
    for (let y = 0; y < bitmap.height; y++) {
      for (let x = 0; x < bitmap.width; x++) {
        const i = (y * bitmap.width + x) * 4
        if (data[i] !== 34 || data[i + 1] !== 68 || data[i + 2] !== 170) {
          if (x < minX) minX = x
          if (y < minY) minY = y
          if (x > maxX) maxX = x
          if (y > maxY) maxY = y
        }
      }
    }
    return { w: bitmap.width, h: bitmap.height, minX, minY, maxX, maxY }
  }, [...await (await import('node:fs/promises')).readFile(await signedFile.path())])
  expect(signedPixels).toMatchObject({ w: 300, h: 600 })
  expect(signedPixels.maxX).toBeGreaterThan(signedPixels.minX)
  expect(signedPixels.minX).toBeGreaterThanOrEqual(8)
  expect(signedPixels.minY).toBeGreaterThanOrEqual(8)
  expect(signedPixels.maxX).toBeLessThanOrEqual(291)
  expect(signedPixels.maxY).toBeLessThanOrEqual(591)

  await page.getByRole('button', { name: 'Watermark' }).click()
  await page.getByRole('button', { name: 'Repeated' }).click()
  await page.getByRole('textbox', { name: 'Text' }).fill('MARK')
  await page.getByRole('slider', { name: 'Opacity' }).fill('100')
  const tiled = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download', exact: true }).click()
  const tiledFile = await tiled
  const tiledPixels = await page.evaluate(async (bytes) => {
    const bitmap = await createImageBitmap(new Blob([Uint8Array.from(bytes)]))
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(bitmap, 0, 0)
    const data = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data
    const changed = (x: number, y: number) => {
      const i = (y * bitmap.width + x) * 4
      return data[i] !== 34 || data[i + 1] !== 68 || data[i + 2] !== 170
    }
    let hits = 0
    for (let y = 0; y < bitmap.height; y += 3) {
      for (let x = 0; x < bitmap.width; x += 3) {
        if (changed(x, y)) hits++
      }
    }
    return { w: bitmap.width, h: bitmap.height, hits }
  }, [...await (await import('node:fs/promises')).readFile(await tiledFile.path())])
  expect(tiledPixels).toMatchObject({ w: 300, h: 600 })
  expect(tiledPixels.hits).toBeGreaterThan(0)
})

test('overlay drag, Escape, keyboard, resize and rotation share one reversible placement', async ({ page }) => {
  await page.goto('/watermark-image')
  await page.locator('input[type=file]').setInputFiles({
    name: 'wide.png', mimeType: 'image/png', buffer: await solid(page, '#2244aa', 800, 400),
  })
  await page.getByRole('radio', { name: 'Centre', exact: true }).click()
  const overlay = page.locator('.overlay-box')
  await expect(overlay).toBeVisible()
  await overlay.scrollIntoViewIfNeeded()
  const center = async (selector: string) => {
    const rect = (await page.locator(selector).boundingBox())!
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 }
  }
  const start = await center('.overlay-box')
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(start.x - 65, start.y - 35)
  await expect(page.getByText('Custom position')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.up()
  await expect(page.getByRole('radio', { name: 'Centre', exact: true })).toBeChecked()
  await page.locator('.overlay-frame').press('Shift+ArrowLeft')
  await expect(page.getByText('Custom position')).toBeVisible()
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByRole('radio', { name: 'Centre', exact: true })).toBeChecked()
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await expect(page.getByText('Custom position')).toBeVisible()
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  const corner = await center('.overlay-handle.se')
  await page.mouse.move(corner.x, corner.y)
  await page.mouse.down()
  await page.mouse.move(corner.x + 45, corner.y + 12)
  await page.mouse.up()
  await expect(page.getByRole('slider', { name: 'Size', exact: true })).not.toHaveValue('32')
  const rotate = await center('.overlay-handle.rotate')
  const pivot = await center('.overlay-box')
  await page.mouse.move(rotate.x, rotate.y)
  await page.mouse.down()
  await page.mouse.move(pivot.x + 60, pivot.y)
  await page.mouse.up()
  await expect(page.getByRole('spinbutton', { name: 'Rotation degrees' })).toHaveValue('90')
  await page.getByRole('button', { name: 'Reset rotation' }).click()
  await expect(page.getByRole('slider', { name: 'Rotation' })).toHaveValue('0')
})

test('nine presets, long italic text and transparent logo respect the image boundary', async ({ page }) => {
  await page.goto('/watermark-image')
  await page.locator('input[type=file]').setInputFiles({
    name: 'square.png', mimeType: 'image/png', buffer: await solid(page, '#2244aa', 240, 240),
  })
  await page.getByRole('textbox', { name: 'Text' }).fill('Long multiline watermark\nwith flourishes')
  await page.getByRole('button', { name: 'Italic' }).click()
  await page.getByRole('slider', { name: 'Size', exact: true }).fill('85')
  await page.getByRole('slider', { name: 'Rotation' }).fill('38')
  await expect(page.locator('.overlay-position-cell')).toHaveCount(9)
  for (const preset of await page.locator('.overlay-position-cell').all()) {
    await preset.click()
    await expect(preset).toBeChecked()
    const bounds = await decodedBounds(page, await downloadBytes(page))
    expect(bounds.right).toBeGreaterThan(bounds.left)
    expect(Math.min(bounds.left, bounds.top, 239 - bounds.right, 239 - bounds.bottom)).toBeGreaterThanOrEqual(11)
  }
  await page.getByRole('button', { name: 'Logo', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeDisabled()
  await page.getByLabel('Logo', { exact: true }).setInputFiles({
    name: 'empty.png', mimeType: 'image/png', buffer: await solid(page, 'transparent', 50, 50),
  })
  await expect(page.locator('#status')).toContainText('fully transparent')
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeDisabled()
  await page.getByRole('button', { name: 'Reset rotation' }).click()
  await page.getByRole('radio', { name: 'Centre', exact: true }).click()
  const logo = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 100
    canvas.height = 50
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(25, 0, 50, 50)
    return canvas.toDataURL().split(',')[1]!
  })
  await page.getByLabel('Logo', { exact: true }).setInputFiles({
    name: 'logo.png', mimeType: 'image/png', buffer: Buffer.from(logo, 'base64'),
  })
  const bounds = await decodedBounds(page, await downloadBytes(page))
  expect(bounds.left).toBeCloseTo(69, -1)
  expect(bounds.right).toBeCloseTo(170, -1)
  await page.getByRole('button', { name: 'Remove logo' }).click()
  await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeDisabled()
  await expect(page.locator('.result-actions')).toHaveCount(0)
})

for (const [format, w, h] of [['jpeg', 300, 600], ['webp', 240, 240]] as const) {
  test(`${format} export preserves dimensions and draws a signature`, async ({ page }) => {
    await page.goto('/watermark-image')
    await page.locator('input[type=file]').setInputFiles({
      name: 'source.png', mimeType: 'image/png', buffer: await solid(page, '#2244aa', w, h),
    })
    await page.getByRole('button', { name: 'Sign', exact: true }).click()
    await page.getByLabel('Signature source').selectOption('draw')
    await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeDisabled()
    await page.getByRole('button', { name: 'Expand' }).click()
    await page.getByLabel('Expanded signature pad').click()
    await page.getByRole('button', { name: 'Done' }).click()
    await expect(page.getByRole('button', { name: 'Expand' })).toBeFocused()
    await page.getByLabel('Save as').selectOption(format)
    await expect(page.getByRole('slider', { name: 'Quality' })).toHaveValue('90')
    const bytes = await downloadBytes(page)
    if (format === 'jpeg') expect(bytes.subarray(0, 2).toString('hex')).toBe('ffd8')
    else expect(bytes.subarray(8, 12).toString()).toBe('WEBP')
    const bounds = await decodedBounds(page, bytes)
    expect(bounds).toMatchObject({ w, h })
    expect(bounds.right).toBeGreaterThan(bounds.left)
    await page.getByRole('button', { name: 'Undo stroke' }).click()
    await expect(page.locator('.result-actions')).toHaveCount(0)
    await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeDisabled()
    await page.getByRole('button', { name: 'Redo stroke' }).click()
    await expect(page.getByRole('button', { name: 'Download', exact: true })).toBeEnabled()
  })
}

test('watermark preview uses the Crop toolbar and stage layout', async ({ page }) => {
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
    await page.goto('/watermark-image')
    await page.locator('input[type=file]').setInputFiles({ name: 'one.png', mimeType: 'image/png', buffer: await solid(page, '#2244aa', width, height) })
    await expect(page.locator('#preview')).toBeVisible()
    for (const viewport of [320, 390, 870, 1440]) {
      await page.setViewportSize({ width: viewport, height: 900 })
      await expect.poll(measure, { message: width + 'x' + height + ' at ' + viewport }).toEqual(expected)
    }
  }
})
