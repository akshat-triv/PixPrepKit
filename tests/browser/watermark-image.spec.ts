import { test, expect, type Page } from './ready'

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

  await page.getByRole('slider', { name: 'Opacity' }).fill('100')
  await page.getByRole('button', { name: 'Top left' }).click()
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
  await expect(page.getByRole('button', { name: 'Preview image 2' })).toBeVisible()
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
